import { protocol } from 'electron'
import fs from 'node:fs'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import { getFileIcon, getThumbnail } from './thumb-service'

/**
 * 本地文件预览协议（v1.3.0）。
 *
 *   aura-file://thumb/?p=<path>&s=256   缩略图（Windows Shell 原生，全格式）
 *   aura-file://icon/?p=<path>          Windows 真实关联图标（app.getFileIcon）
 *
 * 为什么走自定义协议：
 *   - 大图 base64 会让 IPC 传几 MB 字符串，列表滚动明显卡顿，内存无法回收；
 *   - 由 <img src> 直接请求，Chromium 负责解码与图片缓存，零 IPC 开销。
 *
 * v1.3.0 变化（BUG-027）：
 *   - **取消 9 种图片扩展名白名单**：PSD / AI / PDF / INDD / CDR / EPS / 视频等
 *     只要 Windows 能出缩略图就能预览；
 *   - 缩略图失败自动回退真实关联图标，不再出现灰白方块或错图标；
 *   - 安全边界改为「已存在的普通文件 + 体积上限 + 非目录」，而非扩展名白名单。
 */

/** 必须在 app ready 之前调用 */
export function registerFileSchemePrivileged(): void {
  protocol.registerSchemesAsPrivileged([
    {
      scheme: 'aura-file',
      privileges: {
        standard: true,
        secure: true,
        supportFetchAPI: true,
        bypassCSP: false,
        stream: true,
      },
    },
  ])
}

/** 缩略图请求边长上限 */
const MAX_SIZE = 512
/** 单文件体积上限（超过视为异常，不读） */
const MAX_FILE_BYTES = 512 * 1024 * 1024

/**
 * 把本地绝对路径转成缩略图 URL（用 query 传路径，规避 URL 把 "D:" 当 hostname）。
 * @param iconFallback 无缩略图时是否回退系统图标（false 时直接 404，由前端决定用矢量还是位图）
 */
export function toThumbUrl(absPath: string, size = 256, iconFallback = true): string {
  return `aura-file://thumb/?p=${encodeURIComponent(absPath)}&s=${size}${iconFallback ? '' : '&f=0'}`
}

/** 把本地绝对路径转成系统关联图标 URL */
export function toIconUrl(absPath: string): string {
  return `aura-file://icon/?p=${encodeURIComponent(absPath)}`
}

function pngResponse(data: Buffer): Response {
  return new Response(new Uint8Array(data), {
    status: 200,
    headers: {
      'Content-Type': 'image/png',
      'Content-Length': String(data.length),
      'Cache-Control': 'private, max-age=300',
    },
  })
}

/** SVG 原样返回（矢量、体积小） */
function svgResponse(target: string): Response | null {
  try {
    const st = fs.statSync(target)
    if (!st.isFile() || st.size === 0) return null
    const data = fs.readFileSync(target)
    return new Response(new Uint8Array(data), {
      status: 200,
      headers: {
        'Content-Type': 'image/svg+xml',
        'Content-Length': String(data.length),
        'Cache-Control': 'private, max-age=300',
      },
    })
  } catch {
    return null
  }
}

/** 校验目标为「存在的普通文件」且体积合理 */
function isServableFile(target: string): boolean {
  try {
    const st = fs.statSync(target)
    return st.isFile() && st.size > 0 && st.size <= MAX_FILE_BYTES
  } catch {
    return false
  }
}

export function registerFileProtocol(): void {
  protocol.handle('aura-file', async (request) => {
    try {
      const url = new URL(request.url)
      const raw = url.searchParams.get('p')
      if (!raw) return new Response('Missing path', { status: 400 })

      const target = raw.replace(/\//g, '\\')
      const isIcon = url.pathname.startsWith('/icon')
      const ext = path.extname(target).slice(1).toLowerCase()

      if (ext === 'svg') {
        const res = svgResponse(target)
        if (res) return res
      }

      if (!isServableFile(target)) return new Response('Not Found', { status: 404 })

      if (isIcon) {
        const icon = await getFileIcon(target)
        return icon ? pngResponse(icon.data) : new Response('No icon', { status: 404 })
      }

      const sizeParam = Number(url.searchParams.get('s'))
      const size = Number.isFinite(sizeParam) && sizeParam > 0 ? Math.min(MAX_SIZE, sizeParam) : 256

      const thumb = await getThumbnail(target, size)
      if (thumb) return pngResponse(thumb.data)

      // f=0：前端明确要求「只给真缩略图」，不掺图标，便于它自己决定用矢量还是位图
      const allowIconFallback = url.searchParams.get('f') !== '0'
      if (!allowIconFallback) return new Response('No thumbnail', { status: 404 })

      // 没有系统缩略图 → 回退真实关联图标（彻底消除灰白方块）
      const icon = await getFileIcon(target)
      if (icon) return pngResponse(icon.data)

      return new Response('No preview', { status: 404 })
    } catch (err) {
      console.error('[aura-file] 协议处理失败:', request.url, err)
      return new Response('Not Found', { status: 404 })
    }
  })
}

/** 保留导出，部分调用方仍在用（如拼图引擎） */
export function fileUrlFor(absPath: string): string {
  return pathToFileURL(absPath).toString()
}
