import { useCallback, useState } from 'react'
import type { FileEntry, OperationResult } from '../types/ipc'
import type { ClipboardState } from '../types/models'

export interface Toast {
  id: number
  kind: 'error' | 'success' | 'info'
  message: string
}

let toastSeq = 0

/** 文件操作 + 剪贴板 + 轻量提示。所有删除一律走 shell.trashItem。 */
export function useFileActions() {
  const [clipboard, setClipboard] = useState<ClipboardState | null>(null)
  const [toasts, setToasts] = useState<Toast[]>([])

  const toast = useCallback((kind: Toast['kind'], message: string) => {
    toastSeq += 1
    const id = toastSeq
    setToasts((prev) => [...prev, { id, kind, message }])
    // 3.2 秒后自动消失
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id))
    }, 3200)
  }, [])

  const dismissToast = useCallback((id: number) => {
    setToasts((prev) => prev.filter((t) => t.id !== id))
  }, [])

  /** 新建文件夹，返回新路径（用于进入重命名态） */
  const createFolder = useCallback(
    async (parent: string, name = '新建文件夹'): Promise<string | null> => {
      if (!parent) {
        toast('error', '「此电脑」视图不支持新建文件夹')
        return null
      }
      const res = await window.aura.fs.createFolder(parent, name)
      if (!res.ok) {
        toast('error', `新建文件夹失败：${res.error}`)
        return null
      }
      return res.data.path ?? null
    },
    [toast],
  )

  const rename = useCallback(
    async (target: FileEntry, newName: string): Promise<boolean> => {
      if (!newName.trim() || newName === target.name) return false
      const res = await window.aura.fs.rename(target.path, newName)
      if (!res.ok) {
        toast('error', `重命名失败：${res.error}`)
        return false
      }
      return true
    },
    [toast],
  )

  /** 提取失败原因：外层 IPC 失败用 error，内层操作失败用 failed[0].reason */
function failureReason(res: { ok: true; data: OperationResult } | { ok: false; error: string }): string {
  if (!res.ok) return res.error
  return res.data.failed?.[0]?.reason ?? '未知错误'
}

  /** 移至回收站。二次确认由调用方（UI）负责。 */
  const trash = useCallback(
    async (paths: string[]): Promise<boolean> => {
      if (!paths.length) return false
      const res = await window.aura.fs.trash(paths)
      if (!res.ok || !res.data.ok) {
        toast('error', `删除失败：${failureReason(res)}`)
        return false
      }
      toast('success', `已移至回收站（${paths.length} 项）`)
      return true
    },
    [toast],
  )

  const copyToClipboard = useCallback(
    (paths: string[], mode: 'copy' | 'cut') => {
      if (!paths.length) return
      setClipboard({ mode, paths })
      toast('info', mode === 'copy' ? `已复制 ${paths.length} 项` : `已剪切 ${paths.length} 项`)
    },
    [toast],
  )

  /** 粘贴到目标目录 */
  const paste = useCallback(
    async (targetDir: string): Promise<boolean> => {
      if (!clipboard || !clipboard.paths.length) return false
      if (!targetDir) {
        toast('error', '「此电脑」视图不支持粘贴')
        return false
      }
      const isCut = clipboard.mode === 'cut'
      const res = isCut
        ? await window.aura.fs.move(clipboard.paths, targetDir)
        : await window.aura.fs.copy(clipboard.paths, targetDir)

      if (!res.ok || !res.data.ok) {
        toast('error', `粘贴失败：${failureReason(res)}`)
        return false
      }
      if (isCut) setClipboard(null)
      toast('success', `已${isCut ? '移动' : '复制'} ${clipboard.paths.length} 项`)
      return true
    },
    [clipboard, toast],
  )

  const open = useCallback(
    async (target: FileEntry) => {
      const res = await window.aura.fs.openPath(target.path)
      if (!res.ok) toast('error', `打开失败：${res.error}`)
    },
    [toast],
  )

  const revealInExplorer = useCallback(
    async (target: FileEntry) => {
      const res = await window.aura.fs.showInExplorer(target.path)
      if (!res.ok) toast('error', `定位失败：${res.error}`)
    },
    [toast],
  )

  return {
    clipboard,
    toasts,
    toast,
    dismissToast,
    createFolder,
    rename,
    trash,
    copyToClipboard,
    paste,
    open,
    revealInExplorer,
    hasClipboard: !!clipboard?.paths.length,
  }
}