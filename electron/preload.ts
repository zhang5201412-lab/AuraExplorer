import { contextBridge, ipcRenderer, webUtils } from 'electron'
import { IPC } from './ipc-channels'
import type { AuraApi, TransferDone, TransferProgress } from '../src/types/ipc'

/**
 * 通过 contextBridge 白名单暴露主进程能力。
 * 渲染进程无法访问 Node，只能调用此处定义的方法。
 */
const api: AuraApi = {
  app: {
    getInfo: () => ipcRenderer.invoke(IPC.app.getInfo),
    writeClipboard: (text) => ipcRenderer.invoke(IPC.app.writeClipboard, text),
    minimize: () => ipcRenderer.invoke(IPC.app.minimize),
    maximizeToggle: () => ipcRenderer.invoke(IPC.app.maximizeToggle),
    close: () => ipcRenderer.invoke(IPC.app.close),
  },
  fs: {
    listDrives: () => ipcRenderer.invoke(IPC.fs.listDrives),
    listKnownFolders: () => ipcRenderer.invoke(IPC.fs.listKnownFolders),
    readDir: (path, requestId) => ipcRenderer.invoke(IPC.fs.readDir, path, requestId),
    getPathInfo: (path) => ipcRenderer.invoke(IPC.fs.getPathInfo, path),
    openPath: (path) => ipcRenderer.invoke(IPC.fs.openPath, path),
    showInExplorer: (path) => ipcRenderer.invoke(IPC.fs.showInExplorer, path),
    createFolder: (parent, name) => ipcRenderer.invoke(IPC.fs.createFolder, parent, name),
    createFile: (parent, name, content) =>
      ipcRenderer.invoke(IPC.fs.createFile, parent, name, content),
    rename: (path, newName) => ipcRenderer.invoke(IPC.fs.rename, path, newName),
    copy: (sources, targetDir) => ipcRenderer.invoke(IPC.fs.copy, sources, targetDir),
    move: (sources, targetDir) => ipcRenderer.invoke(IPC.fs.move, sources, targetDir),
    cancelTransfer: (jobId) => ipcRenderer.invoke(IPC.fs.cancelTransfer, jobId),
    onTransferProgress: (cb) => {
      const listener = (_e: unknown, progress: TransferProgress) => cb(progress)
      ipcRenderer.on(IPC.fs.transferProgress, listener)
      return () => ipcRenderer.removeListener(IPC.fs.transferProgress, listener)
    },
    onTransferDone: (cb) => {
      const listener = (_e: unknown, done: TransferDone) => cb(done)
      ipcRenderer.on(IPC.fs.transferDone, listener)
      return () => ipcRenderer.removeListener(IPC.fs.transferDone, listener)
    },
    trash: (paths) => ipcRenderer.invoke(IPC.fs.trash, paths),
    deletePermanently: (paths) => ipcRenderer.invoke(IPC.fs.deletePermanently, paths),
    cancelReadDir: (requestId) => ipcRenderer.invoke(IPC.fs.cancelReadDir, requestId),
    clearThumbnailQueue: () => ipcRenderer.invoke(IPC.fs.clearThumbnailQueue),
    saveImage: (defaultName, dataUrl) =>
      ipcRenderer.invoke(IPC.fs.saveImage, defaultName, dataUrl),
    thumbUrl: (path, size, iconFallback) =>
      ipcRenderer.invoke(IPC.fs.thumbUrl, path, size, iconFallback),
    iconUrl: (path) => ipcRenderer.invoke(IPC.fs.iconUrl, path),
    startDrag: (paths) => ipcRenderer.invoke(IPC.fs.startDrag, paths),
    openWith: (path) => ipcRenderer.invoke(IPC.fs.openWith, path),
    zip: (paths, targetDir) => ipcRenderer.invoke(IPC.fs.zip, paths, targetDir),
    unzip: (zipPath) => ipcRenderer.invoke(IPC.fs.unzip, zipPath),
    stat: (path) => ipcRenderer.invoke(IPC.fs.stat, path),
    /**
     * 外部拖入时把 File 换成真实磁盘路径。
     * Electron 32+ 移除了 File.path，必须走 webUtils.getPathForFile。
     */
    pathForFile: (file) => {
      try {
        return webUtils.getPathForFile(file)
      } catch {
        return ''
      }
    },
  },
  store: {
    read: (key) => ipcRenderer.invoke(IPC.store.read, key),
    write: (key, value) => ipcRenderer.invoke(IPC.store.write, key, value),
    getUserDataPath: () => ipcRenderer.invoke(IPC.store.getUserDataPath),
  },
  pinned: {
    list: () => ipcRenderer.invoke(IPC.pinned.list),
    add: (payload) => ipcRenderer.invoke(IPC.pinned.add, payload),
    update: (payload) => ipcRenderer.invoke(IPC.pinned.update, payload),
    remove: (id) => ipcRenderer.invoke(IPC.pinned.remove, id),
    reorder: (ids) => ipcRenderer.invoke(IPC.pinned.reorder, ids),
    validate: (ids) => ipcRenderer.invoke(IPC.pinned.validate, ids),
  },
  collage: {
    saveToDir: (payload) => ipcRenderer.invoke(IPC.collage.saveToDir, payload),
    saveAs: (payload) => ipcRenderer.invoke(IPC.collage.saveAs, payload),
    copyToClipboard: (payload) => ipcRenderer.invoke(IPC.collage.copyToClipboard, payload),
  },
  toolbox: {
    read: () => ipcRenderer.invoke(IPC.toolbox.read),
    setEnabled: (payload) => ipcRenderer.invoke(IPC.toolbox.setEnabled, payload),
    launchImageReplace: (folderPath) =>
      ipcRenderer.invoke(IPC.toolbox.launchImageReplace, folderPath),
  },
  batchRename: {
    execute: (payload) => ipcRenderer.invoke(IPC.batchRename.execute, payload),
  },
}

contextBridge.exposeInMainWorld('aura', api)
