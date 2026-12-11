import { Wrench } from 'lucide-react'
import { useDirDropZone } from '../hooks/useDirDropZone'
import type { DriveInfo, KnownFolder } from '../types/ipc'
import {
  IconDesktop,
  IconDocuments,
  IconDownload,
  IconDrive,
  IconPictures,
  IconThisPC,
} from './FluentIcons'

interface Props {
  knownFolders: KnownFolder[]
  drives: DriveInfo[]
  currentPath: string
  /** 侧栏宽度（由 App 通过设置注入，150~420） */
  width: number
  onNavigate: (path: string) => void
  onOpenToolbox: () => void
  /** 拖拽投放：移动 / Ctrl 复制到该目录（v1.3.0） */
  onDropInto: (paths: string[], dir: string, copy: boolean) => void
  onDropFiles: (files: File[], dir: string | null) => void
}

const FOLDER_ICONS: Record<string, React.ReactNode> = {
  desktop: <IconDesktop size={18} />,
  downloads: <IconDownload size={18} />,
  documents: <IconDocuments size={18} />,
  pictures: <IconPictures size={18} />,
}

/**
 * 左侧导航栏（Win11 降噪，BUG-020 / BUG-021）：
 *   - 盘符改为单行紧凑显示（彩色盘符图标 + 卷标/盘符），去掉双行容量文字与进度条；
 *     容量条只保留在右侧「此电脑」主视图。
 *   - 宽度由外部传入，可拖拽调整。
 */
export function Sidebar({
  knownFolders,
  drives,
  currentPath,
  width,
  onNavigate,
  onOpenToolbox,
  onDropInto,
  onDropFiles,
}: Props) {
  const isThisPC = !currentPath
  const dropZone = useDirDropZone({ onDropInto, onDropFiles })

  return (
    <aside
      className="flex shrink-0 flex-col overflow-hidden border-r border-aura-divider bg-aura-bg"
      style={{ width }}
      {...dropZone.handlers}
    >
      <div className="flex-1 overflow-y-auto px-1.5 py-2">
        <Section title="常用位置">
          {knownFolders.length === 0 && (
            <p className="px-2.5 py-1.5 text-[11.5px] text-aura-text-3">读取中…</p>
          )}
          {knownFolders.map((f) => (
            <SidebarItem
              key={f.key}
              icon={FOLDER_ICONS[f.key]}
              label={f.label}
              active={normEq(currentPath, f.path)}
              dropDir={f.path}
              isDropOver={dropZone.overDir === f.path}
              onClick={() => onNavigate(f.path)}
            />
          ))}
        </Section>

        <Section title="此电脑">
          <SidebarItem
            icon={<IconThisPC size={18} />}
            label="此电脑"
            active={isThisPC}
            onClick={() => onNavigate('')}
          />

          {drives.length === 0 && (
            <p className="px-2.5 py-1.5 text-[11.5px] text-aura-text-3">读取中…</p>
          )}

          {/* 单行紧凑盘符：彩色图标 + 「本地磁盘 (C:)」 */}
          {drives.map((d) => {
            const active = normEq(currentPath, `${d.letter}\\`)
            const label = compactDriveLabel(d)
            return (
              <button
                key={d.letter}
                type="button"
                onClick={() => onNavigate(`${d.letter}\\`)}
                title={`${label} · 可用 ${formatGb(d.freeSize)} / 共 ${formatGb(d.totalSize)}`}
                data-drop-dir={`${d.letter}\\`}
                className={[
                  'flex h-8 w-full items-center gap-2.5 rounded-[6px] px-2.5 text-left fluent-transition',
                  dropZone.overDir === `${d.letter}\\`
                    ? 'ring-2 ring-inset ring-aura-accent bg-aura-active'
                    : '',
                  active
                    ? 'bg-aura-select font-medium text-aura-text'
                    : 'text-aura-text-2 hover:bg-aura-hover-soft',
                ].join(' ')}
              >
                <IconDrive size={18} letter={d.letter} className="shrink-0" />
                <span className="truncate text-[12.5px]">{label}</span>
              </button>
            )
          })}
        </Section>
      </div>

      {/* 底部工具箱入口 */}
      <div className="border-t border-aura-divider px-1.5 py-2">
        <button
          type="button"
          onClick={onOpenToolbox}
          className="flex h-8 w-full items-center gap-2.5 rounded-[6px] px-2.5 text-[12.5px] text-aura-text-2 fluent-transition hover:bg-aura-hover-soft hover:text-aura-accent"
        >
          <Wrench size={15} />
          <span className="truncate">效率工具箱</span>
        </button>
      </div>
    </aside>
  )
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="mb-2">
      <div className="px-2.5 py-1.5 text-[11px] font-medium text-aura-text-3">{title}</div>
      <div className="flex flex-col gap-0.5">{children}</div>
    </div>
  )
}

function SidebarItem({
  icon,
  label,
  active,
  dropDir,
  isDropOver = false,
  onClick,
}: {
  icon: React.ReactNode
  label: string
  active: boolean
  /** 作为拖拽投放目标的绝对目录（v1.3.0） */
  dropDir?: string
  isDropOver?: boolean
  onClick: () => void
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      {...(dropDir ? { 'data-drop-dir': dropDir } : {})}
      className={[
        'flex h-8 items-center gap-2.5 rounded-[6px] px-2.5 text-left text-[12.5px] fluent-transition',
        isDropOver ? 'ring-2 ring-inset ring-aura-accent bg-aura-active' : '',
        active
          ? 'bg-aura-select font-medium text-aura-text'
          : 'text-aura-text-2 hover:bg-aura-hover-soft',
      ].join(' ')}
    >
      <span className="flex shrink-0 items-center">{icon}</span>
      <span className="truncate">{label}</span>
    </button>
  )
}

/** 盘符单行标签：优先卷标，没有卷标则用「本地磁盘 (X:)」 */
function compactDriveLabel(d: DriveInfo): string {
  // label 形如 "本地磁盘 (C:)" 或 "数据盘 (D:)"
  if (d.label && d.label.trim()) return d.label.trim()
  return `本地磁盘 (${d.letter})`
}

/** 侧栏只显示可用容量，格式化为 GB/TB 一位小数 */
function formatGb(bytes: number): string {
  if (!bytes || bytes <= 0) return '未知'
  const gb = bytes / 1024 ** 3
  return gb >= 1024 ? `${(gb / 1024).toFixed(1)} TB` : `${gb.toFixed(1)} GB`
}

/** 路径相等比较（忽略末尾分隔符与大小写） */
export function normEq(a: string, b: string): boolean {
  const norm = (s: string) => s.replace(/[\\/]+$/, '').toLowerCase()
  return norm(a) === norm(b)
}

export default Sidebar
