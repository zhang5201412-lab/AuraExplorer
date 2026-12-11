import { ipcMain, type IpcMainInvokeEvent, nativeImage } from 'electron'
import fs from 'node:fs'
import path from 'node:path'
import { IPC } from '../ipc-channels'
import type {
  DriveInfo,
  FileEntry,
  IpcResult,
  KnownFolder,
  OperationResult,
  PathInfo,
} from '../../src/types/ipc'
import * as svc from '../services/fs-service'
import { toIconUrl, toThumbUrl } from '../services/file-protocol'
import {
  clearThumbnailQueue,
  getFileIcon,
  getThumbnail,
} from '../services/thumb-service'
import { cancelTransfer } from '../services/transfer-service'
import { createZip, extractZip } from '../services/archive-service'
import { openWith as openWithNative } from '../services/shell-actions'

/** 1x1 透明 PNG：startDrag 的 icon 字段必填，无预览图时的最小占位 */
const TRANSPARENT_1PX =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg=='

const ok = <T>(data: T): IpcResult<T> => ({ ok: true, data })
const fail = (err: unknown): IpcResult<never> => ({
  ok: false,
  error: err instanceof Error ? err.message : String(err),
})

/** 统一包裹：任何 handler 异常都转成 IpcResult，禁止抛到渲染进程 */
function wrap<A extends unknown[], R>(fn: (...args: A) => R | Promise<R>) {
  return async (...args: A): Promise<IpcResult<R>> => {
    try {
      return ok(await fn(...args))
    } catch (err) {
      return fail(err)
    }
  }
}

export function registerFsHandlers(): void {
  ipcMain.handle(IPC.fs.listDrives, wrap((): DriveInfo[] => svc.listDrives()))

  ipcMain.handle(
    IPC.fs.listKnownFolders,
    wrap((): KnownFolder[] => svc.listKnownFolders()),
  )

  // readDir 为异步（分批 stat + 请求版本作废），wrap 已支持 Promise
  ipcMain.handle(
    IPC.fs.readDir,
    wrap(async (_e, p: string, requestId?: number): Promise<FileEntry[]> => {
      // 必须用与 readDir 内部相同的规范化路径作 key，兼容用户输入的斜杠路径
      if (typeof requestId === 'number') svc.beginReadDir(svc.normalizePath(p), requestId)
      try {
        return await svc.readDir(p, requestId)
      } catch (err) {
        // 旧扫描被新目录取代：静默返回空，渲染进程会按版本号丢弃
        if (err instanceof Error && err.name === 'StaleReadError') return []
        throw err
      }
    }),
  )

  ipcMain.handle(
    IPC.fs.cancelReadDir,
    wrap((_e, requestId: number): boolean => {
      if (!Number.isFinite(requestId)) return false
      svc.cancelReadDir(requestId)
      return true
    }),
  )

  ipcMain.handle(
    IPC.fs.clearThumbnailQueue,
    wrap((): boolean => {
      clearThumbnailQueue()
      return true
    }),
  )

  ipcMain.handle(IPC.fs.getPathInfo, wrap((_e, p: string): PathInfo => svc.inspectPath(p)))

  ipcMain.handle(
    IPC.fs.openPath,
    wrap(async (_e, p: string): Promise<null> => {
      await svc.openPath(p)
      return null
    }),
  )

  ipcMain.handle(
    IPC.fs.showInExplorer,
    wrap((_e, p: string): null => {
      svc.showInExplorer(p)
      return null
    }),
  )

  ipcMain.handle(
    IPC.fs.createFolder,
    wrap((_e, parent: string, name: string): OperationResult => {
      const res = svc.createFolder(parent, name)
      svc.invalidateHiddenCache(parent)
      return res
    }),
  )

  ipcMain.handle(
    IPC.fs.createFile,
    wrap(
      (_e, parent: string, name: string, content?: string): OperationResult =>
        svc.createFile(parent, name, content),
    ),
  )

  ipcMain.handle(
    IPC.fs.rename,
    wrap((_e, p: string, newName: string): OperationResult => {
      const res = svc.renamePath(p, newName)
      // 所属目录的隐藏属性快照已过期
      svc.invalidateHiddenCache(path.dirname(p))
      return res
    }),
  )

  ipcMain.handle(
    IPC.fs.copy,
    wrap(async (_e, sources: string[], targetDir: string): Promise<OperationResult> => {
      const res = await svc.copyPaths(sources, targetDir)
      svc.invalidateHiddenCache(targetDir)
      return res
    }),
  )

  ipcMain.handle(
    IPC.fs.move,
    wrap(async (_e, sources: string[], targetDir: string): Promise<OperationResult> => {
      const res = await svc.movePaths(sources, targetDir)
      svc.invalidateHiddenCache(targetDir)
      for (const p of sources) svc.invalidateHiddenCache(path.dirname(p))
      return res
    }),
  )

  ipcMain.handle(
    IPC.fs.cancelTransfer,
    wrap((_e, jobId?: string): boolean => cancelTransfer(jobId)),
  )

  ipcMain.handle(
    IPC.fs.trash,
    wrap(async (_e, paths: string[]): Promise<OperationResult> => {
      const res = await svc.trashPaths(paths)
      for (const p of paths) svc.invalidateHiddenCache(path.dirname(p))
      return res
    }),
  )

  ipcMain.handle(
    IPC.fs.deletePermanently,
    wrap(async (_e, paths: string[]): Promise<OperationResult> => {
      const res = await svc.deletePermanently(paths)
      for (const p of paths) svc.invalidateHiddenCache(path.dirname(p))
      return res
    }),
  )

  ipcMain.handle(
    IPC.fs.saveImage,
    wrap((_e, defaultName: string, dataUrl: string): Promise<OperationResult> =>
      svc.saveImageDataUrl(defaultName, dataUrl),
    ),
  )

  ipcMain.handle(
    IPC.fs.thumbUrl,
    wrap((_e, p: string, size?: number, iconFallback?: boolean): string =>
      toThumbUrl(p, size ?? 256, iconFallback !== false),
    ),
  )

  // 呼出系统「打开方式…」弹窗（v1.3.2）
  ipcMain.handle(
    IPC.fs.openWith,
    wrap((_e, p: string): null => {
      openWithNative(p)
      return null
    }),
  )

  // 零依赖 ZIP 压缩（v1.3.2）
  ipcMain.handle(
    IPC.fs.zip,
    wrap((_e, paths: string[], targetDir: string) => createZip(paths, targetDir)),
  )

  // 解压到同名子文件夹（v1.3.2）
  ipcMain.handle(
    IPC.fs.unzip,
    wrap((_e, zipPath: string) => extractZip(zipPath)),
  )

  // 属性弹窗数据（v1.3.2）
  ipcMain.handle(
    IPC.fs.stat,
    wrap((_e, p: string) => collectStat(p)),
  )

  ipcMain.handle(
    IPC.fs.iconUrl,
    wrap((_e, p: string): string => toIconUrl(p)),
  )

  /**
   * 拖出到外部程序（v1.3.0）：PS / AI / 微信 / 桌面。
   * 用第一个文件的缩略图作拖拽预览图，拿不到则退回系统关联图标。
   * startDrag 是同步阻塞的（直到用户松手），因此只传必要参数。
   */
  ipcMain.handle(
    IPC.fs.startDrag,
    async (event: IpcMainInvokeEvent, paths: string[]): Promise<null> => {
      const list = (paths ?? []).filter((x) => typeof x === 'string' && x.length > 0)
      if (list.length === 0) throw new Error('没有可拖出的文件')

      // 拖拽预览图：缩略图 → 系统关联图标 → 1x1 透明占位（Item.icon 必填）
      let icon: Electron.NativeImage | null = null
      try {
        const thumb = await getThumbnail(list[0], 128)
        if (thumb) {
          const img = nativeImage.createFromBuffer(thumb.data)
          if (!img.isEmpty()) icon = img
        }
      } catch {
        /* 忽略，继续尝试系统图标 */
      }
      if (!icon) {
        try {
          const sys = await getFileIcon(list[0])
          if (sys) {
            const img = nativeImage.createFromBuffer(sys.data)
            if (!img.isEmpty()) icon = img
          }
        } catch {
          /* 忽略 */
        }
      }
      if (!icon) icon = nativeImage.createFromDataURL(TRANSPARENT_1PX)

      event.sender.startDrag({ file: list[0], files: list, icon })
      return null
    },
  )
}

/**
 * 收集属性弹窗需要的信息（v1.3.2）。
 * 目录会递归统计总大小与直接子项数 —— 仅用于属性展示，不参与列表渲染。
 */
function collectStat(target: string) {
  const st = fs.statSync(target)
  const isDirectory = st.isDirectory()
  const name = path.basename(target.replace(/[\\/]+$/, '')) || target

  let totalSize = isDirectory ? 0 : st.size
  let itemCount = 0

  if (isDirectory) {
    try {
      const children = fs.readdirSync(target)
      itemCount = children.length
      // 递归统计（上限保护：条目过多时只统计直接子项，避免卡住 UI）
      const MAX_ENTRIES = 5000
      let seen = 0
      const walk = (dir: string): void => {
        if (seen > MAX_ENTRIES) return
        for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
          seen += 1
          if (seen > MAX_ENTRIES) return
          const abs = path.join(dir, entry.name)
          try {
            if (entry.isDirectory()) walk(abs)
            else if (entry.isFile()) totalSize += fs.statSync(abs).size
          } catch {
            /* 无权限的子项跳过 */
          }
        }
      }
      walk(target)
    } catch {
      /* 无权限读取时保持 0 */
    }
  }

  return {
    path: target,
    name,
    isDirectory,
    size: isDirectory ? 0 : st.size,
    totalSize,
    itemCount,
    birthtime: st.birthtimeMs || st.ctimeMs,
    modifiedAt: st.mtimeMs,
    readonly: (st.mode & 0o200) === 0,
    hidden: name.startsWith('.') || !!(st.mode & 0),
    ext: isDirectory ? '' : path.extname(target).slice(1).toLowerCase(),
  }
}
