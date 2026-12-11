import type { FileEntry } from '../../types/ipc'
import {
  COLLAGE_MAX_PIXELS,
  COLLAGE_MAX_SIDE,
  COLLAGE_SPACING_PX,
  type CollageOptions,
} from '../../types/models'

/**
 * 拼图渲染引擎（纯 Canvas 2D，零原生依赖）。
 *
 * 布局模型：
 *   ┌──────────────────────────────┐
 *   │  gap                          │
 *   │  ┌────┐ ┌────┐ ┌────┐        │  ← 每格 cellW × cellH
 *   │  │    │ │    │ │    │        │
 *   │  └────┘ └────┘ └────┘        │
 *   │  文件名  文件名  文件名        │  ← 可选 labelH
 *   └──────────────────────────────┘
 *
 * 防爆内存：
 *   1. 图片数上限由调用方控制在 36；
 *   2. 这里根据列数与总像素上限反推单格尺寸，绝不让画布超过 COLLAGE_MAX_PIXELS；
 *   3. 单边也限制在 COLLAGE_MAX_SIDE 内（Chromium 单边上限约 16384）。
 */

/** 单格目标宽度（视觉基准，最终会按像素上限缩放） */
const BASE_CELL = 420
/** 文件名字体与行高（相对单格宽度缩放） */
const LABEL_RATIO = 0.048
const LABEL_MIN = 11

export interface LayoutMetrics {
  width: number
  height: number
  columns: number
  rows: number
  gap: number
  padding: number
  cellW: number
  cellH: number
  labelH: number
  fontSize: number
}

/** 计算画布布局。导出与预览共用，保证所见即所得。 */
export function computeLayout(count: number, options: CollageOptions): LayoutMetrics {
  const columns = Math.max(1, Math.min(5, options.columns))
  const rows = Math.max(1, Math.ceil(count / columns))
  const gap = COLLAGE_SPACING_PX[options.spacing]
  const padding = gap

  // 先按基准格宽推算
  let cellW = BASE_CELL
  let fontSize = Math.max(LABEL_MIN, Math.round(cellW * LABEL_RATIO))
  let labelH = options.showFileName ? Math.round(fontSize * 2.1) : 0
  let cellH = cellW + labelH

  const buildMetrics = (): LayoutMetrics => ({
    width: padding * 2 + columns * cellW + (columns - 1) * gap,
    height: padding * 2 + rows * cellH + (rows - 1) * gap,
    columns,
    rows,
    gap,
    padding,
    cellW,
    cellH,
    labelH,
    fontSize,
  })

  // 超限时按比例缩小，直到满足像素与单边限制
  let metrics = buildMetrics()
  let guard = 0
  while (
    (metrics.width * metrics.height > COLLAGE_MAX_PIXELS ||
      metrics.width > COLLAGE_MAX_SIDE ||
      metrics.height > COLLAGE_MAX_SIDE) &&
    guard < 40
  ) {
    const scale = 0.9
    cellW = Math.max(80, Math.floor(cellW * scale))
    fontSize = Math.max(9, Math.round(cellW * LABEL_RATIO))
    labelH = options.showFileName ? Math.round(fontSize * 2.1) : 0
    cellH = cellW + labelH
    metrics = buildMetrics()
    guard += 1
  }

  return metrics
}

/** 已加载的图片及其元信息 */
export interface LoadedImage {
  entry: FileEntry
  img: HTMLImageElement
}

/** 预加载一张图片（走 aura-file:// 协议，Chromium 负责解码与缓存） */
export function loadImage(entry: FileEntry): Promise<LoadedImage> {
  return new Promise((resolve, reject) => {
    void window.aura.fs.thumbUrl(entry.path).then((res) => {
      if (!res.ok) {
        reject(new Error(`无法读取图片：${entry.name}`))
        return
      }
      const img = new Image()
      img.decoding = 'async'
      img.onload = () => resolve({ entry, img })
      img.onerror = () => reject(new Error(`图片解码失败：${entry.name}`))
      img.src = res.data
    })
  })
}

/** 并发预加载（限制并发，避免同时解码几十张大图导致内存尖峰） */
export async function loadImages(entries: FileEntry[], concurrency = 4): Promise<LoadedImage[]> {
  const result: LoadedImage[] = []
  let cursor = 0

  const worker = async () => {
    for (;;) {
      const idx = cursor
      cursor += 1
      if (idx >= entries.length) return
      try {
        result[idx] = await loadImage(entries[idx])
      } catch {
        // 单张失败不阻塞整体，渲染时该格留白并标注失败
        result[idx] = { entry: entries[idx], img: null as unknown as HTMLImageElement }
      }
    }
  }

  await Promise.all(Array.from({ length: Math.min(concurrency, entries.length) }, worker))
  return result
}

/** 文件名过长时中间省略，保证可读 */
function ellipsize(ctx: CanvasRenderingContext2D, name: string, maxWidth: number): string {
  if (ctx.measureText(name).width <= maxWidth) return name
  const ext = name.lastIndexOf('.')
  const base = ext > 0 ? name.slice(0, ext) : name
  const suffix = ext > 0 ? name.slice(ext) : ''
  let lo = 0
  let hi = base.length
  while (lo < hi) {
    const mid = Math.ceil((lo + hi) / 2)
    const candidate = `${base.slice(0, mid)}…${suffix}`
    if (ctx.measureText(candidate).width <= maxWidth) lo = mid
    else hi = mid - 1
  }
  return `${base.slice(0, Math.max(1, lo))}…${suffix}`
}

/**
 * 绘制拼图到给定 canvas。
 * 返回实际使用的布局，供调用方显示尺寸信息。
 */
export function drawCollage(
  canvas: HTMLCanvasElement,
  images: LoadedImage[],
  options: CollageOptions,
): LayoutMetrics {
  const metrics = computeLayout(images.length, options)
  const { width, height, columns, gap, padding, cellW, cellH, labelH, fontSize } = metrics

  canvas.width = width
  canvas.height = height

  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('无法获取 Canvas 2D 上下文')

  // 白底（PNG/JPG 都统一白底，干净）
  ctx.fillStyle = '#ffffff'
  ctx.fillRect(0, 0, width, height)

  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'

  images.forEach((item, i) => {
    const col = i % columns
    const row = Math.floor(i / columns)
    const x = padding + col * (cellW + gap)
    const y = padding + row * (cellH + gap)
    const boxW = cellW
    const boxH = cellH - labelH

    if (!item.img) {
      // 加载失败的格子：浅灰底 + 说明
      ctx.fillStyle = '#f3f3f3'
      ctx.fillRect(x, y, boxW, boxH)
      ctx.fillStyle = '#9a9a9a'
      ctx.font = `${Math.max(10, Math.round(fontSize * 0.9))}px "Segoe UI", "Microsoft YaHei", sans-serif`
      ctx.fillText('加载失败', x + boxW / 2, y + boxH / 2)
    } else {
      const iw = item.img.naturalWidth
      const ih = item.img.naturalHeight
      if (!iw || !ih) return

      if (options.fitMode === 'contain') {
        // 完整显示：等比缩放到能放进格子，居中，不裁切
        const scale = Math.min(boxW / iw, boxH / ih)
        const dw = Math.max(1, Math.round(iw * scale))
        const dh = Math.max(1, Math.round(ih * scale))
        const dx = x + Math.round((boxW - dw) / 2)
        const dy = y + Math.round((boxH - dh) / 2)
        ctx.drawImage(item.img, dx, dy, dw, dh)
      } else {
        // 整齐铺满：等比放大到覆盖格子，居中裁切
        const scale = Math.max(boxW / iw, boxH / ih)
        const dw = iw * scale
        const dh = ih * scale
        const dx = x + (boxW - dw) / 2
        const dy = y + (boxH - dh) / 2
        ctx.save()
        ctx.beginPath()
        ctx.rect(x, y, boxW, boxH)
        ctx.clip()
        ctx.drawImage(item.img, dx, dy, dw, dh)
        ctx.restore()
      }
    }

    // 文件名
    if (options.showFileName) {
      ctx.fillStyle = '#4a4a4a'
      ctx.font = `${fontSize}px "Segoe UI", "Microsoft YaHei", sans-serif`
      const text = ellipsize(ctx, item.entry.name, cellW - 8)
      ctx.fillText(text, x + cellW / 2, y + boxH + labelH / 2)
    }
  })

  return metrics
}

/** 按格式导出 dataURL */
export function exportDataUrl(canvas: HTMLCanvasElement, options: CollageOptions): string {
  return options.format === 'jpg'
    ? canvas.toDataURL('image/jpeg', 0.92)
    : canvas.toDataURL('image/png')
}