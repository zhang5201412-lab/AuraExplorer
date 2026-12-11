import { memo, useCallback, useMemo, useRef } from 'react'
import { AlertCircle, FolderOpen, Loader2, SearchX, ShieldAlert } from 'lucide-react'
import type { FileEntry } from '../types/ipc'
import { viewMeta, type SortField, type ViewMode } from '../types/models'
import { describeType, formatDate, formatSize, isImage } from '../lib/format'
import { FluentFileIcon } from './FluentIcons'
import Thumbnail from './Thumbnail'
import RenameInput from './RenameInput'

export interface FileListProps {
  entries: FileEntry[]
  loading: boolean
  error: string | null
  viewMode: ViewMode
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
 * 性能（BUG-017）：行与卡片拆成 memo 组件，props 只含必要标量与稳定回调，
 * 选中单个文件时只有那一项重渲染，其余上百个节点被 memo 跳过。
 */
export function FileList(props: FileListProps) {
  const {
    entries,
    loading,
    error,
    viewMode,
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

  const meta = viewMeta(viewMode)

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

  // 图标类视图（extraLarge / large / medium / small）
  return (
    <div
      ref={listRef}
      className={[
        'flex-1 overflow-auto bg-white',
        viewMode === 'small' ? 'p-2' : 'p-4',
      ].join(' ')}
      onMouseDown={handleBlankMouseDown}
      onContextMenu={(e) => onBlankContextMenu(e)}
    >
      <div
        className={viewMode === 'small' ? 'grid gap-0.5' : 'grid gap-1.5'}
        style={{ gridTemplateColumns: `repeat(auto-fill, minmax(${meta.minCol}px, 1fr))` }}
      >
        {entries.map((entry) => (
          <FileCard
            key={entry.path}
            entry={entry}
            viewMode={viewMode}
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
const SELECTED_CLS =
  'bg-aura-select ring-1 ring-inset ring-aura-select-border'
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
  viewMode,
  isSelected,
  isRenaming,
  onOpen,
  onSelect,
  onContextMenu,
  onRenameCommit,
  onRenameCancel,
}: ItemProps & { viewMode: ViewMode }) {
  const meta = viewMeta(viewMode)
  const compact = viewMode === 'small'
  const showThumb = !entry.isDirectory && isImage(entry.ext)
  const iconSize = compact ? 32 : Math.round(meta.iconSize * (viewMode === 'medium' ? 1 : 1))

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
      {/* 图标 / 缩略图 */}
      <div
        className={[
          'flex shrink-0 items-center justify-center overflow-hidden',
          compact ? 'h-8 w-8' : '',
        ].join(' ')}
        style={compact ? undefined : { width: meta.iconSize, height: meta.iconSize }}
      >
        {showThumb ? (
          <Thumbnail
            path={entry.path}
            name={entry.name}
            size={meta.iconSize}
            rounded={viewMode !== 'extraLarge'}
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
              : 'w-full break-all text-center leading-tight',
            !compact && viewMode === 'extraLarge' ? 'text-[12px]' : '',
            !compact && viewMode !== 'extraLarge' ? 'text-[11.5px]' : '',
          ].join(' ')}
          style={
            compact
              ? undefined
              : {
                  display: '-webkit-box',
                  WebkitLineClamp: meta.lines,
                  WebkitBoxOrient: 'vertical' as const,
                  overflow: 'hidden',
                }
          }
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
