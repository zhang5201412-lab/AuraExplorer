import { useEffect, useRef, useState } from 'react'
import {
  FolderPlus,
  Pencil,
  Copy,
  Scissors,
  ClipboardPaste,
  Trash2,
  ArrowDownUp,
  Check,
  Images,
  Palette,
  Wrench,
  Eye,
  EyeOff,
  LayoutGrid,
  PanelLeft,
  ChevronDown,
  Tags,
  Wand2,
} from 'lucide-react'
import {
  presetForSize,
  sizeForPreset,
  VIEW_MODES,
  type SortField,
  type SortDirection,
  type ViewMode,
} from '../types/models'

interface Props {
  sortField: SortField
  sortDirection: SortDirection
  viewMode: ViewMode
  /** 连续图标边长（32~256），用于「查看」菜单高亮与文案 */
  iconSize: number
  hasSelection: boolean
  canPaste: boolean
  canCreate: boolean
  collageImageCount: number
  showCollageEntry: boolean
  showRenameEntry: boolean
  showImageReplaceEntry: boolean
  showHidden: boolean
  /** 侧栏与快捷标签栏的显隐状态 */
  sidebarVisible: boolean
  tagsBarVisible: boolean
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
  onToggleSidebar: () => void
  onToggleTagsBar: () => void
  onImageReplace: () => void
}

/**
 * 顶部命令栏（Win11 轻量化）：无边框图标+文字，hover 才浮现浅灰圆角底（BUG-021）。
 * 视图切换改为「查看 ▾」下拉，含 5 种 Win11 视图（BUG-018）。
 */
export function Toolbar({
  sortField,
  sortDirection,
  viewMode,
  iconSize,
  hasSelection,
  canPaste,
  canCreate,
  collageImageCount,
  showCollageEntry,
  showRenameEntry,
  showImageReplaceEntry,
  showHidden,
  sidebarVisible,
  tagsBarVisible,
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
  onToggleSidebar,
  onToggleTagsBar,
  onImageReplace,
}: Props) {
  // 图标类视图按 iconSize 落档（连续尺寸 → 菜单高亮）
  const activePreset = viewMode === 'details' ? 'details' : presetForSize(iconSize)
  const current = VIEW_MODES.find((v) => v.key === activePreset) ?? VIEW_MODES[1]

  return (
    <div className="flex h-11 shrink-0 items-center gap-0.5 border-b border-aura-divider bg-aura-surface px-2">
      {/* 侧栏显隐 */}
      <CmdButton
        label={`${sidebarVisible ? '隐藏' : '显示'}导航窗格 (Ctrl+B)`}
        active={sidebarVisible}
        onClick={onToggleSidebar}
      >
        <PanelLeft size={16} />
      </CmdButton>

      <Divider />

      <CmdButton label="新建文件夹 (Ctrl+Shift+N)" disabled={!canCreate} onClick={onNewFolder}>
        <FolderPlus size={16} />
      </CmdButton>
      <CmdButton label="重命名 (F2)" disabled={!hasSelection} onClick={onRename}>
        <Pencil size={16} />
      </CmdButton>
      <CmdButton label="复制 (Ctrl+C)" disabled={!hasSelection} onClick={onCopy}>
        <Copy size={16} />
      </CmdButton>
      <CmdButton label="剪切 (Ctrl+X)" disabled={!hasSelection} onClick={onCut}>
        <Scissors size={16} />
      </CmdButton>
      <CmdButton label="粘贴 (Ctrl+V)" disabled={!canPaste} onClick={onPaste}>
        <ClipboardPaste size={16} />
      </CmdButton>
      <CmdButton label="删除（移至回收站）(Delete)" disabled={!hasSelection} onClick={onDelete}>
        <Trash2 size={16} />
      </CmdButton>

      <Divider />

      {/* 一键拼图：受工具箱开关控制，轻量化无外框 */}
      {showCollageEntry && (
        <CmdButton
          label={`一键拼图（当前文件夹 ${collageImageCount} 张图片）`}
          onClick={onCollage}
          accent
        >
          <Images size={16} />
          <span className="text-[12px]">拼图</span>
          {collageImageCount > 0 && (
            <span className="rounded-full bg-aura-accent/10 px-1.5 text-[10px] font-medium text-aura-accent">
              {collageImageCount}
            </span>
          )}
        </CmdButton>
      )}

      {showRenameEntry && (
        <CmdButton label="批量重命名选中文件" onClick={onBatchRename}>
          <Palette size={16} />
          <span className="text-[12px]">重命名</span>
        </CmdButton>
      )}

      {showImageReplaceEntry && (
        <CmdButton
          label="净图替换：自动定位当前文件夹，批量查找白底图并按比例/厘米尺寸精准替换"
          onClick={onImageReplace}
        >
          <Wand2 size={16} />
          <span className="text-[12px]">净图替换</span>
        </CmdButton>
      )}

      <div className="flex-1" />

      {/* 快捷标签栏显隐 */}
      <CmdButton
        label={`${tagsBarVisible ? '收起' : '展开'}快捷标签栏`}
        active={tagsBarVisible}
        onClick={onToggleTagsBar}
      >
        <Tags size={16} />
      </CmdButton>

      {/* 隐藏文件开关 */}
      <CmdButton
        label={showHidden ? '当前显示隐藏文件，点击隐藏' : '当前不显示隐藏文件，点击显示'}
        active={showHidden}
        onClick={onToggleHidden}
      >
        {showHidden ? <Eye size={16} /> : <EyeOff size={16} />}
      </CmdButton>

      <CmdButton label="效率工具箱：管理内置工具与快捷入口" onClick={onOpenToolbox}>
        <Wrench size={16} />
        <span className="text-[12px]">工具箱</span>
      </CmdButton>

      <Divider />

      <SortMenu field={sortField} direction={sortDirection} onSort={onSort} />

      {/* 查看 ▾ 下拉 */}
      <ViewMenu
        active={activePreset}
        label={viewMode === 'details' ? '详细信息' : `${current.label} ${iconSize}px`}
        onChange={onViewMode}
      />
    </div>
  )
}

/* ---------------- 基础按钮 ---------------- */

function CmdButton({
  label,
  onClick,
  disabled = false,
  active = false,
  accent = false,
  children,
}: {
  label: string
  onClick: () => void
  disabled?: boolean
  active?: boolean
  accent?: boolean
  children: React.ReactNode
}) {
  return (
    <button
      type="button"
      title={label}
      aria-label={label}
      disabled={disabled}
      onClick={onClick}
      className={[
        'flex h-8 items-center gap-1.5 rounded-[6px] px-2 fluent-transition',
        active ? 'bg-aura-active text-aura-accent' : 'text-aura-text-2 hover:bg-aura-hover',
        accent && !active ? 'text-aura-accent' : '',
        disabled ? 'cursor-default opacity-35 hover:bg-transparent' : '',
      ].join(' ')}
    >
      {children}
    </button>
  )
}

function Divider() {
  return <div className="mx-1 h-4 w-px shrink-0 bg-aura-border" />
}

/* ---------------- 排序菜单 ---------------- */

const SORT_LABELS: Record<SortField, string> = {
  name: '名称',
  modifiedAt: '修改日期',
  type: '类型',
  size: '大小',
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

  useEffect(() => {
    if (!open) return
    const onDoc = (e: MouseEvent) => {
      if (!ref.current?.contains(e.target as Node)) setOpen(false)
    }
    document.addEventListener('mousedown', onDoc)
    return () => document.removeEventListener('mousedown', onDoc)
  }, [open])

  return (
    <div ref={ref} className="relative">
      <button
        type="button"
        title="排序方式"
        onClick={() => setOpen((v) => !v)}
        className="flex h-8 items-center gap-1.5 rounded-[6px] px-2 text-[12px] text-aura-text-2 fluent-transition hover:bg-aura-hover"
      >
        <ArrowDownUp size={14} />
        <span>{SORT_LABELS[field]}</span>
        <span className="text-[10px] text-aura-text-3">{direction === 'asc' ? '↑' : '↓'}</span>
      </button>

      {open && (
        <div className="absolute right-0 top-[34px] z-50 w-[168px] overflow-hidden rounded-fluent-lg border border-aura-border bg-white py-1 shadow-fluent-pop animate-menu-in">
          {(Object.keys(SORT_LABELS) as SortField[]).map((f) => (
            <button
              key={f}
              type="button"
              onClick={() => {
                onSort(f)
                setOpen(false)
              }}
              className="flex h-8 w-full items-center gap-2 px-3 text-left text-[12.5px] text-aura-text fluent-transition hover:bg-aura-hover"
            >
              <span className="flex w-3 shrink-0 justify-center">
                {field === f ? <Check size={12} /> : null}
              </span>
              <span>{SORT_LABELS[f]}</span>
            </button>
          ))}
        </div>
      )}
    </div>
  )
}

/* ---------------- 查看菜单（5 种视图） ---------------- */

function ViewMenu({
  active,
  label,
  onChange,
}: {
  /** 当前高亮的档位（按 iconSize 区间推导） */
  active: ViewMode
  label: string
  onChange: (v: ViewMode) => void
}) {
  const [open, setOpen] = useState(false)
  const ref = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!open) return
    const onDoc = (e: MouseEvent) => {
      if (!ref.current?.contains(e.target as Node)) setOpen(false)
    }
    document.addEventListener('mousedown', onDoc)
    return () => document.removeEventListener('mousedown', onDoc)
  }, [open])

  return (
    <div ref={ref} className="relative">
      <button
        type="button"
        title="更改视图"
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
        className="flex h-8 items-center gap-1.5 rounded-[6px] px-2 text-[12px] text-aura-text-2 fluent-transition hover:bg-aura-hover"
      >
        <LayoutGrid size={14} />
        <span>{label}</span>
        <ChevronDown size={12} className="text-aura-text-3" />
      </button>

      {open && (
        <div
          role="menu"
          aria-label="查看"
          className="absolute right-0 top-[34px] z-50 w-[190px] overflow-hidden rounded-fluent-lg border border-aura-border bg-white py-1 shadow-fluent-pop animate-menu-in"
        >
          {VIEW_MODES.map((m) => {
            const on = active === m.key
            // 图标档位右侧标注对应像素，便于理解「同一档位可连续微调」
            const hint =
              m.key === 'details' ? '' : `${sizeForPreset(m.key as Exclude<ViewMode, 'details'>)}px`
            return (
              <button
                key={m.key}
                type="button"
                role="menuitemradio"
                aria-checked={on}
                onClick={() => {
                  onChange(m.key)
                  setOpen(false)
                }}
                className={[
                  'flex h-8 w-full items-center gap-2 px-3 text-left text-[12.5px] fluent-transition hover:bg-aura-hover',
                  on ? 'bg-aura-active/60 font-medium text-aura-text' : 'text-aura-text',
                ].join(' ')}
              >
                <span className="flex w-3 shrink-0 justify-center">
                  {on ? <Check size={12} /> : null}
                </span>
                <ViewGlyph mode={m.key} />
                <span className="flex-1">{m.label}</span>
                {hint && <span className="text-[10.5px] text-aura-text-3">{hint}</span>}
              </button>
            )
          })}

          {/* 提示：Ctrl+滚轮可无级缩放 */}
          <div className="mt-1 border-t border-aura-divider px-3 py-1.5 text-[10.5px] leading-relaxed text-aura-text-3">
            按住 Ctrl + 滚轮可无级缩放图标
          </div>
        </div>
      )}
    </div>
  )
}

/** 菜单里的小预览图形（模拟该视图的排布） */
function ViewGlyph({ mode }: { mode: ViewMode }) {
  if (mode === 'details') {
    return (
      <span className="flex w-4 flex-col gap-[2px]">
        {[0, 1, 2].map((i) => (
          <span key={i} className="h-[2px] w-full rounded-full bg-aura-text-3/70" />
        ))}
      </span>
    )
  }
  const n = mode === 'small' ? 3 : mode === 'medium' ? 2 : 1
  const s = mode === 'small' ? 4 : mode === 'medium' ? 6 : 12
  return (
    <span className="flex w-4 items-center justify-center gap-[2px]">
      {Array.from({ length: n }).map((_, i) => (
        <span key={i} className="rounded-[1px] bg-aura-text-3/70" style={{ width: s, height: s }} />
      ))}
    </span>
  )
}

export default Toolbar
