import { useCallback, useEffect, useRef, useState } from 'react'
import { SIDEBAR_MAX_WIDTH, SIDEBAR_MIN_WIDTH } from '../types/models'
import { clampSidebar } from '../hooks/useSettings'

/**
 * 侧栏与主内容区之间的拖拽分隔条（v1.1.0 / BUG-020）。
 *
 * 4px 热区，悬浮显示 col-resize 光标与淡蓝细线；
 * 拖拽范围 150~420px，松手后回调持久化宽度。
 */
export function SidebarResizer({
  width,
  onResize,
  onResizeEnd,
}: {
  width: number
  /** 拖拽过程中实时回调（仅更新内存状态，不写盘） */
  onResize: (w: number) => void
  /** 松手时回调（用于持久化） */
  onResizeEnd: (w: number) => void
}) {
  const [dragging, setDragging] = useState(false)
  const [hover, setHover] = useState(false)
  const startX = useRef(0)
  const startW = useRef(width)
  const latest = useRef(width)

  const onPointerDown = useCallback(
    (e: React.PointerEvent) => {
      e.preventDefault()
      startX.current = e.clientX
      startW.current = width
      latest.current = width
      setDragging(true)
      ;(e.target as HTMLElement).setPointerCapture?.(e.pointerId)
    },
    [width],
  )

  useEffect(() => {
    if (!dragging) return

    const onMove = (e: PointerEvent) => {
      const next = clampSidebar(startW.current + (e.clientX - startX.current))
      latest.current = next
      onResize(next)
    }
    const onUp = () => {
      setDragging(false)
      onResizeEnd(latest.current)
    }

    window.addEventListener('pointermove', onMove)
    window.addEventListener('pointerup', onUp)
    // 拖拽时禁用文本选中，避免选中整页
    document.body.style.userSelect = 'none'
    document.body.style.cursor = 'col-resize'
    return () => {
      window.removeEventListener('pointermove', onMove)
      window.removeEventListener('pointerup', onUp)
      document.body.style.userSelect = ''
      document.body.style.cursor = ''
    }
  }, [dragging, onResize, onResizeEnd])

  const active = dragging || hover

  return (
    <div
      role="separator"
      aria-orientation="vertical"
      aria-label="调整导航窗格宽度"
      aria-valuemin={SIDEBAR_MIN_WIDTH}
      aria-valuemax={SIDEBAR_MAX_WIDTH}
      aria-valuenow={width}
      onPointerDown={onPointerDown}
      onMouseEnter={() => setHover(true)}
      onMouseLeave={() => setHover(false)}
      onDoubleClick={() => onResizeEnd(216)}
      title="拖动调整宽度（双击恢复默认）"
      className="relative z-10 w-[4px] shrink-0 cursor-col-resize bg-transparent"
    >
      {/* 悬浮/拖拽时浮现淡蓝细线 */}
      <div
        className={[
          'absolute inset-y-0 left-[1px] w-[2px] rounded-full transition-colors',
          active ? 'bg-aura-accent/60' : 'bg-transparent',
        ].join(' ')}
      />
    </div>
  )
}

export default SidebarResizer
