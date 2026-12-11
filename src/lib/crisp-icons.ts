/**
 * 清晰的矢量图标覆盖范围（v1.3.1 / BUG-029）。
 *
 * 这些格式 Windows 往往只提供 32px 的系统图标，在大图标视图里拉伸必然马赛克。
 * 与其放大位图，不如直接改用内置 SVG 图标 —— 任意尺寸都锐利。
 *
 * 注意：**不包含** psd/psb/ai/pdf/cdr/indd/eps 等由 Shell 提供真实缩略图的格式，
 * 它们必须优先走 aura-file://thumb/。
 */
const CRISP_SVG_EXTS = new Set([
  // Office / 文档
  'doc', 'docx', 'rtf', 'odt',
  'xls', 'xlsx', 'csv', 'ods',
  'ppt', 'pptx', 'odp',
  'txt', 'md', 'log', 'ini', 'cfg', 'conf',
  // 压缩包
  'zip', 'rar', '7z', 'tar', 'gz', 'bz2', 'xz',
  // 矢量/印刷（无缩略图时退化）
  'eps',
])

/** 该扩展名是否应优先用内置 SVG（避免位图拉伸） */
export function prefersCrispVector(ext: string): boolean {
  return CRISP_SVG_EXTS.has(ext.toLowerCase())
}

/** 位图图标渲染上限：不超过原图 1.5 倍（48px 图标最多 72px） */
export const BITMAP_ICON_MAX = 72

/** 快捷方式扩展名 */
export function isShortcut(ext: string): boolean {
  return ext.toLowerCase() === 'lnk'
}
