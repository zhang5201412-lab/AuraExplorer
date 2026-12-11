import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { Ban, MoveRight, Pin, PinIcon, Plus, Search, X } from 'lucide-react'
import type { PinnedTab } from '../types/models'
import { pinColorValue } from '../types/models'
import { dragSession, hasInternalPayload, readPathsFromDataTransfer } from '../lib/drag-session'

interface Props {
  tabs: PinnedTab[]
  activeId: string | null
  invalidIds: Set<string>
  /** 收起整条快捷标签栏 */
  onCollapse: () => void
  onOpen: (tab: PinnedTab, newTab: boolean) => void
  onContextMenu: (e: React.MouseEvent, tab: PinnedTab) => void
  onDragStart: (e: React.DragEvent, tab: PinnedTab) => void
  onDragOver: (e: React.DragEvent, tab: PinnedTab) => void
  onDrop: (e: React.DragEvent, tab: PinnedTab) => void
  onDragEnd: () => void
  dragOverId: string | null
  draggingId: string | null
  /** 新增标签（空数据时展示引导按钮） */
  onAddTag: () => void
  /** 拖拽文件/文件夹到标签上：移入该标签目录（v1.3.0） */
  onFilesInto: (paths: string[], dir: string, copy: boolean) => void
  /** 拖拽文件夹到标签栏空白处：直接固定为新标签 */
  onPinFolders: (paths: string[]) => void
  /** 拖拽非文件夹到标签栏：给出禁止提示 */
  onRejectPin: () => void
}

/** 拖拽到标签栏时的意图 */
type DropIntent = { mode: 'move'; dir: string } | { mode: 'pin' } | { mode: 'forbidden' } | null

/** 溢出按钮宽度估算（含间距） */
const OVERFLOW_W = 44

/**
 * 独立「快捷标签栏」（v1.1.0 / BUG-019）。
 *
 * 放在地址栏下方，类似浏览器书签栏，专门展示自定义常驻文件夹标签。
 * 上百个标签时：
 *   - 单行紧凑排列，超出可视宽度自动收纳进最右侧 `»` 溢出面板；
 *   - 溢出面板顶部带实时搜索框，输入关键字秒筛并点击定位。
 *
 * 宽度测量策略：所有标签都渲染出来（供测量），
 * 超出容量的用 CSS `hidden` 隐藏，保证测量准确且不抖动。
 */
export function QuickTagsBar({
  tabs,
  activeId,
  invalidIds,
  onCollapse,
  onOpen,
  onContextMenu,
  onDragStart,
  onDragOver,
  onDrop,
  onDragEnd,
  dragOverId,
  draggingId,
  onAddTag,
  onFilesInto,
  onPinFolders,
  onRejectPin,
}: Props) {
  const rowRef = useRef<HTMLDivElement>(null)
  const itemRefs = useRef<Map<string, HTMLElement>>(new Map())
  const [visibleCount, setVisibleCount] = useState(tabs.length)
  const [overflowOpen, setOverflowOpen] = useState(false)
  const [query, setQuery] = useState('')
  const overflowRef = useRef<HTMLDivElement>(null)

  const sorted = useMemo(() => [...tabs].sort((a, b) => a.order - b.order), [tabs])

  /** 文件拖拽到标签栏时的意图（移动 / 固定新标签 / 禁止） */
  const [intent, setIntent] = useState<DropIntent>(null)

  /** 标签栏接收内部文件拖拽：悬停已有标签=移入，空白处=固定新标签 */
  const onBarDragOver = useCallback((e: React.DragEvent) => {
    if (!hasInternalPayload(e.dataTransfer)) return
    const payload = dragSession.get()
    if (!payload) return
    e.preventDefault()
    e.stopPropagation()

    const tagEl = (e.target as HTMLElement).closest?.('[data-tag-dir]') as HTMLElement | null
    const dir = tagEl?.getAttribute('data-tag-dir') ?? ''

    if (dir) {
      e.dataTransfer.dropEffect = e.ctrlKey || e.metaKey ? 'copy' : 'move'
      setIntent({ mode: 'move', dir })
      return
    }
    if (payload.allDirectories) {
      // 关键：dropEffect 必须是 effectAllowed 的子集。
      // 之前用 'link' + effectAllowed='copyMove' → 浏览器判定非法，drop 事件根本不派发（BUG-028）
      e.dataTransfer.dropEffect = 'copy'
      setIntent({ mode: 'pin' })
      return
    }
    // 只有普通文件落在空白处：不允许固定
    e.dataTransfer.dropEffect = 'none'
    setIntent({ mode: 'forbidden' })
  }, [])

  const onBarDragLeave = useCallback((e: React.DragEvent) => {
    if (e.currentTarget.contains(e.relatedTarget as Node)) return
    setIntent(null)
  }, [])

  const onBarDrop = useCallback(
    (e: React.DragEvent) => {
      const payload = dragSession.get()
      // 会话被意外清空时，用 dataTransfer 里的副本兜底（drop 阶段 getData 可用）
      const fallbackPaths = payload ? [] : readPathsFromDataTransfer(e.dataTransfer)
      if (!payload && fallbackPaths.length === 0) return

      e.preventDefault()
      e.stopPropagation()

      const paths = payload?.paths ?? fallbackPaths
      const tagEl = (e.target as HTMLElement).closest?.('[data-tag-dir]') as HTMLElement | null
      const dir = tagEl?.getAttribute('data-tag-dir') ?? ''
      const allDirs = payload ? payload.allDirectories : true

      setIntent(null)
      dragSession.end()

      if (dir) {
        onFilesInto(paths, dir, e.ctrlKey || e.metaKey)
        return
      }
      if (!allDirs) {
        onRejectPin()
        return
      }
      onPinFolders(paths)
    },
    [onFilesInto, onPinFolders, onRejectPin],
  )

  /** 计算能放下多少个标签 */
  const measure = useCallback(() => {
    const row = rowRef.current
    if (!row) return
    const avail = row.clientWidth - OVERFLOW_W
    if (avail <= 0) {
      setVisibleCount(0)
      return
    }
    let used = 0
    let count = 0
    for (const tab of sorted) {
      const el = itemRefs.current.get(tab.id)
      if (!el) continue
      const w = el.offsetWidth + 4 // 含 gap
      if (used + w > avail) break
      used += w
      count += 1
    }
    setVisibleCount(count)
  }, [sorted])

  useLayoutEffect(() => {
    measure()
  }, [measure, tabs])

  useEffect(() => {
    const row = rowRef.current
    if (!row) return
    const ro = new ResizeObserver(() => measure())
    ro.observe(row)
    return () => ro.disconnect()
  }, [measure])

  // 点外部 / Esc 关闭溢出面板
  useEffect(() => {
    if (!overflowOpen) return
    const onDoc = (e: MouseEvent) => {
      if (!overflowRef.current?.contains(e.target as Node)) setOverflowOpen(false)
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOverflowOpen(false)
    }
    document.addEventListener('mousedown', onDoc)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('mousedown', onDoc)
      document.removeEventListener('keydown', onKey)
    }
  }, [overflowOpen])

  useEffect(() => {
    if (!overflowOpen) setQuery('')
  }, [overflowOpen])

  const hiddenTabs = sorted.slice(visibleCount)
  /**
   * 搜索范围覆盖**全部标签**（不只是溢出的那些），
   * 这样用户输入关键字就能定位到任意标签，符合「全部快捷标签」的语义。
   */
  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase()
    if (!q) return hiddenTabs
    return sorted.filter(
      (t) => t.alias.toLowerCase().includes(q) || t.path.toLowerCase().includes(q),
    )
  }, [hiddenTabs, sorted, query])

  // 空数据时的引导内容（仍放在同一容器里，保证空态也能接收拖拽固定）
  const emptyContent = (
    <>
      <Pin size={13} className="text-aura-text-3" />
      <span className="text-[11.5px] text-aura-text-3">还没有快捷标签</span>
      <button
        type="button"
        onClick={onAddTag}
        className="flex h-6 items-center gap-1 rounded-[5px] px-1.5 text-[11.5px] text-aura-accent fluent-transition hover:bg-aura-active"
      >
        <Plus size={11} /> 把当前文件夹固定到这里
      </button>
      <div className="flex-1" />
    </>
  )

  return (
    <div
      data-quick-tags="true"
      className={[
        'relative flex h-9 shrink-0 items-center border-b border-aura-divider bg-aura-surface',
        tabs.length === 0 ? 'gap-2 px-3' : 'gap-1 px-2',
        // 拖拽文件夹过来时整条标签栏显示虚线蓝框
        intent === null
          ? ''
          : intent.mode === 'forbidden'
            ? 'ring-2 ring-inset ring-red-400'
            : 'ring-2 ring-inset ring-aura-accent bg-aura-active/40',
      ].join(' ')}
      onDragEnter={onBarDragOver}
      onDragOver={onBarDragOver}
      onDragLeave={onBarDragLeave}
      onDrop={onBarDrop}
    >
      {/* 拖拽气泡：明确告诉用户松手会发生什么 */}
      {intent && (
        <div className="pointer-events-none absolute -top-7 left-2 z-[70] flex items-center gap-1 rounded-md bg-aura-text px-2 py-1 text-[11px] text-white shadow-fluent-pop">
          {intent.mode === 'pin' && (
            <>
              <PinIcon size={11} /> 松手固定为快捷标签
            </>
          )}
          {intent.mode === 'move' && (
            <>
              <MoveRight size={11} /> 移入「{basenameOf(intent.dir)}」
            </>
          )}
          {intent.mode === 'forbidden' && (
            <>
              <Ban size={11} /> 只有文件夹才能固定为快捷标签
            </>
          )}
        </div>
      )}

      {tabs.length === 0 && emptyContent}

      <div
        ref={rowRef}
        className={[
          'flex min-w-0 flex-1 items-center gap-1 overflow-hidden',
          tabs.length === 0 ? 'hidden' : '',
        ].join(' ')}
      >
        {sorted.map((tab, idx) => {
          const active = activeId === tab.id
          const invalid = invalidIds.has(tab.id)
          const isOverflowed = idx >= visibleCount
          return (
            <div
              key={tab.id}
              ref={(el) => {
                if (el) itemRefs.current.set(tab.id, el)
                else itemRefs.current.delete(tab.id)
              }}
              role="button"
              tabIndex={isOverflowed ? -1 : 0}
              draggable={!isOverflowed}
              aria-hidden={isOverflowed}
              data-tag-dir={tab.path}
              title={invalid ? `${tab.alias}（路径已失效）\n${tab.path}` : `${tab.alias}\n${tab.path}`}
              onClick={() => {
                if (isOverflowed) return
                onOpen(tab, false)
              }}
              onAuxClick={(e) => {
                if (isOverflowed) return
                if (e.button === 1) {
                  e.preventDefault()
                  onOpen(tab, true)
                }
              }}
              onContextMenu={(e) => onContextMenu(e, tab)}
              onDragStart={(e) => !isOverflowed && onDragStart(e, tab)}
              onDragOver={(e) => !isOverflowed && onDragOver(e, tab)}
              onDrop={(e) => !isOverflowed && onDrop(e, tab)}
              onDragEnd={onDragEnd}
              className={[
                'group relative flex h-7 max-w-[168px] shrink-0 cursor-pointer items-center gap-1.5 rounded-[6px] px-2 text-[12px] fluent-transition',
                isOverflowed ? 'pointer-events-none absolute opacity-0' : '',
                active
                  ? 'bg-aura-select font-medium text-aura-text ring-1 ring-inset ring-aura-select-border'
                  : 'text-aura-text-2 hover:bg-aura-hover-soft',
                invalid ? 'opacity-55' : '',
                dragOverId === tab.id ? 'ring-2 ring-aura-accent/50' : '',
                intent?.mode === 'move' && intent.dir === tab.path
                  ? 'ring-2 ring-aura-accent bg-aura-active/70'
                  : '',
                draggingId === tab.id ? 'opacity-40' : '',
              ].join(' ')}
            >
              <span
                className="h-2 w-2 shrink-0 rounded-full"
                style={{ backgroundColor: pinColorValue(tab.color) }}
              />
              <span className="truncate">{tab.alias}</span>
            </div>
          )
        })}
      </div>

      {/* 溢出入口 */}
      {hiddenTabs.length > 0 && (
        <div ref={overflowRef} className="relative shrink-0">
          <button
            type="button"
            onClick={() => setOverflowOpen((v) => !v)}
            title={`还有 ${hiddenTabs.length} 个标签`}
            aria-haspopup="menu"
            aria-expanded={overflowOpen}
            className={[
              'flex h-7 items-center gap-1 rounded-[6px] px-1.5 fluent-transition',
              overflowOpen
                ? 'bg-aura-active text-aura-accent'
                : 'text-aura-text-2 hover:bg-aura-hover',
            ].join(' ')}
          >
            {/* Win11 / 浏览器风格的 » 溢出指示 */}
            <span className="text-[15px] leading-none tracking-[-2px]">»</span>
            <span className="text-[10.5px] tabular-nums">{hiddenTabs.length}</span>
          </button>

          {overflowOpen && (
            <div
              role="menu"
              aria-label="全部快捷标签"
              className="absolute right-0 top-[32px] z-[60] flex w-[300px] flex-col overflow-hidden rounded-fluent-lg border border-aura-border bg-white shadow-fluent-pop animate-menu-in"
            >
              {/* 实时搜索 */}
              <div className="flex h-9 shrink-0 items-center gap-1.5 border-b border-aura-divider px-2">
                <Search size={13} className="shrink-0 text-aura-text-3" />
                <input
                  autoFocus
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="搜索标签…"
                  className="h-7 w-full bg-transparent text-[12px] text-aura-text outline-none placeholder:text-aura-text-3"
                />
                {query && (
                  <button
                    type="button"
                    onClick={() => setQuery('')}
                    className="shrink-0 rounded p-0.5 text-aura-text-3 hover:text-aura-text"
                  >
                    <X size={12} />
                  </button>
                )}
              </div>

              <div className="max-h-[320px] overflow-y-auto p-1">
                {filtered.length === 0 && (
                  <p className="px-2 py-3 text-center text-[11.5px] text-aura-text-3">没有匹配的标签</p>
                )}
                {filtered.map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      onOpen(tab, false)
                      setOverflowOpen(false)
                    }}
                    onContextMenu={(e) => {
                      setOverflowOpen(false)
                      onContextMenu(e, tab)
                    }}
                    title={tab.path}
                    className="flex h-8 w-full items-center gap-2 rounded-[5px] px-2 text-left fluent-transition hover:bg-aura-hover-soft"
                  >
                    <span
                      className="h-2 w-2 shrink-0 rounded-full"
                      style={{ backgroundColor: pinColorValue(tab.color) }}
                    />
                    <span className="min-w-0 flex-1 truncate text-[12px] text-aura-text">
                      {tab.alias}
                    </span>
                    {invalidIds.has(tab.id) && (
                      <span className="shrink-0 text-[10px] text-amber-600">失效</span>
                    )}
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* 收起 */}
      <button
        type="button"
        onClick={onCollapse}
        title="收起快捷标签栏"
        className="shrink-0 rounded p-1 text-aura-text-3 fluent-transition hover:bg-aura-hover hover:text-aura-text"
      >
        <X size={13} />
      </button>
    </div>
  )
}

export default QuickTagsBar

/** 取路径最后一段，用于气泡文案 */
function basenameOf(p: string): string {
  const norm = p.replace(/[\\/]+$/, '')
  const i = Math.max(norm.lastIndexOf('\\'), norm.lastIndexOf('/'))
  return i >= 0 ? norm.slice(i + 1) : norm
}
