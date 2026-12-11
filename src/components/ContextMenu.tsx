import { useEffect, useRef, useState } from 'react'
import { ChevronRight } from 'lucide-react'

/** 顶部横向快捷图标（Win11 风格） */
export interface QuickAction {
  id: string
  /** 悬停提示 */
  label: string
  icon: React.ReactNode
  disabled?: boolean
  danger?: boolean
}

export interface MenuItem {
  id: string
  label: string
  shortcut?: string
  icon?: React.ReactNode
  disabled?: boolean
  danger?: boolean
  /** 分隔线，label 忽略 */
  separator?: boolean
  /** 子菜单（点击展开，不关闭整个菜单） */
  children?: MenuItem[]
}

export interface ContextMenuState {
  x: number
  y: number
  items: MenuItem[]
  /** 顶部横向快捷栏（可选） */
  quickActions?: QuickAction[]
}

interface Props {
  state: ContextMenuState | null
  onClose: () => void
  onSelect: (id: string) => void
}

/**
 * Win11 风格圆角右键菜单（v1.3.2）。
 *
 * - 顶部横向快捷图标栏：剪切/复制/粘贴/重命名/删除，节省纵向高度
 * - 支持一级子菜单（查看 ▸ / 排序方式 ▸ / 新建 ▸）
 * - 固定定位 + 双向避让：靠右/靠下弹出时自动翻转到内侧，绝不裁到窗口外
 */
export function ContextMenu({ state, onClose, onSelect }: Props) {
  const ref = useRef<HTMLDivElement>(null)
  const [openSub, setOpenSub] = useState<string | null>(null)

  useEffect(() => {
    setOpenSub(null)
  }, [state])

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

  /**
   * 位置修正：靠右/靠下时向内翻转，绝不裁到窗口外。
   *
   * 两个坑（v1.3.2 实测）：
   *   1. 必须用 `offsetWidth/offsetHeight`（布局盒），
   *      `getBoundingClientRect()` 会受 `animate-menu-in` 的 scale 动画影响 ——
   *      首次测量只有 0.96 倍宽，clamp 完动画结束又涨回去，仍然溢出。
   *   2. 动画期间布局不会变，ResizeObserver 不会触发，必须监听 `animationend` 再修一次。
   */
  useEffect(() => {
    if (!state || !ref.current) return
    const el = ref.current

    const clamp = () => {
      const w = el.offsetWidth
      const h = el.offsetHeight
      const maxX = window.innerWidth - 8
      const maxY = window.innerHeight - 8
      // 默认向下向右展开；越界则整体翻到点击点的另一侧
      const left = state.x + w > maxX ? Math.max(8, state.x - w) : state.x
      const top = state.y + h > maxY ? Math.max(8, state.y - h) : state.y
      el.style.left = `${Math.min(Math.max(8, left), Math.max(8, maxX - w))}px`
      el.style.top = `${Math.min(Math.max(8, top), Math.max(8, maxY - h))}px`
    }

    clamp()
    const raf = requestAnimationFrame(clamp)
    const onEnd = () => clamp()
    el.addEventListener('animationend', onEnd)
    const ro = new ResizeObserver(clamp)
    ro.observe(el)
    return () => {
      cancelAnimationFrame(raf)
      el.removeEventListener('animationend', onEnd)
      ro.disconnect()
    }
  }, [state, openSub])

  if (!state) return null

  const itemCls = (disabled?: boolean, danger?: boolean) =>
    [
      'flex w-full items-center gap-2.5 rounded-fluent px-2.5 py-[7px] text-left text-[12.5px] fluent-transition',
      disabled
        ? 'cursor-default text-aura-text-3/60'
        : danger
          ? 'cursor-pointer text-red-600 hover:bg-red-50'
          : 'cursor-pointer text-aura-text hover:bg-aura-hover',
    ].join(' ')

  return (
    <div
      ref={ref}
      role="menu"
      className="fixed z-50 min-w-[228px] rounded-fluent-lg border border-aura-border bg-white/95 p-1 shadow-fluent-pop backdrop-blur-xl animate-menu-in"
      style={{
        left: state.x,
        top: state.y,
        // CSS 兜底：即使 JS 修正被跳过也绝不超过视口
        maxWidth: 'calc(100vw - 16px)',
        maxHeight: 'calc(100vh - 16px)',
        overflowY: 'auto',
        overflowX: 'hidden',
      }}
      onContextMenu={(e) => e.preventDefault()}
    >
      {/* 顶部横向快捷图标栏（Win11 标志性布局） */}
      {state.quickActions && state.quickActions.length > 0 && (
        <>
          <div className="flex items-center gap-0.5 px-1 pb-1 pt-0.5">
            {state.quickActions.map((qa) => (
              <button
                key={qa.id}
                type="button"
                title={qa.label}
                aria-label={qa.label}
                disabled={qa.disabled}
                onClick={() => {
                  onSelect(qa.id)
                  onClose()
                }}
                className={[
                  'flex h-8 w-8 items-center justify-center rounded-fluent fluent-transition',
                  qa.disabled
                    ? 'cursor-default text-aura-text-3/50'
                    : qa.danger
                      ? 'cursor-pointer text-red-600 hover:bg-red-50'
                      : 'cursor-pointer text-aura-text-2 hover:bg-aura-hover hover:text-aura-text',
                ].join(' ')}
              >
                {qa.icon}
              </button>
            ))}
          </div>
          <div className="mx-1 mb-1 h-px bg-aura-border" />
        </>
      )}

      {state.items.map((item) => {
        if (item.separator) return <div key={item.id} className="my-1 h-px bg-aura-border" />

        const hasChildren = !!item.children?.length
        return (
          <div key={item.id} className="relative">
            <button
              type="button"
              role="menuitem"
              disabled={item.disabled}
              onClick={() => {
                if (hasChildren) {
                  setOpenSub((prev) => (prev === item.id ? null : item.id))
                  return
                }
                onSelect(item.id)
                onClose()
              }}
              className={itemCls(item.disabled, item.danger)}
            >
              <span className="flex h-4 w-4 shrink-0 items-center justify-center">{item.icon}</span>
              <span className="flex-1 truncate">{item.label}</span>
              {hasChildren ? (
                <ChevronRight size={12} className="shrink-0 text-aura-text-3" />
              ) : (
                item.shortcut && (
                  <span className="shrink-0 text-[11px] text-aura-text-3">{item.shortcut}</span>
                )
              )}
            </button>

            {/* 子菜单：贴右侧展开，超出窗口则翻到左侧 */}
            {hasChildren && openSub === item.id && (
              <div
                role="menu"
                className="absolute left-full top-0 z-[60] ml-1 w-[176px] rounded-fluent-lg border border-aura-border bg-white/95 p-1 shadow-fluent-pop backdrop-blur-xl animate-menu-in"
                style={{
                  // 简化处理：由父级溢出修正负责整体不越界
                  left: ref.current && ref.current.getBoundingClientRect().right + 176 > window.innerWidth - 8
                    ? undefined
                    : '100%',
                  right:
                    ref.current && ref.current.getBoundingClientRect().right + 176 > window.innerWidth - 8
                      ? '100%'
                      : undefined,
                  marginLeft: 4,
                  marginRight: 4,
                }}
              >
                {item.children?.map((child) => (
                  <button
                    key={child.id}
                    type="button"
                    role="menuitemradio"
                    onClick={() => {
                      onSelect(child.id)
                      onClose()
                    }}
                    className={itemCls(child.disabled, child.danger)}
                  >
                    <span className="flex h-4 w-4 shrink-0 items-center justify-center">
                      {child.icon}
                    </span>
                    <span className="flex-1 truncate">{child.label}</span>
                    {child.shortcut && (
                      <span className="shrink-0 text-[11px] text-aura-text-3">{child.shortcut}</span>
                    )}
                  </button>
                ))}
              </div>
            )}
          </div>
        )
      })}
    </div>
  )
}

export default ContextMenu
