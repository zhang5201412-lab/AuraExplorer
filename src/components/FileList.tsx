import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { AlertCircle, FolderOpen, Loader2, SearchX, ShieldAlert } from 'lucide-react'
import type { FileEntry } from '../types/ipc'
import {
  CARD_PADDING_X,
  nameLineClamp,
  type SortField,
  type ViewMode,
} from '../types/models'
import { describeType, formatDate, formatSize } from '../lib/format'
import {
  AURA_DRAG_MIME,
  AURA_DRAG_MIME_ALT,
  dragSession,
  registerDragResolver,
  resolveDragPayload,
} from '../lib/drag-session'
import { useDirDropZone } from '../hooks/useDirDropZone'
import { FluentFolder } from './FluentIcons'
import { FileTypeIcon } from './FileTypeIcon'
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
  /** 内部拖拽投放：移动 / Ctrl 复制到目标目录 */
  onDropInto: (paths: string[], dir: string, copy: boolean) => void
  /** 外部文件拖入：复制到当前目录（dir 为命中的子目录，可为 null） */
  onDropFiles: (files: File[], dir: string | null) => void
  /** 当前目录绝对路径（拖拽载荷的 sourceDir） */
  currentDir: string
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
    onDropInto,
    onDropFiles,
    currentDir,
  } = props

  /**
   * 视口虚拟滚动（BUG-031）：只渲染可见区 + 上下 2 行缓冲。
   * 2000+ 条目时 DOM 节点保持在几十个，切目录/滚动不再创建数千节点。
   */
  const listRef = useRef<HTMLDivElement | null>(null)
  const roRef = useRef<ResizeObserver | null>(null)
  const [scrollTop, setScrollTop] = useState(0)
  const [viewport, setViewport] = useState({ width: 900, height: 600 })
  const attachScroll = useCallback((node: HTMLDivElement | null) => {
    roRef.current?.disconnect()
    roRef.current = null
    listRef.current = node
    if (!node) return
    const measure = (): void => {
      setViewport({ width: node.clientWidth, height: node.clientHeight })
    }
    measure()
    const ro = new ResizeObserver(measure)
    ro.observe(node)
    roRef.current = ro
  }, [])

  // 切换目录/视图时回到顶部，避免复用旧滚动位置
  useEffect(() => {
    if (listRef.current) listRef.current.scrollTop = 0
    setScrollTop(0)
  }, [currentDir, viewMode, iconSize, searching])

  useEffect(() => () => roRef.current?.disconnect(), [])

  const clearIfBlank = useCallback(
    (e: React.MouseEvent) => {
      const target = e.target as HTMLElement
      if (target === e.currentTarget || target.dataset?.virtualSpacer !== undefined) {
        onClearSelection()
      }
    },
    [onClearSelection],
  )

  /** 目录投放：子文件夹卡片/行与空白区都带 data-drop-dir */
  const dropZone = useDirDropZone({ onDropInto, onDropFiles })

  // 拖拽时用最新选中集合与目录类型构造载荷（不通过 props 传给 memo 卡片）
  const selectedRef = useRef(selected)
  selectedRef.current = selected
  const dirMapRef = useRef<Map<string, boolean>>(new Map())
  dirMapRef.current = useMemo(
    () => new Map(entries.map((e) => [e.path, e.isDirectory])),
    [entries],
  )
  const dirRef = useRef(currentDir)
  dirRef.current = currentDir

  useEffect(() => {
    registerDragResolver((entryPath, isSelected) => {
      const paths = isSelected && selectedRef.current.size > 0 ? [...selectedRef.current] : [entryPath]
      const map = dirMapRef.current
      const dirs = paths.filter((p) => map.get(p)).length
      return {
        paths,
        sourceDir: dirRef.current,
        allDirectories: dirs === paths.length,
        allFiles: dirs === 0,
      }
    })
    return () => registerDragResolver(null)
  }, [])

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
    const ROW_HEIGHT = 30
    const BUFFER = 2
    const start = Math.max(0, Math.floor(scrollTop / ROW_HEIGHT) - BUFFER)
    const end = Math.min(
      entries.length,
      Math.ceil((scrollTop + viewport.height) / ROW_HEIGHT) + BUFFER,
    )
    const visible = entries.slice(start, end)

    return (
      <div
        data-drop-dir={currentDir}
        className="flex min-h-0 flex-1 flex-col bg-white"
        onMouseDown={clearIfBlank}
        onContextMenu={(e) => onBlankContextMenu(e)}
        {...dropZone.handlers}
      >
        {/* 表头固定在滚动容器之外，滚动时不会遮挡内容 */}
        <div className="flex h-8 shrink-0 items-center border-b border-aura-divider bg-white px-2 text-[11.5px] font-medium text-aura-text-2">
          <div className="min-w-0 flex-1 px-1.5">名称</div>
          <div className="w-[150px] shrink-0 px-1.5">修改日期</div>
          <div className="w-[110px] shrink-0 px-1.5">类型</div>
          <div className="w-[90px] shrink-0 px-1.5 text-right">
            {sortField === 'size' ? '大小 ↓' : '大小'}
          </div>
        </div>

        <div
          ref={attachScroll}
          className="min-h-0 flex-1 overflow-auto"
          onScroll={(e) => setScrollTop(e.currentTarget.scrollTop)}
          onMouseDown={clearIfBlank}
        >
          <div
            data-virtual-spacer=""
            className="relative pb-2"
            style={{ height: entries.length * ROW_HEIGHT + 8 }}
          >
            {visible.map((entry, i) => (
              <div
                key={entry.path}
                className="absolute left-0 right-0"
                style={{ top: (start + i) * ROW_HEIGHT, height: ROW_HEIGHT }}
              >
                <FileRow
                  entry={entry}
                  isSelected={selected.has(entry.path)}
                  isRenaming={renamingPath === entry.path}
                  isDropOver={dropZone.overDir === entry.path}
                  onOpen={onOpen}
                  onSelect={onSelect}
                  onContextMenu={onContextMenu}
                  onRenameCommit={onRenameCommit}
                  onRenameCancel={onRenameCancel}
                />
              </div>
            ))}
          </div>
        </div>
      </div>
    )
  }

  // 图标类视图：卡片最小宽度随 iconSize 联动（BUG-024）
  const cardMinWidth = iconSize + CARD_PADDING_X
  const compact = iconSize <= 48

  // 网格按「行」虚拟：连续尺寸 32~256px 均按实际列宽/行高定位
  const BUFFER_ROWS = 2
  const padding = compact ? 8 : 16
  const gap = compact ? 2 : 6
  const usableWidth = Math.max(120, viewport.width - padding * 2)
  const columns = Math.max(1, Math.floor((usableWidth + gap) / (cardMinWidth + gap)))
  const cellWidth = (usableWidth - gap * (columns - 1)) / columns
  const lines = compact ? 1 : nameLineClamp(iconSize) || 1
  const rowHeight = compact ? iconSize + 12 : iconSize + 32 + lines * 15
  const rowCount = Math.ceil(entries.length / columns)
  const startRow = Math.max(0, Math.floor(scrollTop / rowHeight) - BUFFER_ROWS)
  const endRow = Math.min(rowCount, Math.ceil((scrollTop + viewport.height) / rowHeight) + BUFFER_ROWS)
  const startIndex = startRow * columns
  const endIndex = Math.min(entries.length, endRow * columns)
  const visible = entries.slice(startIndex, endIndex)

  return (
    <div
      ref={attachScroll}
      data-drop-dir={currentDir}
      className="min-h-0 flex-1 overflow-auto bg-white"
      style={{ padding }}
      onScroll={(e) => setScrollTop(e.currentTarget.scrollTop)}
      onMouseDown={clearIfBlank}
      onContextMenu={(e) => onBlankContextMenu(e)}
      {...dropZone.handlers}
    >
      <div
        data-virtual-spacer=""
        className="relative"
        style={{ height: rowCount * rowHeight, width: '100%' }}
      >
        {visible.map((entry, i) => {
          const index = startIndex + i
          const col = index % columns
          const row = Math.floor(index / columns)
          return (
            <div
              key={entry.path}
              className="absolute"
              style={{
                left: col * (cellWidth + gap),
                top: row * rowHeight,
                width: cellWidth,
                height: rowHeight,
              }}
            >
              <FileCard
                entry={entry}
                iconSize={iconSize}
                compact={compact}
                isSelected={selected.has(entry.path)}
                isRenaming={renamingPath === entry.path}
                isDropOver={dropZone.overDir === entry.path}
                onOpen={onOpen}
                onSelect={onSelect}
                onContextMenu={onContextMenu}
                onRenameCommit={onRenameCommit}
                onRenameCancel={onRenameCancel}
              />
            </div>
          )
        })}
      </div>
    </div>
  )
}

/* ---------------- 行 / 卡片（memo 隔离） ---------------- */

interface ItemProps {
  entry: FileEntry
  isSelected: boolean
  isRenaming: boolean
  /** 当前是否被拖拽悬停（文件夹投放高亮） */
  isDropOver: boolean
  onOpen: (entry: FileEntry) => void
  onSelect: (path: string, mode: 'single' | 'toggle') => void
  onContextMenu: (e: React.MouseEvent, entry: FileEntry | null) => void
  onRenameCommit: (entry: FileEntry, name: string) => void
  onRenameCancel: () => void
}

/**
 * 开始拖动一个条目（v1.3.0）。
 * - 若该条目已选中，则整批拖动当前选中项；否则只拖它自己
 * - 载荷同时写进 dragSession（供内部投放立即读取）与 dataTransfer
 */
function startItemDrag(e: React.DragEvent, entry: FileEntry, isSelected: boolean): void {
  const payload = resolveDragPayload(entry.path, isSelected) ?? {
    paths: [entry.path],
    sourceDir: '',
    allDirectories: entry.isDirectory,
    allFiles: !entry.isDirectory,
  }

  dragSession.start(payload)
  // effectAllowed 必须覆盖 dropEffect（move/copy/link），否则浏览器会判定投放非法而不派发 drop
  e.dataTransfer.effectAllowed = 'all'
  const encoded = JSON.stringify(payload.paths)
  e.dataTransfer.setData(AURA_DRAG_MIME, encoded)
  e.dataTransfer.setData(AURA_DRAG_MIME_ALT, encoded)
  e.dataTransfer.setData('text/plain', payload.paths.join('\n'))
}

/** Win11 冰蓝选中态（BUG-021） */
const SELECTED_CLS = 'bg-aura-select ring-1 ring-inset ring-aura-select-border'
const HOVER_CLS = 'hover:bg-aura-hover-soft'

const FileRow = memo(function FileRow({
  entry,
  isSelected,
  isRenaming,
  isDropOver,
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
      draggable
      onDragStart={(e) => startItemDrag(e, entry, isSelected)}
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
      {...(entry.isDirectory ? { 'data-drop-dir': entry.path } : {})}
      className={[
        'flex h-[30px] cursor-default items-center px-2 fluent-transition',
        isSelected ? SELECTED_CLS : HOVER_CLS,
        isDropOver ? 'ring-2 ring-inset ring-aura-accent bg-aura-active/60' : '',
      ].join(' ')}
    >
      <div className="flex min-w-0 flex-1 items-center gap-2 px-1.5">
        <FileTypeIcon
          path={entry.path}
          ext={entry.ext}
          isDirectory={entry.isDirectory}
          size={17}
        />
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
  isDropOver,
  onOpen,
  onSelect,
  onContextMenu,
  onRenameCommit,
  onRenameCancel,
}: ItemProps & { iconSize: number; compact: boolean }) {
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
      draggable
      onDragStart={(e) => startItemDrag(e, entry, isSelected)}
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
      {...(entry.isDirectory ? { 'data-drop-dir': entry.path } : {})}
      className={[
        'flex cursor-default rounded-fluent fluent-transition',
        compact ? 'items-center gap-2 px-1.5 py-1' : 'flex-col items-center gap-2 p-2',
        isSelected ? SELECTED_CLS : HOVER_CLS,
        isDropOver ? 'ring-2 ring-aura-accent bg-aura-active' : '',
      ].join(' ')}
    >
      {/* 图标 / 缩略图：尺寸纯 CSS 变化，缩略图固定复用 256px 缓存 */}
      <div
        className="flex shrink-0 items-center justify-center overflow-hidden"
        style={{ width: iconSize, height: iconSize }}
      >
        {entry.isDirectory ? (
          // 文件夹：保留 Win11 明黄渐变立体图标
          <FluentFolder size={iconSize} className="shrink-0" />
        ) : compact ? (
          // 小图标：只取系统关联图标，省掉解码
          <FileTypeIcon path={entry.path} ext={entry.ext} isDirectory={false} size={iconSize} />
        ) : (
          // 所有文件统一请求原生缩略图（PSD/AI/PDF/CDR…），失败自动回退真实图标
          <Thumbnail
            path={entry.path}
            name={entry.name}
            ext={entry.ext}
            size={iconSize}
            bucket={256}
            rounded={iconSize < 160}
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
