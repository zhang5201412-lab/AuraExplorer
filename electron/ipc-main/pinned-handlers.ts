import { ipcMain } from 'electron'
import { IPC } from '../ipc-channels'
import type { IpcResult } from '../../src/types/ipc'
import type { PinnedTab, PinnedTabsFile } from '../../src/types/models'
import {
  normPath,
  readPinnedTabs,
  writePinnedTabs,
} from '../services/pinned-tabs-service'
import { inspectPath } from '../services/fs-service'

const ok = <T>(data: T): IpcResult<T> => ({ ok: true, data })
const fail = (err: unknown): IpcResult<never> => ({
  ok: false,
  error: err instanceof Error ? err.message : String(err),
})

/** 生成标签唯一 ID */
function makeId(): string {
  return `pin_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`
}

/**
 * 常驻标签 IPC。
 * 所有写操作都在主进程完成"读取 → 修改 → 原子写回"的完整闭环，
 * 渲染进程只传增量意图，避免并发写导致数据丢失。
 */
export function registerPinnedHandlers(): void {
  /** 读取全部标签 */
  ipcMain.handle(IPC.pinned.list, (): IpcResult<PinnedTabsFile> => {
    try {
      return ok(readPinnedTabs())
    } catch (err) {
      return fail(err)
    }
  })

  /**
   * 新增标签。
   * - 校验目标路径存在且是文件夹
   * - 同路径重复时返回 code='DUPLICATE' 与已存在的标签，供 UI 聚焦原标签
   */
  ipcMain.handle(
    IPC.pinned.add,
    (
      _e,
      payload: { path: string; alias?: string; color?: string },
    ): IpcResult<{ file: PinnedTabsFile; tab: PinnedTab; duplicated: boolean }> => {
      try {
        const rawPath = (payload?.path ?? '').trim()
        if (!rawPath) return fail(new Error('路径不能为空'))

        const info = inspectPath(rawPath)
        if (!info.exists) return fail(new Error('该文件夹不存在或已移动'))
        if (!info.isDirectory) return fail(new Error('只能固定文件夹，不能固定文件'))

        const file = readPinnedTabs()
        const key = normPath(info.resolved)
        const existing = file.tabs.find((t) => normPath(t.path) === key)

        if (existing) {
          // 重复钉住：不新增，返回原标签并标记 duplicated
          return ok({ file, tab: existing, duplicated: true })
        }

        const aliasRaw = (payload?.alias ?? '').trim()
        const tab: PinnedTab = {
          id: makeId(),
          path: info.resolved,
          alias: (aliasRaw || info.resolved.split('\\').filter(Boolean).pop() || info.resolved).slice(
            0,
            32,
          ),
          color: (payload?.color as PinnedTab['color']) ?? 'blue',
          order: file.tabs.length,
          createdAt: new Date().toISOString(),
        }

        const next = writePinnedTabs([...file.tabs, tab])
        const saved = next.tabs.find((t) => t.id === tab.id) ?? tab
        return ok({ file: next, tab: saved, duplicated: false })
      } catch (err) {
        return fail(err)
      }
    },
  )

  /** 更新别名 / 颜色 */
  ipcMain.handle(
    IPC.pinned.update,
    (
      _e,
      payload: { id: string; alias?: string; color?: string },
    ): IpcResult<PinnedTabsFile> => {
      try {
        const id = payload?.id
        if (!id) return fail(new Error('缺少标签 ID'))

        const file = readPinnedTabs()
        const idx = file.tabs.findIndex((t) => t.id === id)
        if (idx < 0) return fail(new Error('标签不存在，可能已被移除'))

        const alias = payload.alias?.trim()
        const next = file.tabs.map((t, i) => {
          if (i !== idx) return t
          return {
            ...t,
            alias: alias ? alias.slice(0, 32) : t.alias,
            color: (payload.color as PinnedTab['color']) ?? t.color,
          }
        })

        return ok(writePinnedTabs(next))
      } catch (err) {
        return fail(err)
      }
    },
  )

  /** 移除标签（仅移除记录，不动磁盘文件夹） */
  ipcMain.handle(IPC.pinned.remove, (_e, id: string): IpcResult<PinnedTabsFile> => {
    try {
      if (!id) return fail(new Error('缺少标签 ID'))
      const file = readPinnedTabs()
      const next = file.tabs.filter((t) => t.id !== id)
      if (next.length === file.tabs.length) return fail(new Error('标签不存在'))
      return ok(writePinnedTabs(next))
    } catch (err) {
      return fail(err)
    }
  })

  /** 重排：接收完整 id 顺序数组 */
  ipcMain.handle(IPC.pinned.reorder, (_e, ids: string[]): IpcResult<PinnedTabsFile> => {
    try {
      if (!Array.isArray(ids)) return fail(new Error('排序参数非法'))
      const file = readPinnedTabs()
      const map = new Map(file.tabs.map((t) => [t.id, t]))

      const reordered: PinnedTab[] = []
      for (const id of ids) {
        const t = map.get(id)
        if (t) {
          reordered.push(t)
          map.delete(id)
        }
      }
      // 未出现在 ids 中的标签追加到末尾，避免误删
      for (const t of map.values()) reordered.push(t)

      return ok(writePinnedTabs(reordered))
    } catch (err) {
      return fail(err)
    }
  })

  /**
   * 校验一批标签的路径是否仍有效。
   * 用于启动时/点击时检测 U 盘拔出、文件夹被删/被移动。
   */
  ipcMain.handle(
    IPC.pinned.validate,
    (_e, ids: string[]): IpcResult<Record<string, boolean>> => {
      try {
        const file = readPinnedTabs()
        const wanted = new Set(Array.isArray(ids) && ids.length ? ids : file.tabs.map((t) => t.id))
        const result: Record<string, boolean> = {}
        for (const t of file.tabs) {
          if (!wanted.has(t.id)) continue
          const info = inspectPath(t.path)
          result[t.id] = info.exists && info.isDirectory
        }
        return ok(result)
      } catch (err) {
        return fail(err)
      }
    },
  )
}
