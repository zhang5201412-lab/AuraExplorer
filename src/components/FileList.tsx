import { memo, useCallback, useMemo, useRef } from 'react'
import { AlertCircle, FolderOpen, Loader2, SearchX, ShieldAlert } from 'lucide-react'
import type { FileEntry } from '../types/ipc'
import {
  CARD_PADDING_X,
  nameLineClamp,
  type SortField,
  type ViewMode,
} from '../types/models'
import { describeType, formatDate, formatSize, isImage } from '../lib/format'
import { FluentFileIcon } from './FluentIcons'
import Thumbnail from './Thumbnail'
import RenameInput from './RenameInput'

export interface FileListProps {
  entries: FileEntry[]
  loading: boolean
  error: string | null
  viewMode: ViewMode
  /** 连续图标边长（32~256）；details 模式忽略 */
  iconSize: number
  sortField: SortField
  selected: Set<string>
  renamingPath: string | null
  searching: boolean
  hasPath: boolean
  onOpen: (entry: FileEntry) => void
  onSelect: (path: string, mode: 'single' | 'toggle') => void
  onClearSelection: () => void
  onContextMenu: (e: React.MouseEvent, entry: FileEntry | null) => void
  onRenameCommit: (entry: FileEntry, name: string) => void
  onRenameCancel: () => void
  /** 空白区域右键（用于新建/粘贴） */
  onBlankContextMenu: (e: React.MouseEvent) => void
}

/**
 * 文件列表 / 网格。
 *
 * 性能（BUG-017）：行与卡片拆成 memo 组件，选中单个文件时只有那一项重渲染。
 * 缩放（BUG-023）：Ctrl+滚轮只改 CSS 尺寸，缩略图固定复用 256px 缓存，
 * 不会向主进程重复请求图片。
 * 长文件名（BUG-024）：卡片宽度随 iconSize 联动，选中态取消行数截断。
 */
export function FileList(props: FileListProps) {
  const {
    entries,
    loading,
    error,
    viewMode,
    iconSize,
    sortField,
    selected,
    renamingPath,
    searching,
    hasPath,
    onOpen,
    onSelect,
    onClearSelection,
    onContextMenu,
    onRenameCommit,
    onRenameCancel,
    onBlankContextMenu,
  } = props

  const listRef = useRef<HTMLDivElement>(null)

  const handleBlankMouseDown = useCallback(
    (e: React.MouseEvent) => {
      if (e.target === e.currentTarget) onClearSelection()
    },
    [onClearSelection],
  )

  if (loading) {
    return (
      <StateBox icon={<Loader2 size={22} className="animate-spin" />} title="正在读取…" tone="neutral" />
    )
  }

  if (error) {
    const isPermission = error.includes('权限')
    return (
      <StateBox
        icon={isPermission ? <ShieldAlert size={24} /> : <AlertCircle size={24} />}
        title={isPermission ? '无法访问该文件夹' : '无法打开'}
        detail={error}
        tone="error"
      />
    )
  }

  if (!hasPath) {
    return (
      <StateBox
        icon={<FolderOpen size={24} />}
        title="请选择一个位置"
        detail="从左侧选择盘符或常用位置开始浏览"
        tone="neutral"
      />
    )
  }

  if (entries.length === 0) {
    return (
      <StateBox
        icon={searching ? <SearchX size={24} /> : <FolderOpen size={24} />}
        title={searching ? '未找到匹配项' : '此文件夹为空'}
        detail={searching ? '换个关键字试试' : '右键空白处可新建文件夹'}
        tone="neutral"
      />
    )
  }

  if (viewMode === 'details') {
    return (
      <div
        ref={listRef}
        className="flex-1 overflow-auto bg-white"
        onMouseDown={handleBlankMouseDown}
        onContextMenu={(e) => onBlankContextMenu(e)}
      >
        {/* 表头 */}
        <div className="sticky top-0 z-10 flex h-8 items-center border-b border-aura-divider bg-white px-2 text-[11.5px] font-medium text-aura-text-2">
          <div className="min-w-0 flex-1 px-1.5">名称</div>
          <div className="w-[150px] shrink-0 px-1.5">修改日期</div>
          <div className="w-[110px] shrink-0 px-1.5">类型</div>
          <div className="w-[90px] shrink-0 px-1.5 text-right">
            {sortField === 'size' ? '大小 ↓' : '大小'}
          </div>
        </div>

        <div className="pb-2">
          {entries.map((entry) => (
            <FileRow
              key={entry.path}
              entry={entry}
              isSelected={selected.has(entry.path)}
              isRenaming={renamingPath === entry.path}
              onOpen={onOpen}
              onSelect={onSelect}
              onContextMenu={onContextMenu}
              onRenameCommit={onRenameCommit}
              onRenameCancel={onRenameCancel}
            />
          ))}
        </div>
      </div>
    )
  }

  // 图标类视图：卡片最小宽度随 iconSize 联动（BUG-024）
  const cardMinWidth = iconSize + CARD_PADDING_X
  const compact = iconSize <= 48

  return (
    <div
      ref={listRef}
      className={['flex-1 overflow-auto bg-white', compact ? 'p-2' : 'p-4'].join(' ')}
      onMouseDown={handleBlankMouseDown}
      onContextMenu={(e) => onBlankContextMenu(e)}
    >
      <div
        className={compact ? 'grid gap-0.5' : 'grid gap-1.5'}
        style={{ gridTemplateColumns: `repeat(auto-fill, minmax(${cardMinWidth}px, 1fr))` }}
      >
        {entries.map((entry) => (
          <FileCard
            key={entry.path}
            entry={entry}
            iconSize={iconSize}
            compact={compact}
            isSelected={selected.has(entry.path)}
            isRenaming={renamingPath === entry.path}
            onOpen={onOpen}
            onSelect={onSelect}
            onContextMenu={onContextMenu}
            onRenameCommit={onRenameCommit}
            onRenameCancel={onRenameCancel}
          />
        ))}
      </div>
    </div>
  )
}

/* ---------------- 行 / 卡片（memo 隔离） ---------------- */

interface ItemProps {
  entry: FileEntry
  isSelected: boolean
  isRenaming: boolean
  onOpen: (entry: FileEntry) => void
  onSelect: (path: string, mode: 'single' | 'toggle') => void
  onContextMenu: (e: React.MouseEvent, entry: FileEntry | null) => void
  onRenameCommit: (entry: FileEntry, name: string) => void
  onRenameCancel: () => void
}

/** Win11 冰蓝选中态（BUG-021） */
const SELECTED_CLS = 'bg-aura-select ring-1 ring-inset ring-aura-select-border'
const HOVER_CLS = 'hover:bg-aura-hover-soft'

const FileRow = memo(function FileRow({
  entry,
  isSelected,
  isRenaming,
  onOpen,
  onSelect,
  onContextMenu,
  onRenameCommit,
  onRenameCancel,
}: ItemProps) {
  const typeText = useMemo(() => describeType(entry), [entry])
  const dateText = useMemo(() => formatDate(entry.modifiedAt), [entry.modifiedAt])
  const sizeText = useMemo(() => (entry.isDirectory ? '' : formatSize(entry.size)), [entry])

  return (
    <div
      onMouseDown={(e) => {
        e.stopPropagation()
        onSelect(entry.path, e.ctrlKey || e.metaKey ? 'toggle' : 'single')
      }}
      onDoubleClick={() => onOpen(entry)}
      onContextMenu={(e) => {
        e.stopPropagation()
        if (!isSelected) onSelect(entry.path, 'single')
        onContextMenu(e, entry)
      }}
      className={[
        'flex h-[30px] cursor-default items-center px-2 fluent-transition',
        isSelected ? SELECTED_CLS : HOVER_CLS,
      ].join(' ')}
    >
      <div className="flex min-w-0 flex-1 items-center gap-2 px-1.5">
        <FluentFileIcon ext={entry.ext} isDirectory={entry.isDirectory} size={17} className="shrink-0" />
        {isRenaming ? (
          <RenameInput
            initial={entry.name}
            onCommit={(v) => onRenameCommit(entry, v)}
            onCancel={onRenameCancel}
          />
        ) : (
          <span className="truncate text-[12.5px] text-aura-text">{entry.name}</span>
        )}
      </div>
      <div className="w-[150px] shrink-0 truncate px-1.5 text-[11.5px] text-aura-text-3">
        {dateText}
      </div>
      <div className="w-[110px] shrink-0 truncate px-1.5 text-[11.5px] text-aura-text-3">
        {typeText}
      </div>
      <div className="w-[90px] shrink-0 truncate px-1.5 text-right text-[11.5px] text-aura-text-3">
        {sizeText}
      </div>
    </div>
  )
})

const FileCard = memo(function FileCard({
  entry,
  iconSize,
  compact,
  isSelected,
  isRenaming,
  onOpen,
  onSelect,
  onContextMenu,
  onRenameCommit,
  onRenameCancel,
}: ItemProps & { iconSize: number; compact: boolean }) {
  const showThumb = !entry.isDirectory && isImage(entry.ext)

  // 选中态取消截断，完整显示 100% 文件名（BUG-024）
  const lines = isSelected ? 0 : nameLineClamp(iconSize)

  const nameStyle =
    compact || lines === 0
      ? undefined
      : {
          display: '-webkit-box',
          WebkitLineClamp: lines,
          WebkitBoxOrient: 'vertical' as const,
          overflow: 'hidden',
        }

  return (
    <div
      onMouseDown={(e) => {
        e.stopPropagation()
        onSelect(entry.path, e.ctrlKey || e.metaKey ? 'toggle' : 'single')
      }}
      onDoubleClick={() => onOpen(entry)}
      onContextMenu={(e) => {
        e.stopPropagation()
        if (!isSelected) onSelect(entry.path, 'single')
        onContextMenu(e, entry)
      }}
      className={[
        'flex cursor-default rounded-fluent fluent-transition',
        compact ? 'items-center gap-2 px-1.5 py-1' : 'flex-col items-center gap-2 p-2',
        isSelected ? SELECTED_CLS : HOVER_CLS,
      ].join(' ')}
    >
      {/* 图标 / 缩略图：尺寸纯 CSS 变化，缩略图固定复用 256px 缓存 */}
      <div
        className="flex shrink-0 items-center justify-center overflow-hidden"
        style={{ width: iconSize, height: iconSize }}
      >
        {showThumb ? (
          <Thumbnail
            path={entry.path}
            name={entry.name}
            size={iconSize}
            bucket={256}
            rounded={iconSize < 160}
          />
        ) : (
          <FluentFileIcon
            ext={entry.ext}
            isDirectory={entry.isDirectory}
            size={iconSize}
            className="shrink-0"
          />
        )}
      </div>

      {isRenaming ? (
        <div className={compact ? 'min-w-0 flex-1' : 'w-full'}>
          <RenameInput
            initial={entry.name}
            onCommit={(v) => onRenameCommit(entry, v)}
            onCancel={onRenameCancel}
          />
        </div>
      ) : (
        <span
          className={[
            'text-aura-text',
            compact
              ? 'min-w-0 flex-1 truncate text-[11.5px]'
              : 'w-full break-words text-center leading-tight',
            !compact && iconSize >= 160 ? 'text-[12px]' : '',
            !compact && iconSize < 160 ? 'text-[11.5px]' : '',
            !compact && lines === 0 ? 'whitespace-normal' : '',
          ].join(' ')}
          style={nameStyle}
          title={entry.name}
        >
          {entry.name}
        </span>
      )}
    </div>
  )
})

function StateBox({
  icon,
  title,
  detail,
  tone,
}: {
  icon: React.ReactNode
  title: string
  detail?: string
  tone: 'neutral' | 'error'
}) {
  return (
    <div className="flex flex-1 items-center justify-center bg-white p-8">
      <div className="flex max-w-sm flex-col items-center text-center">
        <div
          className={[
            'mb-3 flex h-12 w-12 items-center justify-center rounded-full',
            tone === 'error' ? 'bg-red-50 text-red-500' : 'bg-aura-bg text-aura-text-3',
          ].join(' ')}
        >
          {icon}
        </div>
        <p className="text-[13px] font-medium text-aura-text">{title}</p>
        {detail && <p className="mt-1.5 text-[12px] leading-relaxed text-aura-text-3">{detail}</p>}
      </div>
    </div>
  )
}

export default FileList
