import { useEffect, useState } from 'react'
import { ImageOff } from 'lucide-react'

/**
 * 图片缩略图单元格。
 * 通过 aura-file:// 自定义协议由 Chromium 直接解码，不走 base64 IPC。
 * loading=lazy + decoding=async 保证大目录滚动不卡顿。
 */
export function Thumbnail({
  path,
  name,
  size = 128,
}: {
  path: string
  name: string
  size?: number
}) {
  const [url, setUrl] = useState<string | null>(null)
  const [failed, setFailed] = useState(false)

  useEffect(() => {
    let alive = true
    setUrl(null)
    setFailed(false)
    void window.aura.fs.thumbUrl(path).then((res) => {
      if (!alive) return
      if (res.ok) setUrl(res.data)
      else setFailed(true)
    })
    return () => {
      alive = false
    }
  }, [path])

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
      className="h-full w-full object-cover"
      style={{ imageRendering: 'auto', maxWidth: size * 4 }}
    />
  )
}

export default Thumbnail