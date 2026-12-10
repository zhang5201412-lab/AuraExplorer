import { ipcMain } from 'electron'
import { IPC } from '../ipc-channels'
import type { IpcResult } from '../../src/types/ipc'
import { getUserDataPath, readStore, writeStore } from '../services/store-service'

export function registerStoreHandlers(): void {
  ipcMain.handle(IPC.store.read, (_e, key: string): IpcResult<unknown> => {
    try {
      return { ok: true, data: readStore(key) }
    } catch (err) {
      return { ok: false, error: err instanceof Error ? err.message : String(err) }
    }
  })

  ipcMain.handle(IPC.store.write, (_e, key: string, value: unknown): IpcResult<null> => {
    try {
      writeStore(key, value)
      return { ok: true, data: null }
    } catch (err) {
      return { ok: false, error: err instanceof Error ? err.message : String(err) }
    }
  })

  ipcMain.handle(IPC.store.getUserDataPath, (): IpcResult<string> => {
    try {
      return { ok: true, data: getUserDataPath() }
    } catch (err) {
      return { ok: false, error: err instanceof Error ? err.message : String(err) }
    }
  })
}
