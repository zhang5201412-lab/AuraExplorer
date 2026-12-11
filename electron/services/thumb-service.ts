import { nativeImage } from 'electron'
import fs from 'node:fs'
import path from 'node:path'

/**
 * 原生缩略图服务（v1.1.0 / BUG-016）。
 *
 * 背景：v1.0.x 的 aura-file:// 直接返回**完整原图**流。
 * 一个 8MB / 6000×4000 的 JPG，Chromium 每次都要解码成 ~96MB 位图，
 * 大图标视图下几十张图同时解码 → 明显掉帧、内存飙升。
 *
 * 现在：主进程用 Electron 原生 `nativeImage.createThumbnailFromPath`
 * （Windows 走系统缩略图缓存，最快）生成 256px 的 PNG，
 * 并在主进程维护 LRU 内存缓存（默认 200 张），同一张图只解码一次。
 *
 * 零原生编译依赖：只用 Electron 内置能力，不引入 sharp / canvas。
 */

const DEFAULT_SIZE = 256
const MAX_SIZE = 512
const CACHE_LIMIT = 200
/** 系统缩略图提供程序偶尔会卡住，超时后回退到直接缩放 */
const THUMB_TIMEOUT = 2500

/** SVG 无法被 nativeImage 解码，直接按原文件返回（体积小且矢量无损） */
const RAW_EXTS = new Set(['svg'])

interface CacheItem {
  data: Buffer
  contentType: string
}

/** LRU：Map 插入有序，命中时删了再塞回队尾 */
const cache = new Map<string, CacheItem>()
/** 同 key 并发请求合并，避免同一张图被多次解码 */
const inflight = new Map<string, Promise<CacheItem | null>>()

function cacheGet(key: string): CacheItem | undefined {
  const hit = cache.get(key)
  if (!hit) return undefined
  cache.delete(key)
  cache.set(key, hit)
  return hit
}

function cacheSet(key: string, item: CacheItem): void {
  cache.delete(key)
  cache.set(key, item)
  while (cache.size > CACHE_LIMIT) {
    const oldest = cache.keys().next().value
    if (oldest === undefined) break
    cache.delete(oldest)
  }
}

function withTimeout<T>(p: Promise<T>, ms: number): Promise<T | null> {
  return new Promise((resolve) => {
    let done = false
    const timer = setTimeout(() => {
      if (!done) {
        done = true
        resolve(null)
      }
    }, ms)
    p.then(
      (v) => {
        if (done) return
        done = true
        clearTimeout(timer)
        resolve(v)
      },
      () => {
        if (done) return
        done = true
        clearTimeout(timer)
        resolve(null)
      },
    )
  })
}

/** SVG 等无法解码的格式：原样返回，交给 Chromium 渲染 */
function readRaw(target: string): CacheItem | null {
  try {
    const st = fs.statSync(target)
    if (!st.isFile()) return null
    const ext = path.extname(target).slice(1).toLowerCase()
    return {
      data: fs.readFileSync(target),
      contentType: ext === 'svg' ? 'image/svg+xml' : 'application/octet-stream',
    }
  } catch {
    return null
  }
}

/**
 * 生成缩略图。返回值可直接作为 HTTP 响应体。
 * 失败时返回 null，由调用方决定回退策略。
 */
async function buildThumbnail(target: string, size: number): Promise<CacheItem | null> {
  const ext = path.extname(target).slice(1).toLowerCase()

  if (RAW_EXTS.has(ext)) return readRaw(target)

  // 1) 系统缩略图（Windows Shell / macOS QuickLook），最快且带系统缓存
  const fromShell = await withTimeout(
    nativeImage.createThumbnailFromPath(target, { width: size, height: size }),
    THUMB_TIMEOUT,
  )
  if (fromShell && !fromShell.isEmpty()) {
    // 系统缩略图可能给了非正方形，按长边缩到 size 内即可
    const resized =
      fromShell.getSize().width > size || fromShell.getSize().height > size
        ? fromShell.resize({ width: size, quality: 'good' })
        : fromShell
    return { data: resized.toPNG(), contentType: 'image/png' }
  }

  // 2) 回退：直接读原图再缩放（小图很快；超大图会慢，但有缓存兜底）
  const img = nativeImage.createFromPath(target)
  if (!img.isEmpty()) {
    const resized = img.resize({ width: size, quality: 'good' })
    return { data: resized.toPNG(), contentType: 'image/png' }
  }

  // 3) 再回退：原样返回（例如 Electron 不支持的格式）
  return readRaw(target)
}

/** 对外入口：带缓存 */
export function getThumbnail(target: string, size = DEFAULT_SIZE): Promise<CacheItem | null> {
  const safeSize = Math.max(32, Math.min(MAX_SIZE, Math.round(size)))
  const key = `${target.toLowerCase()}@${safeSize}`

  const hit = cacheGet(key)
  if (hit) return Promise.resolve(hit)

  const running = inflight.get(key)
  if (running) return running

  const task = buildThumbnail(target, safeSize)
    .then((item) => {
      if (item) cacheSet(key, item)
      return item
    })
    .finally(() => inflight.delete(key))

  inflight.set(key, task)
  return task
}

/** 供诊断/测试使用 */
export function thumbCacheStats(): { size: number; limit: number } {
  return { size: cache.size, limit: CACHE_LIMIT }
}
