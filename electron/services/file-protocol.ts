import { protocol } from 'electron'
import path from 'node:path'
import { pathToFileURL } from 'node:url'

/**
 * 本地图片缩略图服务。
 *
 * 为什么不走 base64：
 *   - 大图 base64 会让 IPC 通道传输几 MB 字符串，列表滚动时明显卡顿；
 *   - 每张图都会占用渲染进程内存无法回收。
 *
 * 方案：注册自定义特权协议 aura-file://，由 <img src> 直接请求，
 * Chromium 自己负责解码与缓存，零 IPC 开销、零内存泄漏。
 *
 * 安全：只允许读取白名单内的图片扩展名，且必须是已存在的文件；
 *       禁止通过该协议读取非图片文件（防止探测系统文件内容）。
 */

const IMAGE_EXTS = new Set(['jpg', 'jpeg', 'png', 'webp', 'gif', 'bmp', 'ico', 'avif', 'svg'])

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

const MIME: Record<string, string> = {
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  png: 'image/png',
  webp: 'image/webp',
  gif: 'image/gif',
  bmp: 'image/bmp',
  ico: 'image/x-icon',
  avif: 'image/avif',
  svg: 'image/svg+xml',
}

/** 把本地绝对路径转成 aura-file:// URL */
export function toThumbUrl(absPath: string): string {
  // 关键：URL 解析器会把 aura-file://D:/x 里的 "D:" 当成 hostname
  // （变成小写 d 且丢掉冒号），导致盘符丢失、路径变成 \\d\...
  // 因此改用 query 传参，彻底规避路径/主机解析歧义：
  //   D:\a\b.png → aura-file://thumb/?p=D%3A%5Ca%5Cb.png
  return `aura-file://thumb/?p=${encodeURIComponent(absPath)}`
}

export function registerFileProtocol(): void {
  protocol.handle('aura-file', async (request) => {
    try {
      const url = new URL(request.url)
      // 目标路径从 query 参数 p 读取，彻底规避 URL 对盘符的 hostname 解析
      const raw = url.searchParams.get('p')
      if (!raw) return new Response('Missing path', { status: 400 })

      const target = raw.replace(/\//g, '\\')
      const ext = path.extname(target).slice(1).toLowerCase()
      if (!IMAGE_EXTS.has(ext)) {
        return new Response('Forbidden: only image files are served', { status: 403 })
      }

      // 直接读文件流返回，不依赖 net.fetch(file://) 的协议栈行为
      const { createReadStream, statSync } = await import('node:fs')
      const st = statSync(target)
      if (!st.isFile()) return new Response('Not a file', { status: 404 })

      const stream = createReadStream(target)
      const body = stream as unknown as ReadableStream
      return new Response(body, {
        status: 200,
        headers: {
          'Content-Type': MIME[ext] ?? 'application/octet-stream',
          'Content-Length': String(st.size),
          'Cache-Control': 'no-cache',
        },
      })
    } catch (err) {
      console.error('[aura-file] 协议处理失败:', request.url, err)
      return new Response('Not Found', { status: 404 })
    }
  })
}