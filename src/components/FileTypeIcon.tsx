import { useEffect, useState } from 'react'
import { FluentFileIcon, FluentFolder } from './FluentIcons'

/**
 * 小尺寸文件图标（v1.3.0 / BUG-027）。
 *
 * 详细信息 / 小图标模式下不再用内置 SVG 猜测类型，而是取
 * Windows 为该扩展名注册的**真实关联图标**（`aura-file://icon/`），
 * 彻底消除错图标与灰白未知图标。
 *
 * 文件夹继续使用 Win11 明黄渐变立体文件夹。
 * 图标未到位时先用内置 SVG 占位，避免闪烁空白。
 */
export function FileTypeIcon({
  path,
  ext,
  isDirectory,
  size = 18,
}: {
  path: string
  ext: string
  isDirectory: boolean
  size?: number
}) {
  const [url, setUrl] = useState<string | null>(null)

  useEffect(() => {
    if (isDirectory) return
    let alive = true
    setUrl(null)
    void window.aura.fs.iconUrl(path).then((res) => {
      if (alive && res.ok) setUrl(res.data)
    })
    return () => {
      alive = false
    }
  }, [path, isDirectory])

  if (isDirectory) return <FluentFolder size={size} className="shrink-0" />

  if (!url) {
    return <FluentFileIcon ext={ext} isDirectory={false} size={size} className="shrink-0" />
  }

  return (
    <img
      src={url}
      alt=""
      width={size}
      height={size}
      loading="lazy"
      decoding="async"
      draggable={false}
      className="shrink-0 object-contain"
      style={{ width: size, height: size }}
    />
  )
}

export default FileTypeIcon
