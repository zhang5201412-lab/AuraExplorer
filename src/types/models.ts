/** 业务数据模型（渲染进程使用） */

/** 常驻标签，持久化于 userData/data/tags.json */
export interface PinnedTag {
  id: string
  /** 文件夹绝对路径，唯一键 */
  path: string
  /** 用户自定义别名，1~32 字符 */
  alias: string
  /** 排序权重，升序 0..n-1 */
  order: number
  /** 图标标识，MVP 固定 'folder' */
  icon: string
  /** ISO 时间串 */
  createdAt: string
}

export interface TagsFile {
  version: number
  updatedAt: string
  tags: PinnedTag[]
}

/** 视图模式 */
export type ViewMode = 'list' | 'grid'

/** 排序字段 */
export type SortField = 'name' | 'modifiedAt' | 'type' | 'size'

/** 排序方向 */
export type SortDirection = 'asc' | 'desc'

/** 剪贴板操作类型 */
export type ClipboardMode = 'copy' | 'cut'

/** 剪贴板状态（仅存于渲染进程内存，不落盘） */
export interface ClipboardState {
  mode: ClipboardMode
  paths: string[]
}

/** 拼图配置 */
export interface CollageOptions {
  columns: number
  cellSize: number
  showFileName: boolean
  backgroundColor: string
  gap: number
}

export const DEFAULT_COLLAGE_OPTIONS: CollageOptions = {
  columns: 4,
  cellSize: 320,
  showFileName: true,
  backgroundColor: '#ffffff',
  gap: 8,
}

/** 工具箱开关文件 */
export interface ToolboxFile {
  version: number
  disabled: string[]
}
