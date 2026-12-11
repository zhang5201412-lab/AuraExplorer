import { Pin } from 'lucide-react'
import type { PinnedTab } from '../types/models'
import { pinColorValue } from '../types/models'

interface Props {
  tabs: PinnedTab[]
  activeId: string | null
  invalidIds: Set<string>
  onOpen: (tab: PinnedTab, newTab: boolean) => void
  onContextMenu: (e: React.MouseEvent, tab: PinnedTab) => void
  /** 拖拽排序 */
  onDragStart: (e: React.DragEvent, tab: PinnedTab) => void
  onDragOver: (e: React.DragEvent, tab: PinnedTab) => void
  onDrop: (e: React.DragEvent, tab: PinnedTab) => void
  onDragEnd: () => void
  dragOverId: string | null
  draggingId: string | null
}

/**
 * 顶部常驻标签区。
 * 位于应用标识右侧、临时标签页左侧，用浅色细竖线分隔。
 * - 左键：当前标签页定位打开
 * - 中键 / Ctrl+左键：新标签页打开
 * - 右键：管理菜单
 * - 拖拽：调整顺序
 */
export function PinnedTabBar({
  tabs,
  activeId,
  invalidIds,
  onOpen,
  onContextMenu,
  onDragStart,
  onDragOver,
  onDrop,
  onDragEnd,
  dragOverId,
  draggingId,
}: Props) {
  if (tabs.length === 0) {
    return (
      <>
        <div className="flex items-center px-2">
          <span className="whitespace-nowrap text-[11px] text-aura-text-3/70">暂无固定标签</span>
        </div>
        <div className="my-2 w-px shrink-0 bg-aura-border" />
      </>
    )
  }

  return (
    <>
      <div className="app-no-drag flex max-w-[46%] min-w-0 items-center gap-1 overflow-x-auto px-1 scrollbar-none">
        {tabs.map((tab) => {
          const isActive = tab.id === activeId
          const invalid = invalidIds.has(tab.id)
          const color = pinColorValue(tab.color)
          const isDragOver = dragOverId === tab.id && draggingId !== tab.id

          return (
            <div
              key={tab.id}
              role="button"
              tabIndex={0}
              title={invalid ? `${tab.alias}\n${tab.path}\n（路径已失效）` : `${tab.alias}\n${tab.path}`}
              draggable
              onDragStart={(e) => onDragStart(e, tab)}
              onDragOver={(e) => onDragOver(e, tab)}
              onDrop={(e) => onDrop(e, tab)}
              onDragEnd={onDragEnd}
              onClick={(e) => {
                // Ctrl+左键 → 新标签页
                onOpen(tab, e.ctrlKey || e.metaKey)
              }}
              onDoubleClick={(e) => e.stopPropagation()}
              onAuxClick={(e) => {
                // 中键 → 新标签页
                if (e.button === 1) {
                  e.preventDefault()
                  onOpen(tab, true)
                }
              }}
              onContextMenu={(e) => {
                e.preventDefault()
                e.stopPropagation()
                onContextMenu(e, tab)
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault()
                  onOpen(tab, e.ctrlKey || e.metaKey)
                }
              }}
              className={[
                // app-no-drag：标签项本身可点击，绝不参与窗口拖拽（BUG-015）
                'app-no-drag group relative flex h-[26px] shrink-0 cursor-pointer items-center gap-1.5 rounded-fluent border px-2 text-[12px] fluent-transition',
                isActive
                  ? 'border-aura-accent/30 bg-aura-active font-medium text-aura-text'
                  : 'border-transparent text-aura-text-2 hover:border-aura-border hover:bg-white',
                invalid ? 'opacity-55' : '',
                isDragOver ? 'ring-2 ring-aura-accent/40' : '',
                draggingId === tab.id ? 'opacity-40' : '',
              ].join(' ')}
            >
              {/* 色点标识 */}
              <span
                className="h-[7px] w-[7px] shrink-0 rounded-full"
                style={{ backgroundColor: invalid ? '#b9b9b9' : color }}
              />
              <span className="max-w-[120px] truncate">{tab.alias}</span>
              {invalid && (
                <span className="shrink-0 text-[9px] text-red-500" title="路径已失效">
                  !
                </span>
              )}
              {/* 固定图钉角标（仅激活时显示，避免视觉噪音） */}
              {isActive && !invalid && (
                <Pin
                  size={9}
                  className="shrink-0 text-aura-accent/70"
                  strokeWidth={2.4}
                  aria-hidden="true"
                />
              )}
            </div>
          )
        })}
      </div>

      {/* 常驻标签区与临时标签页之间的分隔细竖线 */}
      <div className="my-2 w-px shrink-0 bg-aura-border" />
    </>
  )
}

export default PinnedTabBar