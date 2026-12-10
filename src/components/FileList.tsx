import { useCallback, useRef } from 'react'
import { AlertCircle, FolderOpen, Loader2, SearchX, ShieldAlert } from 'lucide-react'
import type { FileEntry } from '../types/ipc'
import type { SortField, ViewMode } from '../types/models'
import { describeType, formatDate, formatSize, isImage } from '../lib/format'
import FileGlyph from './FileGlyph'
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

  const rowClick = (e: React.MouseEvent, entry: FileEntry) => {
    e.stopPropagation()
    onSelect(entry.path, e.ctrlKey || e.metaKey ? 'toggle' : 'single')
  }

  const rowDoubleClick = (entry: FileEntry) => {
    onOpen(entry)
  }

  if (viewMode === 'list') {
    return (
      <div
        ref={listRef}
        className="flex-1 overflow-auto bg-white"
        onMouseDown={handleBlankMouseDown}
        onContextMenu={(e) => onBlankContextMenu(e)}
      >
        {/* 表头 */}
        <div className="sticky top-0 z-10 flex h-8 items-center border-b border-aura-border bg-white px-2 text-[11.5px] font-medium text-aura-text-2">
          <div className="min-w-0 flex-1 px-1.5">名称</div>
          <div className="w-[150px] shrink-0 px-1.5">修改日期</div>
          <div className="w-[110px] shrink-0 px-1.5">类型</div>
          <div className="w-[90px] shrink-0 px-1.5 text-right">
            {sortField === 'size' ? '大小 ↓' : '大小'}
          </div>
        </div>

        <div className="pb-2">
          {entries.map((entry) => {
            const isSel = selected.has(entry.path)
            const isRenaming = renamingPath === entry.path
            return (
              <div
                key={entry.path}
                onMouseDown={(e) => rowClick(e, entry)}
                onDoubleClick={() => rowDoubleClick(entry)}
                onContextMenu={(e) => {
                  e.stopPropagation()
                  if (!selected.has(entry.path)) onSelect(entry.path, 'single')
                  onContextMenu(e, entry)
                }}
                className={[
                  'flex h-[30px] cursor-default items-center px-2 fluent-transition',
                  isSel ? 'bg-aura-active' : 'hover:bg-aura-hover',
                ].join(' ')}
              >
                <div className="flex min-w-0 flex-1 items-center gap-2 px-1.5">
                  <FileGlyph ext={entry.ext} isDirectory={entry.isDirectory} size={16} />
                  {isRenaming ? (
                    <RenameInput
                      initial={entry.name}
                      onCommit={(v) => onRenameCommit(entry, v)}
                      onCancel={onRenameCancel}
                    />
                  ) : (
                    <span
                      className={[
                        'truncate text-[12.5px]',
                        isSel ? 'text-aura-text' : 'text-aura-text',
                      ].join(' ')}
                    >
                      {entry.name}
                    </span>
                  )}
                </div>
                <div className="w-[150px] shrink-0 truncate px-1.5 text-[11.5px] text-aura-text-3">
                  {formatDate(entry.modifiedAt)}
                </div>
                <div className="w-[110px] shrink-0 truncate px-1.5 text-[11.5px] text-aura-text-3">
                  {describeType(entry)}
                </div>
                <div className="w-[90px] shrink-0 truncate px-1.5 text-right text-[11.5px] text-aura-text-3">
                  {entry.isDirectory ? '' : formatSize(entry.size)}
                </div>
              </div>
            )
          })}
        </div>
      </div>
    )
  }

  // 大图标视图
  return (
    <div
      ref={listRef}
      className="flex-1 overflow-auto bg-white p-3"
      onMouseDown={handleBlankMouseDown}
      onContextMenu={(e) => onBlankContextMenu(e)}
    >
      <div
        className="grid gap-1"
        style={{ gridTemplateColumns: 'repeat(auto-fill, minmax(112px, 1fr))' }}
      >
        {entries.map((entry) => {
          const isSel = selected.has(entry.path)
          const isRenaming = renamingPath === entry.path
          const showThumb = !entry.isDirectory && isImage(entry.ext)

          return (
            <div
              key={entry.path}
              onMouseDown={(e) => rowClick(e, entry)}
              onDoubleClick={() => rowDoubleClick(entry)}
              onContextMenu={(e) => {
                e.stopPropagation()
                if (!selected.has(entry.path)) onSelect(entry.path, 'single')
                onContextMenu(e, entry)
              }}
              className={[
                'flex cursor-default flex-col items-center gap-1.5 rounded-fluent p-2 fluent-transition',
                isSel
                  ? 'bg-aura-active ring-1 ring-aura-accent/40'
                  : 'hover:bg-aura-hover',
              ].join(' ')}
            >
              {/* 图标 / 缩略图容器 */}
              <div className="flex h-[76px] w-[76px] items-center justify-center overflow-hidden rounded-md">
                {showThumb ? (
                  <Thumbnail path={entry.path} name={entry.name} size={76} />
                ) : (
                  <FileGlyph ext={entry.ext} isDirectory={entry.isDirectory} size={40} />
                )}
              </div>

              {isRenaming ? (
                <div className="w-full">
                  <RenameInput
                    initial={entry.name}
                    onCommit={(v) => onRenameCommit(entry, v)}
                    onCancel={onRenameCancel}
                  />
                </div>
              ) : (
                <span
                  className="line-clamp-2 w-full break-all text-center text-[11.5px] leading-tight text-aura-text"
                  title={entry.name}
                >
                  {entry.name}
                </span>
              )}
            </div>
          )
        })}
      </div>
    </div>
  )
}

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