import { ipcMain } from 'electron'
import { IPC } from '../ipc-channels'
import type { IpcResult } from '../../src/types/ipc'
import { copyCollageToClipboard, saveCollageAs, saveCollageToDir } from '../services/collage-service'

const fail = (err: unknown): IpcResult<never> => ({
  ok: false,
  error: err instanceof Error ? err.message : String(err),
})

/**
 * 拼图导出 IPC。
 * 入参只有 dataURL 与少量标量，主进程负责校验与落盘，渲染进程不接触文件系统。
 */
export function registerCollageHandlers(): void {
  /** 一键保存到当前文件夹 */
  ipcMain.handle(
    IPC.collage.saveToDir,
    (_e, payload: { dir: string; dataUrl: string; format: 'png' | 'jpg' }) => {
      try {
        const res = saveCollageToDir(payload?.dir, payload?.dataUrl, payload?.format ?? 'png')
        return { ok: true as const, data: res }
      } catch (err) {
        return fail(err)
      }
    },
  )

  /** 另存为（系统对话框） */
  ipcMain.handle(
    IPC.collage.saveAs,
    async (_e, payload: { dataUrl: string; format: 'png' | 'jpg'; defaultDir?: string }) => {
      try {
        const res = await saveCollageAs(
          payload?.dataUrl,
          payload?.format ?? 'png',
          payload?.defaultDir,
        )
        if (!res.ok) return { ok: false as const, error: '已取消保存' }
        return { ok: true as const, data: res }
      } catch (err) {
        return fail(err)
      }
    },
  )

  /** 复制到剪贴板 */
  ipcMain.handle(
    IPC.collage.copyToClipboard,
    (_e, payload: { dataUrl: string; format: 'png' | 'jpg' }) => {
      try {
        const res = copyCollageToClipboard(payload?.dataUrl, payload?.format ?? 'png')
        return { ok: true as const, data: res }
      } catch (err) {
        return fail(err)
      }
    },
  )
}