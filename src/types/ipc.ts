/** 主进程与渲染进程共享的 IPC 类型定义。禁止在渲染进程直接 import Node 模块。 */

import type { PinnedTab, PinnedTabsFile, ToolboxFile } from './models'

/** 统一响应包络：所有 IPC handler 必须返回该结构 */
export type IpcResult<T> = { ok: true; data: T } | { ok: false; error: string; code?: string }

export interface DriveInfo {
  /** 盘符，如 "C:" */
  letter: string
  /** 展示名，如 "本地磁盘 (C:)" */
  label: string
  /** 卷总容量（字节），未知为 0 */
  totalSize: number
  /** 可用容量（字节），未知为 0 */
  freeSize: number
}

export interface FileEntry {
  name: string
  /** 绝对路径，Windows 反斜杠 */
  path: string
  isDirectory: boolean
  /** 字节；目录为 0 */
  size: number
  /** 毫秒时间戳 */
  modifiedAt: number
  /** 小写扩展名，不含点；目录为空串 */
  ext: string
  isHidden: boolean
}

export interface PathInfo {
  exists: boolean
  isDirectory: boolean
  isFile: boolean
  /** 规范化后的绝对路径 */
  resolved: string
}

export interface AppInfo {
  version: string
  name: string
  platform: string
  electron: string
  chrome: string
  node: string
  userDataPath: string
}

export interface OperationResult {
  ok: boolean
  /** 冲突重命名后的最终路径（如 "a (1).txt"） */
  path?: string
  /** 失败项 */
  failed?: { path: string; reason: string }[]
}

/** 常用位置（桌面/下载/文档/图片） */
export interface KnownFolder {
  key: string
  label: string
  path: string
}

/** 新增常驻标签的返回 */
export interface PinnedAddResult {
  file: PinnedTabsFile
  tab: PinnedTab
  /** true 表示该路径已存在，未新增 */
  duplicated: boolean
}

/** 批量重命名单条结果 */
export interface RenameItemResult {
  /** 成功时为新路径，失败时为原路径 */
  path: string
  oldName: string
  newName: string
  ok: boolean
  /** 名称未变化（配置未命中） */
  unchanged: boolean
  reason?: string
}

/** 批量重命名整体结果 */
export interface BatchRenameResult {
  /** 全部成功才为 true */
  ok: boolean
  renamed: number
  results: RenameItemResult[]
  failed: { path: string; reason: string }[]
}

/** 工具箱状态 */
export type ToolboxState = ToolboxFile

/** 原生工具拉起结果 */
export interface ImageReplaceLaunch {
  /** 实际启动的可执行文件绝对路径（便于排查打包路径问题） */
  exePath: string
  /** 是否传入了文件夹参数 */
  withFolder: boolean
  /** 子进程 pid */
  pid: number
}

/** preload 暴露到 window.aura 的 API 形状 */
export interface AuraApi {
  app: {
    getInfo: () => Promise<IpcResult<AppInfo>>
    minimize: () => Promise<IpcResult<null>>
    maximizeToggle: () => Promise<IpcResult<boolean>>
    close: () => Promise<IpcResult<null>>
  }
  fs: {
    listDrives: () => Promise<IpcResult<DriveInfo[]>>
    listKnownFolders: () => Promise<IpcResult<KnownFolder[]>>
    readDir: (path: string) => Promise<IpcResult<FileEntry[]>>
    getPathInfo: (path: string) => Promise<IpcResult<PathInfo>>
    openPath: (path: string) => Promise<IpcResult<null>>
    showInExplorer: (path: string) => Promise<IpcResult<null>>
    createFolder: (parent: string, name: string) => Promise<IpcResult<OperationResult>>
    createFile: (parent: string, name: string, content?: string) => Promise<IpcResult<OperationResult>>
    rename: (path: string, newName: string) => Promise<IpcResult<OperationResult>>
    copy: (sources: string[], targetDir: string) => Promise<IpcResult<OperationResult>>
    move: (sources: string[], targetDir: string) => Promise<IpcResult<OperationResult>>
    trash: (paths: string[]) => Promise<IpcResult<OperationResult>>
    saveImage: (defaultName: string, dataUrl: string) => Promise<IpcResult<OperationResult>>
    thumbUrl: (
      path: string,
      size?: number,
      /** 无缩略图时是否回退系统图标；false 用于前端自行决定矢量/位图 */
      iconFallback?: boolean,
    ) => Promise<IpcResult<string>>
    /** 该文件在 Windows 中注册的真实关联图标 URL（v1.3.0） */
    iconUrl: (path: string) => Promise<IpcResult<string>>
    /** 把文件拖出到外部程序（PS / AI / 微信 / 桌面），v1.3.0 */
    startDrag: (paths: string[]) => Promise<IpcResult<null>>
    /** 外部拖入：把 DataTransfer 的 File 换成磁盘绝对路径（Electron 32+ 必须用 webUtils） */
    pathForFile: (file: File) => string
  }
  store: {
    read: (key: string) => Promise<IpcResult<unknown>>
    write: (key: string, value: unknown) => Promise<IpcResult<null>>
    getUserDataPath: () => Promise<IpcResult<string>>
  }
  pinned: {
    list: () => Promise<IpcResult<PinnedTabsFile>>
    add: (payload: { path: string; alias?: string; color?: string }) => Promise<IpcResult<PinnedAddResult>>
    update: (payload: { id: string; alias?: string; color?: string }) => Promise<IpcResult<PinnedTabsFile>>
    remove: (id: string) => Promise<IpcResult<PinnedTabsFile>>
    reorder: (ids: string[]) => Promise<IpcResult<PinnedTabsFile>>
    /** 返回 { [tabId]: 路径是否仍然有效 } */
    validate: (ids: string[]) => Promise<IpcResult<Record<string, boolean>>>
  }
  collage: {
    /** 保存到指定目录，返回最终文件路径 */
    saveToDir: (payload: {
      dir: string
      dataUrl: string
      format: 'png' | 'jpg'
    }) => Promise<IpcResult<OperationResult>>
    /** 系统另存为对话框 */
    saveAs: (payload: {
      dataUrl: string
      format: 'png' | 'jpg'
      defaultDir?: string
    }) => Promise<IpcResult<OperationResult>>
    /** 写入系统剪贴板 */
    copyToClipboard: (payload: { dataUrl: string; format: 'png' | 'jpg' }) => Promise<IpcResult<OperationResult>>
  }
  toolbox: {
    read: () => Promise<IpcResult<ToolboxState>>
    /** 设置某工具开关，返回最新状态 */
    setEnabled: (payload: { id: string; enabled: boolean }) => Promise<IpcResult<ToolboxState>>
    /** 拉起内置原生工具 ImageReplace.exe（净图替换），传入当前浏览文件夹 */
    launchImageReplace: (folderPath: string) => Promise<IpcResult<ImageReplaceLaunch>>
  }
  batchRename: {
    execute: (payload: {
      paths: string[]
      options: import('./models').RenameOptions
    }) => Promise<IpcResult<BatchRenameResult>>
  }
}
