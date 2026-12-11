import { BrowserWindow, clipboard, ipcMain } from 'electron'
import { IPC } from '../ipc-channels'
import type { AppInfo, IpcResult } from '../../src/types/ipc'
import { getUserDataPath } from '../services/store-service'

const ok = <T>(data: T): IpcResult<T> => ({ ok: true, data })
const fail = (error: string): IpcResult<never> => ({ ok: false, error })

function senderWindow(event: Electron.IpcMainInvokeEvent): BrowserWindow | null {
  return BrowserWindow.fromWebContents(event.sender)
}

export function registerAppHandlers(appVersion: string): void {
  // 渲染进程 clipboard 在窗口失焦时会抛 'Document is not focused'，统一走主进程
  ipcMain.handle(IPC.app.writeClipboard, (_e, text: string): IpcResult<null> => {
    try {
      clipboard.writeText(typeof text === 'string' ? text : '')
      return ok(null)
    } catch (error) {
      return fail(error instanceof Error ? error.message : String(error))
    }
  })

  ipcMain.handle(IPC.app.getInfo, (): IpcResult<AppInfo> => {
    try {
      return ok({
        version: appVersion,
        name: 'AuraExplorer',
        platform: process.platform,
        electron: process.versions.electron,
        chrome: process.versions.chrome,
        node: process.versions.node,
        userDataPath: getUserDataPath(),
      })
    } catch (err) {
      return fail(err instanceof Error ? err.message : String(err))
    }
  })

  ipcMain.handle(IPC.app.minimize, (event) => {
    senderWindow(event)?.minimize()
    return ok(null)
  })

  ipcMain.handle(IPC.app.maximizeToggle, (event): IpcResult<boolean> => {
    const win = senderWindow(event)
    if (!win) return fail('窗口不存在')
    if (win.isMaximized()) win.unmaximize()
    else win.maximize()
    return ok(win.isMaximized())
  })

  ipcMain.handle(IPC.app.close, (event) => {
    senderWindow(event)?.close()
    return ok(null)
  })
}
