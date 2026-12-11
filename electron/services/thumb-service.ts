import { app, nativeImage, shell } from 'electron'
import fs from 'node:fs'
import path from 'node:path'

/**
 * 原生缩略图 + 系统关联图标服务（v1.1 起 / v1.3.0 扩展）。
 *
 * 背景
 *   v1.0 直接返回完整原图流，几 MB 的图每次解码成上百 MB 位图，列表滚动必卡。
 *   v1.1 改为 nativeImage 生成 256px 缩略图 + LRU 200，但只服务 9 种图片扩展名，
 *   PSD / AI / PDF / INDD / CDR 一律 403 —— 而这正是设计师最常打交道的格式（BUG-027）。
 *
 * 现在（v1.3.0）
 *   - 缩略图：任何**已存在文件**都可请求，由 Windows Shell 缩略图提供程序生成 256px PNG；
 *   - 图标：失败时由协议层回退 `app.getFileIcon()` 取真实关联图标（消除灰白未知图标）；
 *   - 并发：缩略图生成进**并发 4 的队列**，上百个 PSD 不会同时解码把主进程拖死；
 *   - 缓存：缩略图 LRU 300，图标按扩展名 + 按路径双层缓存。
 */

const DEFAULT_SIZE = 256
const MAX_SIZE = 512
/** 缩略图 LRU 上限（v1.3.0 从 200 提到 300） */
const THUMB_CACHE_LIMIT = 300
/** 同时进行的原生解码数（性能红线：v1.4.0 从 4 降至 3） */
const MAX_CONCURRENT = 3
/** 系统缩略图提供程序偶尔卡住，超时后回退（v1.4.0：2500ms → 1500ms） */
const THUMB_TIMEOUT = 1500
/** 超大文件（PSB / 视频）不做缩略图，避免读几百 MB 去解码 */
const MAX_FILE_BYTES = 512 * 1024 * 1024
/** 单张缩略图的源文件上限：超过直接回退真实图标，避免巨型 PSD 卡住 Shell */
const MAX_THUMB_FILE_BYTES = 64 * 1024 * 1024

interface CacheItem {
  data: Buffer
  contentType: string
}

/* ---------------- LRU 缓存 ---------------- */

const thumbCache = new Map<string, CacheItem>()
const thumbInflight = new Map<string, Promise<CacheItem | null>>()
const iconByPath = new Map<string, CacheItem | null>()
/** 按扩展名复用（同类型的系统图标完全一致，省掉重复调用） */
const iconByExt = new Map<string, CacheItem | null>()

function lruGet(map: Map<string, CacheItem>, key: string): CacheItem | undefined {
  const hit = map.get(key)
  if (!hit) return undefined
  map.delete(key)
  map.set(key, hit)
  return hit
}

function lruSet(map: Map<string, CacheItem>, key: string, item: CacheItem, limit: number): void {
  map.delete(key)
  map.set(key, item)
  while (map.size > limit) {
    const oldest = map.keys().next().value
    if (oldest === undefined) break
    map.delete(oldest)
  }
}

/* ---------------- 并发队列（最多 3 个同时生成，切换目录可整体作废） ---------------- */

let running = 0
/** 队列代次：切换目录时 +1，旧排队任务唤醒后直接放弃，绝不积压到新目录 */
let queueEpoch = 0
interface Waiter {
  resolve: (valid: boolean) => void
  epoch: number
}
const waiting: Waiter[] = []

function acquireSlot(): Promise<boolean> {
  const epoch = queueEpoch
  if (running < MAX_CONCURRENT) {
    running += 1
    return Promise.resolve(epoch === queueEpoch)
  }
  return new Promise<boolean>((resolve) => {
    waiting.push({ resolve, epoch })
  })
}

function releaseSlot(): void {
  running = Math.max(0, running - 1)
  const next = waiting.shift()
  if (next) {
    running += 1
    next.resolve(next.epoch === queueEpoch)
  }
}

/** 作废所有排队中的缩略图/图标任务（BUG-031） */
export function clearThumbnailQueue(): void {
  queueEpoch += 1
  const pending = waiting.splice(0)
  for (const waiter of pending) waiter.resolve(false)
  // 允许新目录对同一路径重新发起请求；旧 Promise 会自然解析为 null
  thumbInflight.clear()
}

/**
 * 删除/移动前清理主进程缩略图缓存中涉及该路径的记录（BUG-032）。
 * 缓存中的 PNG 本身不持有文件句柄，但 inflight 任务可能仍在读取源路径；
 * 同步清掉可显著降低 shell.trashItem 遇到 EBUSY 的概率。
 */
export function invalidateThumbnailsForPath(target: string): void {
  const normalized = target
    .replace(/\//g, '\\')
    .replace(/\\+$/, '')
    .toLowerCase()
  if (!normalized) return

  const hits = (key: string): boolean =>
    key === normalized || key.startsWith(`${normalized}\\`) || key.startsWith(`${normalized}@`)
  for (const key of [...thumbCache.keys()]) if (hits(key)) thumbCache.delete(key)
  for (const key of [...thumbInflight.keys()]) if (hits(key)) thumbInflight.delete(key)
  for (const key of [...iconByPath.keys()]) if (hits(key)) iconByPath.delete(key)
}

/** 队列已作废时返回 null，不执行原生解码 */
async function withSlot<T>(task: () => Promise<T>): Promise<T | null> {
  const valid = await acquireSlot()
  if (!valid) return null
  try {
    return await task()
  } finally {
    releaseSlot()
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
    // v1.4.1：超时定时器不得拖住主进程退出
    timer.unref?.()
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

/* ---------------- 快捷方式（.lnk）解析 ---------------- */

interface ShortcutTarget {
  /** 真实目标（.exe 等），可能为空 */
  target: string
  /** 自定义图标文件，可能为空 */
  icon: string
}

/**
 * 解析 Windows 快捷方式（v1.3.1 / BUG-029）。
 * 直接对 .lnk 调 getFileIcon 只会得到通用空白页图标，
 * 必须先用 shell.readShortcutLink 拿到 target / icon 再取图标。
 */
function resolveShortcut(target: string): ShortcutTarget | null {
  if (process.platform !== 'win32') return null
  try {
    const details = shell.readShortcutLink(target)
    const raw = details.icon || details.target || ''
    // icon 可能是 "C:\a\b.exe,0" 形式，去掉尾部的 ,index
    const iconPath = raw.replace(/,\s*-?\d+$/, '').trim()
    const resolvedIcon = iconPath && fs.existsSync(iconPath) ? iconPath : ''
    const resolvedTarget =
      details.target && fs.existsSync(details.target) ? details.target : ''
    if (!resolvedIcon && !resolvedTarget) return null
    return { target: resolvedTarget, icon: resolvedIcon }
  } catch {
    return null
  }
}

/** 快捷方式优先用自定义图标，其次用目标程序 */
function shortcutSource(target: string): ShortcutTarget | null {
  const sc = resolveShortcut(target)
  if (!sc) return null
  return { target: sc.target, icon: sc.icon }
}

/* ---------------- 缩略图 ---------------- */

/** SVG 体积小且矢量无损，直接返回原文件（nativeImage 不能解码 SVG） */
function readRaw(target: string): CacheItem | null {
  try {
    const st = fs.statSync(target)
    if (!st.isFile() || st.size === 0) return null
    return { data: fs.readFileSync(target), contentType: 'image/svg+xml' }
  } catch {
    return null
  }
}

/**
 * 生成缩略图。失败返回 null，由协议层回退到系统关联图标。
 * 不再有扩展名白名单：Windows Shell 能出图的格式（PSD/AI/PDF/INDD/CDR/视频…）都能出图。
 */
async function buildThumbnail(target: string, size: number): Promise<CacheItem | null> {
  const ext = path.extname(target).slice(1).toLowerCase()
  if (ext === 'svg') return readRaw(target)

  // .lnk：先解析出真实目标/自定义图标，再按目标取高清图标
  if (ext === 'lnk') {
    const sc = shortcutSource(target)
    const source = sc?.icon || sc?.target
    if (source) {
      const fromTarget = await withTimeout(
        nativeImage.createThumbnailFromPath(source, { width: size, height: size }),
        THUMB_TIMEOUT,
      )
      if (fromTarget && !fromTarget.isEmpty()) {
        const dim = fromTarget.getSize()
        const img =
          dim.width > size || dim.height > size
            ? fromTarget.resize({ width: size, quality: 'best' })
            : fromTarget
        return { data: img.toPNG(), contentType: 'image/png' }
      }
      const sys = await app.getFileIcon(source, { size: 'large' }).catch(() => null)
      if (sys && !sys.isEmpty()) return { data: sys.toPNG(), contentType: 'image/png' }
    }
  }

  try {
    const st = fs.statSync(target)
    // 巨型 PSD/PSB/视频即使有 Shell 扩展也可能同步解码数十秒；
    // 直接跳过缩略图，协议层回退真实关联图标，保证队列不被拖死。
    if (!st.isFile() || st.size === 0 || st.size > MAX_THUMB_FILE_BYTES) return null
  } catch {
    return null
  }

  // 1) Windows Shell 缩略图（系统缓存，最快）
  const fromShell = await withTimeout(
    nativeImage.createThumbnailFromPath(target, { width: size, height: size }),
    THUMB_TIMEOUT,
  )
  if (fromShell && !fromShell.isEmpty()) {
    const dim = fromShell.getSize()
    const img =
      dim.width > size || dim.height > size ? fromShell.resize({ width: size, quality: 'good' }) : fromShell
    return { data: img.toPNG(), contentType: 'image/png' }
  }

  // 2) 回退：Electron 能直接解码的位图（PNG / JPG / BMP / WEBP…）
  const img = nativeImage.createFromPath(target)
  if (!img.isEmpty()) {
    return { data: img.resize({ width: size, quality: 'good' }).toPNG(), contentType: 'image/png' }
  }

  // 3) 确实没有缩略图 → 交给调用方回退系统图标
  return null
}

/** 对外：LRU + 并发队列 + 同 key 合并 */
export function getThumbnail(target: string, size = DEFAULT_SIZE): Promise<CacheItem | null> {
  const safeSize = Math.max(32, Math.min(MAX_SIZE, Math.round(size)))
  const key = `${target.toLowerCase()}@${safeSize}`

  const hit = lruGet(thumbCache, key)
  if (hit) return Promise.resolve(hit)

  const runningTask = thumbInflight.get(key)
  if (runningTask) return runningTask

  const task = withSlot(() => buildThumbnail(target, safeSize))
    .then((item) => {
      if (item) lruSet(thumbCache, key, item, THUMB_CACHE_LIMIT)
      return item
    })
    .finally(() => thumbInflight.delete(key))

  thumbInflight.set(key, task)
  return task
}

/* ---------------- 系统关联图标（app.getFileIcon） ---------------- */

async function buildFileIcon(target: string): Promise<CacheItem | null> {
  try {
    const img = await app.getFileIcon(target, { size: 'large' })
    if (!img || img.isEmpty()) return null
    return { data: img.toPNG(), contentType: 'image/png' }
  } catch {
    return null
  }
}

/**
 * 取文件在 Windows 中注册的真实关联图标。
 * 先按扩展名命中（同类型图标一致），再按路径，最后才真正调系统接口。
 * 失败也缓存 null，避免上百个无图标文件反复打系统 API。
 */
export function getFileIcon(target: string): Promise<CacheItem | null> {
  const ext = path.extname(target).slice(1).toLowerCase()

  // 快捷方式按「具体路径」缓存，且必须解析目标后再取图标
  if (ext === 'lnk') {
    const lnkKey = target.toLowerCase()
    if (iconByPath.has(lnkKey)) return Promise.resolve(iconByPath.get(lnkKey) ?? null)
    return withSlot(async () => {
      const sc = shortcutSource(target)
      const source = sc?.icon || sc?.target
      let item: CacheItem | null = null
      if (source) {
        item = await buildFileIcon(source)
        if (!item) {
          const hi = await withTimeout(
            nativeImage.createThumbnailFromPath(source, { width: 256, height: 256 }),
            THUMB_TIMEOUT,
          )
          if (hi && !hi.isEmpty()) item = { data: hi.toPNG(), contentType: 'image/png' }
        }
      }
      if (!item) item = await buildFileIcon(target)
      if (iconByPath.size < 1024) iconByPath.set(lnkKey, item)
      return item
    })
  }

  const extKey = ext ? `ext:${ext}` : ''

  if (extKey && iconByExt.has(extKey)) return Promise.resolve(iconByExt.get(extKey) ?? null)

  const pathKey = target.toLowerCase()
  if (iconByPath.has(pathKey)) {
    const cached = iconByPath.get(pathKey) ?? null
    if (cached && extKey) iconByExt.set(extKey, cached)
    return Promise.resolve(cached)
  }

  return withSlot(() => buildFileIcon(target)).then((item) => {
    if (extKey && iconByExt.size < 512) iconByExt.set(extKey, item)
    if (iconByPath.size < 1024) iconByPath.set(pathKey, item)
    return item
  })
}

/** 诊断用：并发与缓存状态 */
export function thumbCacheStats(): {
  thumbs: number
  thumbLimit: number
  icons: number
  running: number
  queued: number
} {
  return {
    thumbs: thumbCache.size,
    thumbLimit: THUMB_CACHE_LIMIT,
    icons: iconByExt.size,
    running,
    queued: waiting.length,
  }
}
