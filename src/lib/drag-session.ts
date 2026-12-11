/**
 * 拖拽会话状态（v1.3.0）。
 *
 * 为什么用模块级单例而不是 Context：
 *   - HTML5 DnD 的 `dataTransfer.getData()` 在 dragover 阶段读不到，
 *     只能靠 `types.includes(mime)` 判断类别，拿不到「拖了哪些路径」；
 *   - 用单例可让任意投放目标在 dragenter/dragover 时立刻拿到完整载荷，
 *     无需序列化，也没有 Provider 层级问题。
 */

export const AURA_DRAG_MIME = 'application/x-aura-paths'
/** 兼容别名（部分环境对自定义 MIME 的类型暴露不稳定，双写更稳） */
export const AURA_DRAG_MIME_ALT = 'application/x-aura-drag'

export interface DragPayload {
  /** 正在拖动的绝对路径 */
  paths: string[]
  /** 拖动开始时所在目录（用于判断「拖回原目录」） */
  sourceDir: string
  /** 是否全部为文件夹（拖到快捷标签栏固定时要求全为文件夹） */
  allDirectories: boolean
  /** 是否全部为文件（用于提示拖出到外部） */
  allFiles: boolean
}

let current: DragPayload | null = null

export const dragSession = {
  start(payload: DragPayload): void {
    current = payload
  },
  get(): DragPayload | null {
    return current
  },
  end(): void {
    current = null
  },
}

/**
 * 路径解析器由列表组件注册：
 * 卡片自己只知道「我被拖了」，需要外部告诉它「当前选中了哪些、所在目录是什么」。
 * 用注册函数避免把 selected 数组透传给每个 memo 卡片（会破坏 memo）。
 */
type DragResolver = (entryPath: string, isSelected: boolean) => DragPayload | null

let resolver: DragResolver | null = null

export function registerDragResolver(fn: DragResolver | null): void {
  resolver = fn
}

export function resolveDragPayload(entryPath: string, isSelected: boolean): DragPayload | null {
  return resolver ? resolver(entryPath, isSelected) : null
}

/**
 * 从 dataTransfer 里兜底解析路径。
 * drop 阶段 getData 是可用的（dragover 阶段不可用），
 * 因此即使模块会话被意外清空，仍能从 dataTransfer 恢复。
 */
export function readPathsFromDataTransfer(dt: DataTransfer | null): string[] {
  if (!dt) return []
  for (const mime of [AURA_DRAG_MIME, AURA_DRAG_MIME_ALT]) {
    try {
      const raw = dt.getData(mime)
      if (!raw) continue
      const parsed = JSON.parse(raw)
      if (Array.isArray(parsed) && parsed.length > 0) return parsed as string[]
    } catch {
      /* 尝试下一个 */
    }
  }
  return []
}

/** 判断一次 dragover 是否携带「本应用内部拖拽」 */
export function hasInternalPayload(dt: DataTransfer | null): boolean {
  if (!dt) return false
  if (current) return true
  const types = Array.from(dt.types)
  return types.includes(AURA_DRAG_MIME) || types.includes(AURA_DRAG_MIME_ALT)
}

/**
 * 目录归一化：去掉末尾分隔符，但**保留盘符根** `D:\`。
 * 若直接去尾斜杠，'D:\' 会变成 'D:'，而 Node 把 'D:' 解析为"该盘当前目录"，
 * 会导致拖到盘符根时文件被移进进程工作目录。
 */
export function normalizeDir(p: string): string {
  const t = p.replace(/\//g, '\\').replace(/[\\/]+$/, '')
  if (/^[A-Za-z]:$/.test(t)) return `${t}\\`
  return t
}

/** 归一化路径比较（忽略末尾分隔符与大小写） */
export function samePath(a: string, b: string): boolean {
  const norm = (s: string) => normalizeDir(s).toLowerCase()
  return norm(a) === norm(b)
}

/** child 是否等于 parent 或位于 parent 内 */
export function isInside(child: string, parent: string): boolean {
  const a = normalizeDir(child).toLowerCase()
  const b = normalizeDir(parent).toLowerCase()
  if (a === b) return true
  return a.startsWith(b.endsWith('\\') ? b : `${b}\\`)
}
