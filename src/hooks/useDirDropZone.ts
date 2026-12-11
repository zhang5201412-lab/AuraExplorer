import { useCallback, useEffect, useRef, useState } from 'react'
import { dragSession, hasInternalPayload } from '../lib/drag-session'

/**
 * 目录投放区（v1.3.0）。
 *
 * 用**事件委托**而不是给每个卡片挂一套 handlers：
 *   - 列表里可能有几百个文件夹卡片，逐项绑定 dragenter/leave 会明显拖慢拖拽；
 *   - 目标目录写在元素的 `data-drop-dir` 上，容器一次监听即可。
 *
 * 支持同时处理两类投放：
 *   1. 应用内部拖拽（dragSession 有载荷）→ 移动 / Ctrl 复制
 *   2. 外部拖入（Windows 资源管理器 / 微信等）→ 复制到该目录
 */
export function useDirDropZone(options: {
  /** 内部拖拽投放：paths 源路径，dir 目标目录，copy 是否复制 */
  onDropInto: (paths: string[], dir: string, copy: boolean) => void
  /** 外部文件投放：files 为浏览器 File 列表，dir 为目标目录（null 表示未命中目录） */
  onDropFiles?: (files: File[], dir: string | null) => void
}) {
  const { onDropInto, onDropFiles } = options
  const [overDir, setOverDir] = useState<string | null>(null)
  const depth = useRef(0)

  /** 从事件目标向上找最近的 data-drop-dir */
  const resolveDir = useCallback((target: EventTarget | null): string | null => {
    const el = (target as HTMLElement | null)?.closest?.('[data-drop-dir]') as HTMLElement | null
    if (!el) return null
    const dir = el.getAttribute('data-drop-dir')
    return dir && dir.length > 0 ? dir : null
  }, [])

  // 拖拽结束（无论是否成功投放）都要清掉高亮
  useEffect(() => {
    const clear = () => {
      depth.current = 0
      setOverDir(null)
    }
    window.addEventListener('dragend', clear)
    window.addEventListener('drop', clear)
    return () => {
      window.removeEventListener('dragend', clear)
      window.removeEventListener('drop', clear)
    }
  }, [])

  const onDragEnter = useCallback(
    (e: React.DragEvent) => {
      if (!hasInternalPayload(e.dataTransfer) && !(e.dataTransfer?.types ?? []).includes('Files')) return
      depth.current += 1
      const dir = resolveDir(e.target)
      if (dir) setOverDir(dir)
    },
    [resolveDir],
  )

  const onDragOver = useCallback(
    (e: React.DragEvent) => {
      const internal = hasInternalPayload(e.dataTransfer)
      const hasFiles = (e.dataTransfer?.types ?? []).includes('Files')
      if (!internal && !hasFiles) return

      const dir = resolveDir(e.target)
      if (!dir) {
        setOverDir(null)
        return
      }
      e.preventDefault()
      e.stopPropagation()
      if (e.dataTransfer) {
        e.dataTransfer.dropEffect = internal ? (e.ctrlKey ? 'copy' : 'move') : 'copy'
      }
      setOverDir(dir)
    },
    [resolveDir],
  )

  const onDragLeave = useCallback((e: React.DragEvent) => {
    depth.current = Math.max(0, depth.current - 1)
    if (depth.current === 0) setOverDir(null)
    void e
  }, [])

  const onDrop = useCallback(
    (e: React.DragEvent) => {
      depth.current = 0
      setOverDir(null)

      const dir = resolveDir(e.target)
      const internal = dragSession.get()

      if (internal) {
        if (!dir) return
        e.preventDefault()
        e.stopPropagation()
        onDropInto(internal.paths, dir, e.ctrlKey || e.metaKey)
        dragSession.end()
        return
      }

      const files = Array.from(e.dataTransfer?.files ?? [])
      if (files.length > 0 && onDropFiles) {
        e.preventDefault()
        e.stopPropagation()
        onDropFiles(files, dir)
      }
    },
    [onDropFiles, onDropInto, resolveDir],
  )

  return {
    /** 当前悬停的目标目录（用于高亮） */
    overDir,
    handlers: { onDragEnter, onDragOver, onDragLeave, onDrop },
  }
}
