import { useEffect, useState } from 'react'
import { ImageOff } from 'lucide-react'

/**
 * 文件预览单元格（v1.3.0）。
 *
 * 链路：
 *   1. `aura-file://thumb/` —— Windows 原生缩略图（PSD / AI / PDF / INDD / CDR / 视频 全支持）
 *   2. 无缩略图 → `aura-file://icon/` —— Windows 真实关联图标（不再是灰白方块）
 *   3. 都失败 → lucide 占位
 *
 * 性能：
 *   - `bucket` 固定请求档位，Ctrl+滚轮缩放不会重新请求主进程；
 *   - `loading="lazy"` + `decoding="async"`，上百个 PSD 也不会同时解码。
 */
export function Thumbnail({
  path,
  name,
  isDirectory = false,
  size = 128,
  bucket: fixedBucket,
  rounded = true,
  allowThumb = true,
}: {
  path: string
  name: string
  isDirectory?: boolean
  /** 显示边长（仅影响布局，不影响是否重新请求） */
  size?: number
  /** 固定请求档位（Ctrl+滚轮缩放时保持稳定，避免重复请求主进程） */
  bucket?: number
  rounded?: boolean
  /** small/medium 视图可只请求系统图标，省掉解码 */
  allowThumb?: boolean
}) {
  const [url, setUrl] = useState<string | null>(null)
  const [failed, setFailed] = useState(false)
  /** 当前 url 来源：缩略图 or 系统图标（系统图标只有 32px，不能拉伸到 200px） */
  const [src, setSrc] = useState<'thumb' | 'icon'>('thumb')

  const bucket = fixedBucket ?? (size <= 128 ? 128 : size <= 256 ? 256 : 384)

  useEffect(() => {
    let alive = true
    setUrl(null)
    setFailed(false)

    const load = async () => {
      if (allowThumb) {
        const res = await window.aura.fs.thumbUrl(path, bucket)
        if (!alive) return
        if (res.ok) {
          setSrc('thumb')
          setUrl(res.data)
          return
        }
      }
      // 缩略图不可用（无 Shell 提供程序 / 非图片）→ 真实关联图标
      const icon = await window.aura.fs.iconUrl(path)
      if (!alive) return
      if (icon.ok) {
        setSrc('icon')
        setUrl(icon.data)
      } else setFailed(true)
    }

    void load()
    return () => {
      alive = false
    }
  }, [path, bucket, allowThumb])

  if (failed || isDirectory) {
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
      onError={async () => {
        const icon = await window.aura.fs.iconUrl(path)
        if (icon.ok && icon.data !== url) {
          setSrc('icon')
          setUrl(icon.data)
        } else setFailed(true)
      }}
      className={[
        // 缩略图铺满并 contain；系统图标只有 32px，居中显示避免放大糊掉
        src === 'icon' ? 'object-contain' : 'h-full w-full object-contain',
        rounded ? 'rounded-[4px]' : '',
      ].join(' ')}
      style={
        src === 'icon'
          ? { width: Math.min(size, 64), height: Math.min(size, 64) }
          : undefined
      }
    />
  )
}

export default Thumbnail
