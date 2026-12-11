import { useEffect, useState } from 'react'
import { ImageOff } from 'lucide-react'
import { FluentFileIcon } from './FluentIcons'
import { BITMAP_ICON_MAX, isShortcut, prefersCrispVector } from '../lib/crisp-icons'

/**
 * 文件预览单元格（v1.3.1）。
 *
 * 判定顺序：
 *   1. `aura-file://thumb/...&f=0` 只取**真缩略图**（不回退图标，避免把 32px 图标误当成缩略图）
 *   2. 拿到图后按 `naturalWidth` 分流：
 *      - ≥128 → 真缩略图，铺满容器
 *      - ≤64  → 位图图标，按「原尺寸 ×1.5 且 ≤72px」居中，**绝不拉成 160px 马赛克**
 *   3. 没有真缩略图：常见文档/压缩格式 → 内置高清 SVG；其余 → 系统关联图标（同样限幅）
 *
 * 快捷方式（.lnk）额外叠加 Win11 箭头角标。
 */
export function Thumbnail({
  path,
  name,
  ext = '',
  size = 128,
  bucket: fixedBucket,
  rounded = true,
  allowThumb = true,
}: {
  path: string
  name: string
  ext?: string
  /** 显示边长 */
  size?: number
  /** 固定请求档位（Ctrl+滚轮缩放时保持稳定，避免重复请求主进程） */
  bucket?: number
  rounded?: boolean
  /** small/medium 视图可只请求系统图标，省掉解码 */
  allowThumb?: boolean
}) {
  const [url, setUrl] = useState<string | null>(null)
  const [natural, setNatural] = useState(0)
  /** true = 位图图标（需限幅）；false = 真缩略图（可铺满） */
  const [asIcon, setAsIcon] = useState(false)
  const [failed, setFailed] = useState(false)

  const bucket = fixedBucket ?? (size <= 128 ? 128 : size <= 256 ? 256 : 384)
  const shortcut = isShortcut(ext)
  const crisp = prefersCrispVector(ext)

  useEffect(() => {
    let alive = true
    setUrl(null)
    setFailed(false)
    setNatural(0)
    setAsIcon(false)

    // 常见文档/压缩格式直接走矢量图标，请求都不发（省一次 404 往返）
    if (crisp && !shortcut) return

    const load = async () => {
      // 协议内部已做「缩略图 → 系统图标」回退，这里拿到的一定是可渲染的图
      if (allowThumb) {
        const res = await window.aura.fs.thumbUrl(path, bucket, true)
        if (!alive) return
        if (res.ok) {
          setUrl(res.data)
          return
        }
      }
      const icon = await window.aura.fs.iconUrl(path)
      if (!alive) return
      if (icon.ok) {
        setAsIcon(true)
        setUrl(icon.data)
      } else setFailed(true)
    }

    void load()
    return () => {
      alive = false
    }
  }, [path, bucket, allowThumb, crisp, shortcut])

  // 常见文档/压缩格式且无真缩略图 → 内置 SVG（任意尺寸锐利）
  if (!url && crisp && !shortcut && !failed) {
    return <FluentFileIcon ext={ext} isDirectory={false} size={size} className="shrink-0" />
  }

  if (url) {
    const isBitmap = asIcon || (natural > 0 && natural <= 64)
    const cap = Math.min(size, Math.max(BITMAP_ICON_MAX, natural > 0 ? natural * 1.5 : BITMAP_ICON_MAX))
    const side = isBitmap ? cap : size

    return (
      <div
        className={
          isBitmap ? 'relative flex h-full w-full items-center justify-center' : 'relative h-full w-full'
        }
      >
        <img
          src={url}
          alt={name}
          loading="lazy"
          decoding="async"
          draggable={false}
          onLoad={(e) => {
            const w = e.currentTarget.naturalWidth || 0
            setNatural(w)
            setAsIcon(w > 0 && w <= 64)
          }}
          onError={() => setFailed(true)}
          className={[
            'object-contain',
            isBitmap ? '' : 'h-full w-full',
            rounded ? 'rounded-[4px]' : '',
          ].join(' ')}
          style={isBitmap ? { width: side, height: side } : undefined}
        />
        {shortcut && <ShortcutBadge size={size} />}
      </div>
    )
  }

  if (failed) {
    if (crisp) return <FluentFileIcon ext={ext} isDirectory={false} size={size} className="shrink-0" />
    return (
      <div className="flex h-full w-full items-center justify-center bg-aura-bg text-aura-text-3">
        <ImageOff size={22} />
      </div>
    )
  }

  // 骨架占位，避免布局抖动
  return <div className="h-full w-full animate-pulse rounded-md bg-aura-hover" />
}

/** Win11 快捷方式箭头角标（左下角小白圈 + 蓝色箭头） */
function ShortcutBadge({ size }: { size: number }) {
  const box = Math.max(14, Math.min(22, Math.round(size * 0.22)))
  return (
    <span
      className="pointer-events-none absolute bottom-0 left-0 flex items-center justify-center rounded-full bg-white/95 shadow-[0_1px_2px_rgba(0,0,0,0.25)]"
      style={{ width: box, height: box }}
      aria-label="快捷方式"
    >
      <svg width={box * 0.62} height={box * 0.62} viewBox="0 0 16 16" fill="none">
        <path
          d="M4 12 11.2 4.8M11.2 4.8H6.1M11.2 4.8v5.1"
          stroke="#0067C0"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
    </span>
  )
}

export default Thumbnail
