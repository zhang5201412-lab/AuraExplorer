import { useEffect, useRef } from 'react'

export interface MenuItem {
  id: string
  label: string
  shortcut?: string
  icon?: React.ReactNode
  disabled?: boolean
  danger?: boolean
  /** 分隔线，label 忽略 */
  separator?: boolean
}

export interface ContextMenuState {
  x: number
  y: number
  items: MenuItem[]
}

interface Props {
  state: ContextMenuState | null
  onClose: () => void
  onSelect: (id: string) => void
}

/** Win11 风格圆角右键菜单（固定定位，自动避让屏幕边缘） */
export function ContextMenu({ state, onClose, onSelect }: Props) {
  const ref = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!state) return

    const onDown = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) onClose()
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
    }
    // 捕获阶段监听，避免被其他 stopPropagation 阻断
    document.addEventListener('mousedown', onDown, true)
    document.addEventListener('keydown', onKey)
    window.addEventListener('resize', onClose)
    window.addEventListener('blur', onClose)

    return () => {
      document.removeEventListener('mousedown', onDown, true)
      document.removeEventListener('keydown', onKey)
      window.removeEventListener('resize', onClose)
      window.removeEventListener('blur', onClose)
    }
  }, [state, onClose])

  // 位置修正：菜单宽约 220、项高约 32
  useEffect(() => {
    if (!state || !ref.current) return
    const el = ref.current
    const rect = el.getBoundingClientRect()
    const overflowX = state.x + rect.width > window.innerWidth - 8
    const overflowY = state.y + rect.height > window.innerHeight - 8
    if (overflowX) el.style.left = `${Math.max(8, state.x - rect.width)}px`
    if (overflowY) el.style.top = `${Math.max(8, state.y - rect.height)}px`
  }, [state])

  if (!state) return null

  return (
    <div
      ref={ref}
      role="menu"
      className="fixed z-50 min-w-[212px] rounded-fluent-lg border border-aura-border bg-white/95 p-1 shadow-fluent-pop backdrop-blur-xl animate-menu-in"
      style={{ left: state.x, top: state.y }}
      onContextMenu={(e) => e.preventDefault()}
    >
      {state.items.map((item) =>
        item.separator ? (
          <div key={item.id} className="my-1 h-px bg-aura-border" />
        ) : (
          <button
            key={item.id}
            type="button"
            role="menuitem"
            disabled={item.disabled}
            onClick={() => {
              onSelect(item.id)
              onClose()
            }}
            className={[
              'flex w-full items-center gap-2.5 rounded-fluent px-2.5 py-[7px] text-left text-[12.5px] fluent-transition',
              item.disabled
                ? 'cursor-default text-aura-text-3/60'
                : item.danger
                  ? 'cursor-pointer text-red-600 hover:bg-red-50'
                  : 'cursor-pointer text-aura-text hover:bg-aura-hover',
            ].join(' ')}
          >
            <span className="flex h-4 w-4 shrink-0 items-center justify-center">
              {item.icon}
            </span>
            <span className="flex-1 truncate">{item.label}</span>
            {item.shortcut && (
              <span className="shrink-0 text-[11px] text-aura-text-3">{item.shortcut}</span>
            )}
          </button>
        ),
      )}
    </div>
  )
}

export default ContextMenu