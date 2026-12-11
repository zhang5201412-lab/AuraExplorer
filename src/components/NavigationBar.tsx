import { useEffect, useRef, useState } from 'react'
import { ChevronLeft, ChevronRight, ChevronUp, RefreshCw, Search, X, ChevronDown, Pin } from 'lucide-react'
import { splitPath } from '../lib/format'
import { useDirDropZone } from '../hooks/useDirDropZone'

interface Props {
  path: string
  search: string
  canGoBack: boolean
  canGoForward: boolean
  canGoUp: boolean
  onBack: () => void
  onForward: () => void
  onUp: () => void
  onRefresh: () => void
  onNavigate: (path: string) => void
  onSearch: (v: string) => void
  /** 当前目录是否已固定为常驻标签 */
  isPinned: boolean
  /** 当前目录是否可固定（「此电脑」虚拟视图不可固定） */
  canPin: boolean
  onPinClick: () => void
  /** 拖拽投放：移动 / Ctrl 复制到该上级目录（v1.3.0） */
  onDropInto: (paths: string[], dir: string, copy: boolean) => void
  onDropFiles: (files: File[], dir: string | null) => void
}

/** 导航栏：前进/后退/上级/刷新 + 可编辑面包屑 + 实时搜索 */
export function NavigationBar({
  path,
  search,
  canGoBack,
  canGoForward,
  canGoUp,
  onBack,
  onForward,
  onUp,
  onRefresh,
  onNavigate,
  onSearch,
  isPinned,
  canPin,
  onPinClick,
  onDropInto,
  onDropFiles,
}: Props) {
  const dropZone = useDirDropZone({ onDropInto, onDropFiles })
  const [editing, setEditing] = useState(false)
  const [draft, setDraft] = useState(path)
  const inputRef = useRef<HTMLInputElement>(null)
  const crumbBarRef = useRef<HTMLDivElement>(null)

  // 路径变化时同步草稿，并退出编辑态
  useEffect(() => {
    setDraft(path)
    setEditing(false)
  }, [path])

  // 深层路径时自动滚动到最右，保证当前层可见
  useEffect(() => {
    const el = crumbBarRef.current
    if (el) el.scrollLeft = el.scrollWidth
  }, [path])

  useEffect(() => {
    if (editing) inputRef.current?.focus()
  }, [editing])

  const crumbs = splitPath(path)

  const commitPath = () => {
    const next = draft.trim()
    if (!next) {
      setEditing(false)
      return
    }
    onNavigate(next)
    setEditing(false)
  }

  return (
    <div className="flex h-11 shrink-0 items-center gap-1 border-b border-aura-border bg-aura-surface px-2">
      <NavButton label="后退 (Alt+←)" disabled={!canGoBack} onClick={onBack}>
        <ChevronLeft size={16} />
      </NavButton>
      <NavButton label="前进 (Alt+→)" disabled={!canGoForward} onClick={onForward}>
        <ChevronRight size={16} />
      </NavButton>
      <NavButton label="返回上级 (Backspace)" disabled={!canGoUp} onClick={onUp}>
        <ChevronUp size={16} />
      </NavButton>
      <NavButton label="刷新 (F5)" onClick={onRefresh}>
        <RefreshCw size={14} />
      </NavButton>

      {/* 地址栏 */}
      <div className="mx-1 flex h-8 min-w-0 flex-1 items-center rounded-fluent border border-aura-border bg-white">
        {editing ? (
          <input
            ref={inputRef}
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => {
              e.stopPropagation()
              if (e.key === 'Enter') {
                e.preventDefault()
                commitPath()
              } else if (e.key === 'Escape') {
                e.preventDefault()
                setDraft(path)
                setEditing(false)
              }
            }}
            onBlur={commitPath}
            className="h-full min-w-0 flex-1 rounded-fluent bg-transparent px-2.5 text-[12.5px] text-aura-text outline-none"
            placeholder="输入路径后回车跳转"
            spellCheck={false}
          />
        ) : (
          <div
            className="flex h-full min-w-0 flex-1 cursor-text items-center gap-0.5 overflow-x-auto scrollbar-none px-1.5"
            onClick={() => setEditing(true)}
            title="点击空白处切换为输入框"
            ref={crumbBarRef}
            {...dropZone.handlers}
          >
            {crumbs.map((crumb, i) => {
              const isLast = i === crumbs.length - 1
              return (
                <div key={`${crumb.path}-${i}`} className="flex shrink-0 items-center">
                  {i > 0 && (
                    <ChevronDown size={11} className="shrink-0 -rotate-90 text-aura-text-3/70" />
                  )}
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation()
                      onNavigate(crumb.path)
                    }}
                    {...(crumb.path ? { 'data-drop-dir': crumb.path } : {})}
                    // shrink-0 必需：否则深层路径会被挤成 0 宽而"消失"
                    className={[
                      'max-w-[180px] shrink-0 truncate rounded px-1.5 py-0.5 text-[12.5px] fluent-transition',
                      dropZone.overDir && dropZone.overDir === crumb.path
                        ? 'ring-2 ring-inset ring-aura-accent bg-aura-active'
                        : '',
                      isLast
                        ? 'font-medium text-aura-text hover:bg-aura-hover'
                        : 'text-aura-text-2 hover:bg-aura-hover hover:text-aura-text',
                    ].join(' ')}
                  >
                    {crumb.label}
                  </button>
                </div>
              )
            })}
            {/* 空白区点击进入编辑 */}
            <div className="h-full min-w-[24px] flex-1 shrink-0" />
          </div>
        )}
      </div>

      {/* 钉为常驻标签按钮：已固定时高亮 */}
      <button
        type="button"
        onClick={onPinClick}
        disabled={!canPin}
        aria-label={isPinned ? '已固定为常驻标签' : '钉为常驻标签'}
        aria-pressed={isPinned}
        title={
          !canPin
            ? '请先打开一个文件夹'
            : isPinned
              ? '该文件夹已固定 · 点击编辑标签'
              : '钉为常驻标签'
        }
        className={[
          'flex h-8 shrink-0 items-center gap-1 rounded-fluent border px-2 text-[12px] fluent-transition',
          !canPin
            ? 'cursor-default border-aura-border bg-white text-aura-text-3/40'
            : isPinned
              ? 'border-aura-accent/40 bg-aura-active font-medium text-aura-accent'
              : 'border-aura-border bg-white text-aura-text-2 hover:border-aura-accent/40 hover:bg-aura-active hover:text-aura-accent',
        ].join(' ')}
      >
        {isPinned ? (
          <Pin size={13} strokeWidth={2.2} className="fill-aura-accent" />
        ) : (
          <Pin size={13} strokeWidth={2.2} />
        )}
        <span>{isPinned ? '已固定' : '固定'}</span>
      </button>

      {/* 搜索框 */}
      <div className="flex h-8 w-[190px] shrink-0 items-center gap-1.5 rounded-fluent border border-aura-border bg-white px-2 fluent-transition focus-within:border-aura-accent focus-within:ring-2 focus-within:ring-aura-accent/20">
        <Search size={13} className="shrink-0 text-aura-text-3" />
        <input
          value={search}
          onChange={(e) => onSearch(e.target.value)}
          onKeyDown={(e) => e.stopPropagation()}
          placeholder="搜索当前文件夹"
          className="min-w-0 flex-1 bg-transparent text-[12.5px] text-aura-text outline-none placeholder:text-aura-text-3"
          spellCheck={false}
        />
        {search && (
          <button
            type="button"
            aria-label="清除搜索"
            onClick={() => onSearch('')}
            className="shrink-0 rounded p-0.5 text-aura-text-3 hover:bg-aura-hover hover:text-aura-text"
          >
            <X size={11} />
          </button>
        )}
      </div>
    </div>
  )
}

function NavButton({
  label,
  disabled = false,
  onClick,
  children,
}: {
  label: string
  disabled?: boolean
  onClick: () => void
  children: React.ReactNode
}) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      disabled={disabled}
      onClick={onClick}
      className={[
        'flex h-8 w-8 shrink-0 items-center justify-center rounded-fluent fluent-transition',
        disabled
          ? 'cursor-default text-aura-text-3/40'
          : 'text-aura-text-2 hover:bg-aura-hover hover:text-aura-text active:bg-aura-active',
      ].join(' ')}
    >
      {children}
    </button>
  )
}

export default NavigationBar