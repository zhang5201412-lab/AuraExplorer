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

/** 属性弹窗数据（v1.3.2） */
export interface FileStatDetail {
  path: string
  name: string
  isDirectory: boolean
  /** 字节；目录为 0 */
  size: number
  /** 千字节展示用的精确字节数（目录为递归统计） */
  totalSize: number
  /** 目录内直接子项数量 */
  itemCount: number
  birthtime: number
  modifiedAt: number
  /** 只读属性 */
  readonly: boolean
  hidden: boolean
  /** 小写扩展名（不含点） */
  ext: string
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
  /** 用户取消（v1.4.0） */
  cancelled?: boolean
  /** 成功处理的项目数（v1.4.0，多选汇总用） */
  succeeded?: number
  /** 需二次确认永久删除的路径（v1.4.0：目标分区不支持回收站） */
  trashUnsupported?: string[]
}

/** 后台传输实时进度（v1.4.0，主进程 → 渲染进程） */
export interface TransferProgress {
  jobId: string
  mode: 'copy' | 'move'
  currentFile: string
  completedFiles: number
  totalFiles: number
  transferredBytes: number
  totalBytes: number
  percent: number
  speedMbps: number
  startedAt: number
}

/** 传输任务结束事件（v1.4.0） */
export interface TransferDone {
  jobId: string
  ok: boolean
  cancelled?: boolean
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
    /** 写入系统剪贴板（渲染进程 clipboard 在无焦点时会失败，走主进程更稳） */
    writeClipboard: (text: string) => Promise<IpcResult<null>>
    minimize: () => Promise<IpcResult<null>>
    maximizeToggle: () => Promise<IpcResult<boolean>>
    close: () => Promise<IpcResult<null>>
  }
  fs: {
    listDrives: () => Promise<IpcResult<DriveInfo[]>>
    listKnownFolders: () => Promise<IpcResult<KnownFolder[]>>
    readDir: (path: string, requestId?: number) => Promise<IpcResult<FileEntry[]>>
    getPathInfo: (path: string) => Promise<IpcResult<PathInfo>>
    openPath: (path: string) => Promise<IpcResult<null>>
    showInExplorer: (path: string) => Promise<IpcResult<null>>
    createFolder: (parent: string, name: string) => Promise<IpcResult<OperationResult>>
    createFile: (parent: string, name: string, content?: string) => Promise<IpcResult<OperationResult>>
    rename: (path: string, newName: string) => Promise<IpcResult<OperationResult>>
    copy: (sources: string[], targetDir: string) => Promise<IpcResult<OperationResult>>
    move: (sources: string[], targetDir: string) => Promise<IpcResult<OperationResult>>
    /** 取消后台传输；不传 jobId 时取消全部（v1.4.0） */
    cancelTransfer: (jobId?: string) => Promise<IpcResult<boolean>>
    /** 订阅实时传输进度，返回取消订阅函数 */
    onTransferProgress: (cb: (progress: TransferProgress) => void) => () => void
    /** 订阅传输结束事件，返回取消订阅函数 */
    onTransferDone: (cb: (done: TransferDone) => void) => () => void
    trash: (paths: string[]) => Promise<IpcResult<OperationResult>>
    /** 受控永久删除：仅回收站不可用且用户明确确认后调用（v1.4.0） */
    deletePermanently: (paths: string[]) => Promise<IpcResult<OperationResult>>
    /** 切换目录时作废主进程未完成的扫描 */
    cancelReadDir: (requestId: number) => Promise<IpcResult<boolean>>
    /** 清空尚未执行的缩略图队列，防止上一目录积压 */
    clearThumbnailQueue: () => Promise<IpcResult<boolean>>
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
    /** 呼出系统「打开方式…」弹窗（v1.3.2） */
    openWith: (path: string) => Promise<IpcResult<null>>
    /** 零依赖 ZIP 压缩（v1.3.2） */
    zip: (paths: string[], targetDir: string) => Promise<IpcResult<{ zipPath: string; entries: number }>>
    /** 解压到同名子文件夹（v1.3.2） */
    unzip: (zipPath: string) => Promise<IpcResult<{ dir: string; files: number }>>
    /** 属性弹窗所需的详细信息（v1.3.2） */
    stat: (path: string) => Promise<IpcResult<FileStatDetail>>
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
