import { FolderHeart, Plus, X, Minus, Square, Copy } from 'lucide-react'
import { useState } from 'react'
import type { TabState } from '../hooks/useBrowser'
import type { PinnedTab } from '../types/models'
import { basename } from '../lib/format'
import PinnedTabBar from './PinnedTabBar'

interface Props {
  tabs: TabState[]
  activeId: string
  onActivate: (id: string) => void
  onClose: (id: string) => void
  onNew: () => void
  /** 常驻标签数据与交互 */
  pinnedTabs: PinnedTab[]
  activePinId: string | null
  invalidPinIds: Set<string>
  onPinOpen: (tab: PinnedTab, newTab: boolean) => void
  onPinContextMenu: (e: React.MouseEvent, tab: PinnedTab) => void
  onPinDragStart: (e: React.DragEvent, tab: PinnedTab) => void
  onPinDragOver: (e: React.DragEvent, tab: PinnedTab) => void
  onPinDrop: (e: React.DragEvent, tab: PinnedTab) => void
  onPinDragEnd: () => void
  pinDragOverId: string | null
  pinDraggingId: string | null
}

/**
 * 顶部标题栏 + 标签页条。
 * 整体为窗口拖拽区，交互元素标记 app-no-drag。
 * 右侧为自绘窗口控制按钮（frame:false 后系统按钮不再存在）。
 */
export function TitleBar({
  tabs,
  activeId,
  onActivate,
  onClose,
  onNew,
  pinnedTabs,
  activePinId,
  invalidPinIds,
  onPinOpen,
  onPinContextMenu,
  onPinDragStart,
  onPinDragOver,
  onPinDrop,
  onPinDragEnd,
  pinDragOverId,
  pinDraggingId,
}: Props) {
  const [maximized, setMaximized] = useState(false)

  const handleMaximize = async () => {
    const res = await window.aura.app.maximizeToggle()
    if (res.ok) setMaximized(res.data)
  }

  return (
    <div
      className="app-drag app-drag-titlebar relative flex h-10 shrink-0 items-stretch border-b border-aura-border bg-aura-bg"
      onDoubleClick={(e) => {
        // 双击标题栏空白处 → 最大化/还原（Windows 原生行为）。
        // 命中按钮/标签时不触发：这些元素自己 stopPropagation 或标记 no-drag
        const el = e.target as HTMLElement
        if (el.closest('.app-no-drag')) return
        void handleMaximize()
      }}
    >
      {/* 应用标识 */}
      <div className="app-drag flex items-center gap-2 pl-3 pr-2">
        <div className="flex h-[22px] w-[22px] items-center justify-center rounded-md bg-aura-accent text-white">
          <FolderHeart size={12} strokeWidth={2.4} />
        </div>
        <span className="app-drag whitespace-nowrap text-[12px] font-semibold tracking-tight text-aura-text">
          AuraExplorer
        </span>
      </div>

      {/* 常驻标签区（位于应用标识与临时标签页之间，用细竖线分隔） */}
      <PinnedTabBar
        tabs={pinnedTabs}
        activeId={activePinId}
        invalidIds={invalidPinIds}
        onOpen={onPinOpen}
        onContextMenu={onPinContextMenu}
        onDragStart={onPinDragStart}
        onDragOver={onPinDragOver}
        onDrop={onPinDrop}
        onDragEnd={onPinDragEnd}
        dragOverId={pinDragOverId}
        draggingId={pinDraggingId}
      />

      {/*
        标签页区：容器本身**保持可拖拽**（继承父级 app-drag），
        只有内部的标签项与 + 按钮标记 app-no-drag。
        这样 + 号右侧到窗口按钮之间的大片空白都能拖动（BUG-015）。
      */}
      <div className="app-drag flex min-w-0 flex-1 items-end gap-1 overflow-x-auto px-1 pb-[1px] scrollbar-none">
        {tabs.map((tab) => {
          const isActive = tab.id === activeId
          const label = tab.path ? basename(tab.path) : '此电脑'
          return (
            <div
              key={tab.id}
              role="tab"
              aria-selected={isActive}
              title={tab.path || '此电脑'}
              onClick={() => onActivate(tab.id)}
              onAuxClick={(e) => {
                // 鼠标中键关闭
                if (e.button === 1) {
                  e.preventDefault()
                  onClose(tab.id)
                }
              }}
              onDoubleClick={(e) => e.stopPropagation()}
              className={[
                'app-no-drag group relative flex h-[30px] max-w-[190px] shrink-0 cursor-pointer items-center gap-1.5 rounded-t-fluent px-2.5 text-[12px] fluent-transition',
                isActive
                  ? 'bg-aura-surface text-aura-text shadow-[inset_0_1px_0_rgba(255,255,255,0.9)]'
                  : 'text-aura-text-2 hover:bg-aura-hover',
              ].join(' ')}
            >
              {isActive && (
                <span className="absolute inset-x-0 bottom-0 h-[2px] rounded-full bg-aura-accent" />
              )}
              <FolderHeart
                size={12}
                className={isActive ? 'shrink-0 text-aura-accent' : 'shrink-0 text-aura-text-3'}
              />
              <span className="truncate">{label}</span>
              {tabs.length > 1 && (
                <button
                  type="button"
                  aria-label="关闭标签页"
                  onClick={(e) => {
                    e.stopPropagation()
                    onClose(tab.id)
                  }}
                  className={[
                    'ml-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded fluent-transition',
                    isActive
                      ? 'opacity-60 hover:bg-black/10 hover:opacity-100'
                      : 'opacity-0 group-hover:opacity-60 hover:!opacity-100',
                  ].join(' ')}
                >
                  <X size={10} strokeWidth={2.5} />
                </button>
              )}
            </div>
          )
        })}

        <button
          type="button"
          onClick={onNew}
          onDoubleClick={(e) => e.stopPropagation()}
          title="新建标签页 (Ctrl+T)"
          className="app-no-drag mb-[3px] flex h-[26px] w-[26px] shrink-0 items-center justify-center rounded-fluent text-aura-text-2 fluent-transition hover:bg-aura-hover hover:text-aura-text"
        >
          <Plus size={14} />
        </button>
      </div>

      {/* 自绘窗口控制按钮：容器不设 no-drag，仅按钮本身 no-drag，
          容器内若有空隙仍可拖动窗口 */}
      <div className="flex items-stretch">
        <WindowButton label="最小化" onClick={() => void window.aura.app.minimize()}>
          <Minus size={14} strokeWidth={1.8} />
        </WindowButton>
        <WindowButton label={maximized ? '向下还原' : '最大化'} onClick={() => void handleMaximize()}>
          {maximized ? (
            <Copy size={12} strokeWidth={1.8} className="-scale-x-100" />
          ) : (
            <Square size={11} strokeWidth={1.8} />
          )}
        </WindowButton>
        <WindowButton label="关闭" danger onClick={() => void window.aura.app.close()}>
          <X size={14} strokeWidth={1.8} />
        </WindowButton>
      </div>
    </div>
  )
}

function WindowButton({
  label,
  onClick,
  danger = false,
  children,
}: {
  label: string
  onClick: () => void
  danger?: boolean
  children: React.ReactNode
}) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      onClick={onClick}
      onDoubleClick={(e) => e.stopPropagation()}
      className={[
        'app-no-drag flex w-[46px] items-center justify-center text-aura-text fluent-transition',
        danger ? 'hover:bg-[#c42b1c] hover:text-white' : 'hover:bg-black/[0.06]',
      ].join(' ')}
    >
      {children}
    </button>
  )
}

export default TitleBar