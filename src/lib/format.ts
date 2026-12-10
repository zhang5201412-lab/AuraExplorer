/** 纯格式化工具，无副作用，供各组件复用 */

/** 字节数 → 人类可读（Win11 资源管理器风格） */
export function formatSize(bytes: number): string {
  if (!bytes || bytes <= 0) return ''
  if (bytes < 1024) return `${bytes} 字节`
  const units = ['KB', 'MB', 'GB', 'TB']
  let v = bytes / 1024
  let i = 0
  while (v >= 1024 && i < units.length - 1) {
    v /= 1024
    i += 1
  }
  // 小于 10 保留 1 位小数，否则取整，与 Windows 一致
  const text = v < 10 ? v.toFixed(1) : Math.round(v).toString()
  return `${text} ${units[i]}`
}

/** 毫秒时间戳 → yyyy/MM/dd HH:mm */
export function formatDate(ms: number): string {
  if (!ms) return ''
  const d = new Date(ms)
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}/${pad(d.getMonth() + 1)}/${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`
}

/** 文件类型描述（用于"类型"列） */
export function describeType(entry: { isDirectory: boolean; ext: string; name: string }): string {
  if (entry.isDirectory) return '文件夹'
  if (!entry.ext) return '文件'
  const map: Record<string, string> = {
    txt: '文本文档',
    md: 'Markdown 文档',
    pdf: 'PDF 文档',
    doc: 'Word 文档',
    docx: 'Word 文档',
    xls: 'Excel 工作表',
    xlsx: 'Excel 工作表',
    ppt: 'PowerPoint 演示文稿',
    pptx: 'PowerPoint 演示文稿',
    jpg: 'JPG 图片',
    jpeg: 'JPEG 图片',
    png: 'PNG 图片',
    gif: 'GIF 图片',
    webp: 'WebP 图片',
    bmp: 'BMP 图片',
    svg: 'SVG 图片',
    mp4: 'MP4 视频',
    mkv: 'MKV 视频',
    mp3: 'MP3 音频',
    wav: 'WAV 音频',
    zip: '压缩文件',
    rar: '压缩文件',
    '7z': '压缩文件',
    exe: '应用程序',
    json: 'JSON 文件',
    js: 'JavaScript 文件',
    ts: 'TypeScript 文件',
    tsx: 'TypeScript 文件',
  }
  return map[entry.ext] ?? `${entry.ext.toUpperCase()} 文件`
}

/** 图片扩展名集合（决定是否加载缩略图） */
export const IMAGE_EXTS = new Set(['jpg', 'jpeg', 'png', 'webp', 'gif', 'bmp', 'svg', 'ico', 'avif'])

export function isImage(ext: string): boolean {
  return IMAGE_EXTS.has(ext)
}

/** 把 Windows 路径拆成面包屑分段 */
export interface Crumb {
  label: string
  path: string
}

/**
 * D:\项目\素材 → [{此电脑,''},{D:,'D:\'},{项目,'D:\项目'},{素材,'D:\项目\素材'}]
 * UNC 路径 \\server\share 也能正确处理。
 */
export function splitPath(fullPath: string): Crumb[] {
  const crumbs: Crumb[] = [{ label: '此电脑', path: '' }]
  if (!fullPath) return crumbs

  const normalized = fullPath.replace(/\//g, '\\')
  if (normalized.startsWith('\\\\')) {
    // UNC：\\server\share\a\b
    const parts = normalized.slice(2).split('\\').filter(Boolean)
    if (parts.length < 2) return crumbs
    let acc = '\\\\'
    for (let i = 0; i < parts.length; i += 1) {
      acc = i === 0 ? `\\\\${parts[0]}` : `${acc}\\${parts[i]}`
      crumbs.push({ label: parts[i], path: acc })
    }
    return crumbs
  }

  const parts = normalized.split('\\').filter(Boolean)
  let acc = ''
  for (let i = 0; i < parts.length; i += 1) {
    const part = parts[i]
    if (i === 0) {
      // 盘符
      acc = `${part}\\`
    } else {
      acc = acc.endsWith('\\') ? `${acc}${part}` : `${acc}\\${part}`
    }
    crumbs.push({ label: part, path: acc })
  }
  return crumbs
}

/** 父目录（盘符根目录返回空串表示"此电脑"） */
export function parentPath(fullPath: string): string {
  if (!fullPath) return ''
  const normalized = fullPath.replace(/\//g, '\\').replace(/\\+$/, '')
  if (/^[A-Za-z]:$/.test(normalized)) return ''
  const idx = normalized.lastIndexOf('\\')
  if (idx < 0) return ''
  const parent = normalized.slice(0, idx)
  if (/^[A-Za-z]:$/.test(parent)) return `${parent}\\`
  return parent
}

/** 当前路径最后一段的名字，用于标签页标题 */
export function basename(fullPath: string): string {
  if (!fullPath) return '此电脑'
  const normalized = fullPath.replace(/\//g, '\\').replace(/\\+$/, '')
  if (/^[A-Za-z]:$/.test(normalized)) return normalized
  const idx = normalized.lastIndexOf('\\')
  return idx < 0 ? normalized : normalized.slice(idx + 1) || normalized
}

/** 盘符字母 → 'C:' 形式 */
export function driveOf(fullPath: string): string {
  const m = /^([A-Za-z]):/.exec(fullPath)
  return m ? `${m[1].toUpperCase()}:` : ''
}