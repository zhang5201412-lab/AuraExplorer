import { useEffect, useState } from 'react'
import { FluentFileIcon, FluentFolder } from './FluentIcons'
import { isShortcut, prefersCrispVector } from '../lib/crisp-icons'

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
  const shortcut = isShortcut(ext)
  // 常见文档/压缩格式直接用内置 SVG：比 32px 位图锐利得多
  const crisp = prefersCrispVector(ext)

  useEffect(() => {
    if (isDirectory || (crisp && !shortcut)) return
    let alive = true
    setUrl(null)
    void window.aura.fs.iconUrl(path).then((res) => {
      if (alive && res.ok) setUrl(res.data)
    })
    return () => {
      alive = false
    }
  }, [path, isDirectory, crisp, shortcut])

  if (isDirectory) return <FluentFolder size={size} className="shrink-0" />

  if (crisp && !shortcut) {
    return <FluentFileIcon ext={ext} isDirectory={false} size={size} className="shrink-0" />
  }

  if (!url) {
    return <FluentFileIcon ext={ext} isDirectory={false} size={size} className="shrink-0" />
  }

  return (
    <span className="relative inline-flex shrink-0" style={{ width: size, height: size }}>
      <img
        src={url}
        alt=""
        loading="lazy"
        decoding="async"
        draggable={false}
        className="object-contain"
        style={{ width: size, height: size }}
      />
      {shortcut && (
        <span
          className="pointer-events-none absolute -bottom-[2px] -left-[2px] flex items-center justify-center rounded-full bg-white"
          style={{ width: Math.max(8, size * 0.55), height: Math.max(8, size * 0.55) }}
        >
          <svg width={size * 0.36} height={size * 0.36} viewBox="0 0 16 16" fill="none">
            <path
              d="M4 12 11.2 4.8M11.2 4.8H6.1M11.2 4.8v5.1"
              stroke="#0067C0"
              strokeWidth="2.4"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
        </span>
      )}
    </span>
  )
}

export default FileTypeIcon
