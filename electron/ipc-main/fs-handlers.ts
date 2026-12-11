import { ipcMain } from 'electron'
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
import { toThumbUrl } from '../services/file-protocol'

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

  // readDir 为异步（并发 stat + 单次隐藏属性扫描），wrap 已支持 Promise
  ipcMain.handle(
    IPC.fs.readDir,
    wrap((_e, p: string): Promise<FileEntry[]> => svc.readDir(p)),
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
    wrap((_e, sources: string[], targetDir: string): OperationResult => {
      const res = svc.copyPaths(sources, targetDir)
      svc.invalidateHiddenCache(targetDir)
      return res
    }),
  )

  ipcMain.handle(
    IPC.fs.move,
    wrap((_e, sources: string[], targetDir: string): OperationResult => {
      const res = svc.movePaths(sources, targetDir)
      svc.invalidateHiddenCache(targetDir)
      for (const p of sources) svc.invalidateHiddenCache(path.dirname(p))
      return res
    }),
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
    IPC.fs.saveImage,
    wrap((_e, defaultName: string, dataUrl: string): Promise<OperationResult> =>
      svc.saveImageDataUrl(defaultName, dataUrl),
    ),
  )

  ipcMain.handle(
    IPC.fs.thumbUrl,
    wrap((_e, p: string, size?: number): string => toThumbUrl(p, size ?? 256)),
  )
}
