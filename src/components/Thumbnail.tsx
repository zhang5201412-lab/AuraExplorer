import { useEffect, useState } from 'react'
import { ImageOff } from 'lucide-react'

/**
 * 图片缩略图单元格。
 *
 * v1.1.0（BUG-016）：主进程已改为返回 256px 缩略图，这里按需请求接近显示尺寸的边长，
 * 并强制 `loading="lazy"` + `decoding="async"`，保证大目录滚动不阻塞主线程。
 */
export function Thumbnail({
  path,
  name,
  size = 128,
  rounded = true,
}: {
  path: string
  name: string
  /** 显示边长，用于向上取合适的缩略图档位 */
  size?: number
  rounded?: boolean
}) {
  const [url, setUrl] = useState<string | null>(null)
  const [failed, setFailed] = useState(false)

  // 向上取档：128 / 256 / 384，避免为 96px 显示去解码 512px 的图
  const bucket = size <= 128 ? 128 : size <= 256 ? 256 : 384

  useEffect(() => {
    let alive = true
    setUrl(null)
    setFailed(false)
    void window.aura.fs.thumbUrl(path, bucket).then((res) => {
      if (!alive) return
      if (res.ok) setUrl(res.data)
      else setFailed(true)
    })
    return () => {
      alive = false
    }
  }, [path, bucket])

  if (failed) {
    return (
      <div className="flex h-full w-full items-center justify-center bg-aura-bg text-aura-text-3">
        <ImageOff size={22} />
      </div>
    )
  }

  if (!url) {
    // 骨架占位，避免布局抖动
    return <div className="h-full w-full animate-pulse rounded-md bg-aura-hover" />
  }

  return (
    <img
      src={url}
      alt={name}
      loading="lazy"
      decoding="async"
      draggable={false}
      onError={() => setFailed(true)}
      className={[
        // Win11 缩略图永远完整显示（contain），不裁切照片边缘
        'h-full w-full object-contain',
        rounded ? 'rounded-[4px]' : '',
      ].join(' ')}
    />
  )
}

export default Thumbnail
