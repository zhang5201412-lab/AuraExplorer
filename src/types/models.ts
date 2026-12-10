/** 业务数据模型（渲染进程使用） */

/** 常驻标签，持久化于 <userData>/pinned-tabs.json */
export interface PinnedTab {
  id: string
  /** 文件夹绝对路径（唯一键，比较时忽略大小写与末尾分隔符） */
  path: string
  /** 用户自定义别名，1~32 字符 */
  alias: string
  /** 色点标识，取 PIN_COLORS 中的 key */
  color: PinnedColorKey
  /** 排序权重，升序 0..n-1 */
  order: number
  /** ISO 时间串 */
  createdAt: string
}

export interface PinnedTabsFile {
  version: number
  updatedAt: string
  tabs: PinnedTab[]
}

/** Win11 柔和预设色（色点标记） */
export const PIN_COLORS = [
  { key: 'blue', label: '蓝', value: '#0067c0' },
  { key: 'purple', label: '紫', value: '#8764b8' },
  { key: 'teal', label: '青', value: '#038387' },
  { key: 'green', label: '绿', value: '#498205' },
  { key: 'orange', label: '橙', value: '#ca5010' },
  { key: 'pink', label: '粉', value: '#c239b3' },
] as const

export type PinnedColorKey = (typeof PIN_COLORS)[number]['key']

export const DEFAULT_PIN_COLOR: PinnedColorKey = 'blue'

/** 取色值，未知 key 回退默认蓝 */
export function pinColorValue(key: string): string {
  return PIN_COLORS.find((c) => c.key === key)?.value ?? PIN_COLORS[0].value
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
