import { useEffect, useRef, useState } from 'react'
import {
  FolderPlus,
  Pencil,
  Copy,
  Scissors,
  ClipboardPaste,
  Trash2,
  ArrowDownUp,
  List,
  LayoutGrid,
  Check,
  Images,
  Palette,
  Wrench,
  Eye,
  EyeOff,
} from 'lucide-react'
import type { SortField, SortDirection, ViewMode } from '../types/models'

interface Props {
  sortField: SortField
  sortDirection: SortDirection
  viewMode: ViewMode
  /** 无选中项时禁用重命名/复制/剪切/删除 */
  hasSelection: boolean
  canPaste: boolean
  canCreate: boolean
  /** 当前目录是否有可拼图图片 */
  collageImageCount: number
  /** 工具箱开关决定快捷入口是否显示 */
  showCollageEntry: boolean
  showRenameEntry: boolean
  /** 隐藏文件显示状态 */
  showHidden: boolean
  onNewFolder: () => void
  onRename: () => void
  onCopy: () => void
  onCut: () => void
  onPaste: () => void
  onDelete: () => void
  onSort: (field: SortField) => void
  onViewMode: (v: ViewMode) => void
  onCollage: () => void
  onBatchRename: () => void
  onToggleHidden: () => void
  onOpenToolbox: () => void
}

const SORT_LABELS: { field: SortField; label: string }[] = [
  { field: 'name', label: '名称' },
  { field: 'modifiedAt', label: '修改日期' },
  { field: 'type', label: '类型' },
  { field: 'size', label: '大小' },
]

/** 快捷操作工具栏 */
export function Toolbar({
  sortField,
  sortDirection,
  viewMode,
  hasSelection,
  canPaste,
  canCreate,
  collageImageCount,
  showCollageEntry,
  showRenameEntry,
  showHidden,
  onNewFolder,
  onRename,
  onCopy,
  onCut,
  onPaste,
  onDelete,
  onSort,
  onViewMode,
  onCollage,
  onBatchRename,
  onToggleHidden,
  onOpenToolbox,
}: Props) {
  return (
    <div className="flex h-11 shrink-0 items-center gap-0.5 border-b border-aura-border bg-aura-surface px-2">
      {/* 一键拼图：受工具箱开关控制 */}
      {showCollageEntry && (
        <button
          type="button"
          onClick={onCollage}
          title={
            collageImageCount > 0
              ? `一键拼图（当前文件夹 ${collageImageCount} 张图片）`
              : '一键拼图（当前文件夹没有图片）'
          }
          className="mr-1 flex h-8 items-center gap-1.5 rounded-fluent border border-aura-accent/35 bg-aura-active px-2.5 text-[12px] font-medium text-aura-accent fluent-transition hover:border-aura-accent/60 hover:bg-aura-active/70"
        >
          <Images size={15} strokeWidth={2} />
          <span>一键拼图</span>
          {collageImageCount > 0 && (
            <span className="rounded-full bg-white/70 px-1.5 py-px text-[10px] text-aura-accent">
              {collageImageCount}
            </span>
          )}
        </button>
      )}

      {/* 批量重命名：受工具箱开关控制 */}
      {showRenameEntry && (
        <button
          type="button"
          onClick={onBatchRename}
          title="批量重命名选中文件"
          className="mr-1 flex h-8 items-center gap-1.5 rounded-fluent border border-aura-border bg-white px-2.5 text-[12px] text-aura-text-2 fluent-transition hover:border-aura-accent/40 hover:bg-aura-active hover:text-aura-accent"
        >
          <Palette size={14} strokeWidth={2} />
          <span>批量重命名</span>
        </button>
      )}

      {(showCollageEntry || showRenameEntry) && <Divider />}

      <ToolButton label="新建文件夹 (Ctrl+Shift+N)" disabled={!canCreate} onClick={onNewFolder}>
        <FolderPlus size={16} />
      </ToolButton>

      <Divider />

      <ToolButton label="重命名 (F2)" disabled={!hasSelection} onClick={onRename}>
        <Pencil size={15} />
      </ToolButton>
      <ToolButton label="复制 (Ctrl+C)" disabled={!hasSelection} onClick={onCopy}>
        <Copy size={15} />
      </ToolButton>
      <ToolButton label="剪切 (Ctrl+X)" disabled={!hasSelection} onClick={onCut}>
        <Scissors size={15} />
      </ToolButton>
      <ToolButton label="粘贴 (Ctrl+V)" disabled={!canPaste} onClick={onPaste}>
        <ClipboardPaste size={15} />
      </ToolButton>
      <ToolButton label="删除 (Delete) · 移至回收站" disabled={!hasSelection} onClick={onDelete} danger>
        <Trash2 size={15} />
      </ToolButton>

      <div className="flex-1" />

      {/* 隐藏文件开关 */}
      <button
        type="button"
        onClick={onToggleHidden}
        aria-pressed={showHidden}
        title={showHidden ? '当前显示隐藏文件，点击隐藏' : '当前不显示隐藏文件，点击显示'}
        className={[
          'flex h-8 items-center gap-1.5 rounded-fluent border px-2.5 text-[12px] fluent-transition',
          showHidden
            ? 'border-aura-accent/40 bg-aura-active text-aura-accent'
            : 'border-aura-border bg-white text-aura-text-2 hover:bg-aura-hover',
        ].join(' ')}
      >
        {showHidden ? <Eye size={14} /> : <EyeOff size={14} />}
        <span>{showHidden ? '显示隐藏项' : '隐藏项'}</span>
      </button>

      {/* 效率工具箱入口 */}
      <button
        type="button"
        onClick={onOpenToolbox}
        title="效率工具箱：管理内置工具与快捷入口"
        className="flex h-8 items-center gap-1.5 rounded-fluent border border-aura-border bg-white px-2.5 text-[12px] text-aura-text fluent-transition hover:border-aura-accent/40 hover:bg-aura-active hover:text-aura-accent"
      >
        <Wrench size={14} strokeWidth={2} />
        <span>工具箱</span>
      </button>

      <Divider />

      <SortMenu field={sortField} direction={sortDirection} onSort={onSort} />

      <Divider />

      <div className="flex items-center rounded-fluent border border-aura-border bg-white p-0.5">
        <ViewToggle
          active={viewMode === 'list'}
          label="详细信息列表视图"
          onClick={() => onViewMode('list')}
        >
          <List size={14} />
        </ViewToggle>
        <ViewToggle
          active={viewMode === 'grid'}
          label="大图标视图"
          onClick={() => onViewMode('grid')}
        >
          <LayoutGrid size={14} />
        </ViewToggle>
      </div>
    </div>
  )
}

function SortMenu({
  field,
  direction,
  onSort,
}: {
  field: SortField
  direction: SortDirection
  onSort: (f: SortField) => void
}) {
  const [open, setOpen] = useState(false)
  const ref = useRef<HTMLDivElement>(null)
  const current = SORT_LABELS.find((s) => s.field === field)

  useEffect(() => {
    if (!open) return
    const onDown = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false)
    }
    document.addEventListener('mousedown', onDown, true)
    return () => document.removeEventListener('mousedown', onDown, true)
  }, [open])

  return (
    <div ref={ref} className="relative">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        title="排序方式"
        className="flex h-8 items-center gap-1.5 rounded-fluent border border-aura-border bg-white px-2.5 text-[12px] text-aura-text fluent-transition hover:bg-aura-hover"
      >
        <ArrowDownUp size={13} className="text-aura-text-2" />
        <span className="text-aura-text-2">{current?.label ?? '排序'}</span>
        <span className="text-[10px] text-aura-text-3">{direction === 'asc' ? '↑' : '↓'}</span>
      </button>

      {open && (
        <div className="absolute right-0 top-9 z-40 min-w-[168px] rounded-fluent-lg border border-aura-border bg-white p-1 shadow-fluent-pop animate-menu-in">
          {SORT_LABELS.map((s) => (
            <button
              key={s.field}
              type="button"
              onClick={() => {
                onSort(s.field)
                setOpen(false)
              }}
              className="flex w-full items-center gap-2 rounded-fluent px-2.5 py-[7px] text-left text-[12.5px] text-aura-text fluent-transition hover:bg-aura-hover"
            >
              <span className="flex h-4 w-4 items-center justify-center">
                {field === s.field && <Check size={12} className="text-aura-accent" />}
              </span>
              <span className="flex-1">{s.label}</span>
              {field === s.field && (
                <span className="text-[11px] text-aura-text-3">{direction === 'asc' ? '升序' : '降序'}</span>
              )}
            </button>
          ))}
          <div className="my-1 h-px bg-aura-border" />
          <p className="px-2.5 py-1 text-[11px] text-aura-text-3">点击同一项可切换升/降序</p>
        </div>
      )}
    </div>
  )
}

function ToolButton({
  label,
  disabled = false,
  danger = false,
  onClick,
  children,
}: {
  label: string
  disabled?: boolean
  danger?: boolean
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
        'flex h-8 w-8 items-center justify-center rounded-fluent fluent-transition',
        disabled
          ? 'cursor-default text-aura-text-3/40'
          : danger
            ? 'text-aura-text-2 hover:bg-red-50 hover:text-red-600'
            : 'text-aura-text-2 hover:bg-aura-hover hover:text-aura-text active:bg-aura-active',
      ].join(' ')}
    >
      {children}
    </button>
  )
}

function ViewToggle({
  active,
  label,
  onClick,
  children,
}: {
  active: boolean
  label: string
  onClick: () => void
  children: React.ReactNode
}) {
  return (
    <button
      type="button"
      aria-label={label}
      aria-pressed={active}
      title={label}
      onClick={onClick}
      className={[
        'flex h-6 w-7 items-center justify-center rounded-[5px] fluent-transition',
        active
          ? 'bg-aura-active text-aura-accent'
          : 'text-aura-text-3 hover:bg-aura-hover hover:text-aura-text-2',
      ].join(' ')}
    >
      {children}
    </button>
  )
}

function Divider() {
  return <div className="mx-1 h-5 w-px bg-aura-border" />
}

export default Toolbar