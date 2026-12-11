import { ipcMain } from 'electron'
import { IPC } from '../ipc-channels'
import type { IpcResult } from '../../src/types/ipc'
import type { RenameOptions } from '../../src/types/models'
import { readToolbox, writeToolbox } from '../services/toolbox-service'
import { executeBatchRename } from '../services/batch-rename-service'
import { launchImageReplace, resolveImageReplacePath } from '../services/image-replace-service'

const fail = (err: unknown): IpcResult<never> => ({
  ok: false,
  error: err instanceof Error ? err.message : String(err),
})

/** 工具箱开关 + 批量重命名 IPC */
export function registerToolboxHandlers(): void {
  ipcMain.handle(IPC.toolbox.read, (): IpcResult<ReturnType<typeof readToolbox>> => {
    try {
      return { ok: true, data: readToolbox() }
    } catch (err) {
      return fail(err)
    }
  })

  ipcMain.handle(
    IPC.toolbox.setEnabled,
    (_e, payload: { id: string; enabled: boolean }) => {
      try {
        const id = payload?.id
        if (!id || typeof id !== 'string') return fail(new Error('缺少工具 id'))

        const current = readToolbox()
        const set = new Set(current.disabled)
        if (payload.enabled) set.delete(id)
        else set.add(id)

        return { ok: true as const, data: writeToolbox({ ...current, disabled: [...set] }) }
      } catch (err) {
        return fail(err)
      }
    },
  )

  // 内置原生工具「净图替换」：校验 exe 存在 → detached 拉起 → 传入当前文件夹
  ipcMain.handle(IPC.toolbox.launchImageReplace, (_e, folderPath: string) => {
    try {
      return { ok: true as const, data: launchImageReplace(folderPath ?? '') }
    } catch (err) {
      return fail(err)
    }
  })

  ipcMain.handle(
    IPC.batchRename.execute,
    (_e, payload: { paths: string[]; options: RenameOptions }) => {
      try {
        const res = executeBatchRename(payload?.paths ?? [], payload?.options)
        return { ok: true as const, data: res }
      } catch (err) {
        return fail(err)
      }
    },
  )
}