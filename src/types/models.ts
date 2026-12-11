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

/**
 * 视图模式：对齐 Win11 资源管理器的 5 种视图（v1.1.0 / BUG-018）
 * - details   详细信息（列表）
 * - small     小图标
 * - medium    中图标
 * - large     大图标
 * - extraLarge 超大图标
 *
 * v1.2.1：图标类视图的实际尺寸由连续状态 `iconSize` 决定，
 * `ViewMode` 只表示「当前落在哪个档位区间」，用于菜单高亮与文案。
 */
export type ViewMode = 'details' | 'small' | 'medium' | 'large' | 'extraLarge'

/* ---------------- 连续图标尺寸（v1.2.1 / BUG-023） ---------------- */

/** 图标边长下限 px */
export const ICON_SIZE_MIN = 32
/** 图标边长上限 px */
export const ICON_SIZE_MAX = 256
/** Ctrl+滚轮 单次步进 px */
export const ICON_SIZE_STEP = 14
/** 卡片宽度 = 图标边长 + 该留白（v1.2.1 / BUG-024） */
export const CARD_PADDING_X = 32

/** 视图档位预设（同时用于「查看 ▾」菜单与 Ctrl+滚轮档位对齐） */
export const VIEW_PRESETS: {
  key: Exclude<ViewMode, 'details'>
  label: string
  /** 该档位对应的图标边长 */
  size: number
}[] = [
  { key: 'extraLarge', label: '超大图标', size: 200 },
  { key: 'large', label: '大图标', size: 116 },
  { key: 'medium', label: '中图标', size: 68 },
  { key: 'small', label: '小图标', size: 40 },
]

/** 「查看」菜单顺序（含详细信息） */
export const VIEW_MODES: { key: ViewMode; label: string; size: number }[] = [
  ...VIEW_PRESETS,
  { key: 'details', label: '详细信息', size: 16 },
]

export function clampIconSize(v: number): number {
  if (!Number.isFinite(v)) return 116
  return Math.round(Math.max(ICON_SIZE_MIN, Math.min(ICON_SIZE_MAX, v)))
}

/** 图标边长 → 档位（区间划分，供菜单高亮） */
export function presetForSize(iconSize: number): Exclude<ViewMode, 'details'> {
  if (iconSize >= 160) return 'extraLarge'
  if (iconSize >= 95) return 'large'
  if (iconSize >= 55) return 'medium'
  return 'small'
}

/** 档位 → 预设尺寸 */
export function sizeForPreset(key: Exclude<ViewMode, 'details'>): number {
  return VIEW_PRESETS.find((p) => p.key === key)?.size ?? 116
}

/**
 * 名称最大显示行数（未选中态）。
 * 超大图标（>=160px）放宽到 5 行，完整展示长文件名（BUG-024）。
 */
export function nameLineClamp(iconSize: number): number {
  if (iconSize >= 160) return 5
  if (iconSize >= 95) return 3
  return 2
}

/** 视图文案（状态栏用） */
export function viewModeLabel(mode: ViewMode, iconSize: number): string {
  if (mode === 'details') return '详细信息'
  const preset = VIEW_PRESETS.find((p) => p.key === presetForSize(iconSize))
  return preset ? `${preset.label} ${iconSize}px` : '图标'
}

export function viewMeta(mode: ViewMode) {
  return VIEW_MODES.find((v) => v.key === mode) ?? VIEW_MODES[1]
}

/** 应用级设置（持久化于 data/settings.json） */
export interface AppSettings {
  version: number
  /** 上次使用的视图模式 */
  viewMode?: ViewMode
  /** 连续图标边长 px（32~256，v1.2.1） */
  iconSize?: number
  /** 左侧导航栏宽度 px（150~420） */
  sidebarWidth?: number
  /** 左侧导航栏是否显示 */
  sidebarVisible?: boolean
  /** 快捷标签栏是否展开 */
  tagsBarVisible?: boolean
}

export const DEFAULT_SETTINGS: AppSettings = {
  version: 1,
  viewMode: 'large',
  iconSize: 116,
  sidebarWidth: 216,
  sidebarVisible: true,
  tagsBarVisible: true,
}

export const SIDEBAR_MIN_WIDTH = 150
export const SIDEBAR_MAX_WIDTH = 420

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

/** 拼图：缩放方式 */
export type CollageFitMode = 'contain' | 'cover'

/** 拼图：间距风格 */
export type CollageSpacing = 'compact' | 'medium' | 'loose'

/** 拼图：导出格式 */
export type CollageFormat = 'png' | 'jpg'

/** 拼图配置（用户可调项，保持极简） */
export interface CollageOptions {
  /** 每行列数 2/3/4/5 */
  columns: number
  /** contain=完整显示不裁切；cover=整齐铺满居中裁切 */
  fitMode: CollageFitMode
  /** 间距风格 */
  spacing: CollageSpacing
  /** 是否在图片下方标注文件名 */
  showFileName: boolean
  /** 导出格式 */
  format: CollageFormat
}

export const DEFAULT_COLLAGE_OPTIONS: CollageOptions = {
  columns: 4,
  fitMode: 'contain',
  spacing: 'medium',
  showFileName: true,
  format: 'png',
}

/** 间距风格 → 像素值 */
export const COLLAGE_SPACING_PX: Record<CollageSpacing, number> = {
  compact: 8,
  medium: 16,
  loose: 28,
}

/** 可拼图的图片扩展名（严格按 PRD） */
export const COLLAGE_IMAGE_EXTS = ['jpg', 'jpeg', 'png', 'webp', 'bmp'] as const

/** 单次拼图最多图片数（防爆内存） */
export const COLLAGE_MAX_IMAGES = 36

/** 画布安全像素上限（约 40MP，远低于 Chromium 的 ~268MP 崩溃线） */
export const COLLAGE_MAX_PIXELS = 40_000_000

/** 画布单边上限 */
export const COLLAGE_MAX_SIDE = 8192

/** 工具箱开关文件 */
export interface ToolboxFile {
  version: number
  updatedAt: string
  /** 已关闭的工具 id 列表（默认全开，只记录关闭项，新增工具自动继承"开启"） */
  disabled: string[]
}

export const TOOLBOX_FILE_VERSION = 1

/** 批量重命名模式 */
export type RenameMode = 'affix' | 'replace' | 'sequence'

/** 批量重命名配置 */
export interface RenameOptions {
  mode: RenameMode
  /** affix：前缀 / 后缀文本 */
  prefix: string
  suffix: string
  /** replace：查找与替换 */
  find: string
  replaceWith: string
  /** sequence：基础名与起始序号、位数 */
  baseName: string
  startAt: number
  padding: number
}

export const DEFAULT_RENAME_OPTIONS: RenameOptions = {
  mode: 'affix',
  prefix: '',
  suffix: '',
  find: '',
  replaceWith: '',
  baseName: '文件',
  startAt: 1,
  padding: 2,
}

/** 单条重命名预览项 */
export interface RenamePreviewItem {
  path: string
  oldName: string
  newName: string
  /** 原名与新名相同 */
  unchanged: boolean
  /** 新名与已有文件或本批次其它项冲突 */
  conflict: boolean
  /** 冲突原因说明 */
  conflictReason?: string
  /** 非法文件名（含 Windows 禁用字符等） */
  invalid: boolean
}
