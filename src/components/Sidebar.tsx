import { Monitor, Download, FileText, Image as ImageIcon, HardDrive, Laptop, Star } from 'lucide-react'
import type { DriveInfo, KnownFolder } from '../types/ipc'
import { formatSize } from '../lib/format'

interface Props {
  knownFolders: KnownFolder[]
  drives: DriveInfo[]
  currentPath: string
  onNavigate: (path: string) => void
}

const FOLDER_ICONS: Record<string, React.ReactNode> = {
  desktop: <Monitor size={15} />,
  downloads: <Download size={15} />,
  documents: <FileText size={15} />,
  pictures: <ImageIcon size={15} />,
}

/** 左侧导航栏：常用位置 + 此电脑（动态盘符 + 容量条） */
export function Sidebar({ knownFolders, drives, currentPath, onNavigate }: Props) {
  const isThisPC = !currentPath

  return (
    <aside className="flex w-[216px] shrink-0 flex-col border-r border-aura-border bg-aura-bg">
      <div className="flex-1 overflow-y-auto px-2 py-2">
        {/* 常驻标签预留区（M3 实装） */}
        <Section title="常驻标签">
          <div className="mx-1 mb-1 rounded-fluent border border-dashed border-aura-border/90 px-2.5 py-2 text-[11.5px] leading-snug text-aura-text-3">
            M3 将在此显示自定义常驻文件夹
          </div>
        </Section>

        <Section title="常用位置">
          {knownFolders.length === 0 && (
            <p className="px-2.5 py-1.5 text-[11.5px] text-aura-text-3">读取中…</p>
          )}
          {knownFolders.map((f) => (
            <SidebarItem
              key={f.key}
              icon={FOLDER_ICONS[f.key] ?? <FileText size={15} />}
              label={f.label}
              active={normEq(currentPath, f.path)}
              onClick={() => onNavigate(f.path)}
            />
          ))}
        </Section>

        <Section title="此电脑">
          <SidebarItem
            icon={<Laptop size={15} />}
            label="此电脑"
            active={isThisPC}
            onClick={() => onNavigate('')}
          />

          {drives.length === 0 && (
            <p className="px-2.5 py-1.5 text-[11.5px] text-aura-text-3">读取中…</p>
          )}

          {drives.map((d) => {
            const used = Math.max(0, d.totalSize - d.freeSize)
            const ratio = d.totalSize > 0 ? Math.min(1, used / d.totalSize) : 0
            // 已用超过 90% 显示警告色
            const barColor =
              ratio >= 0.9 ? 'bg-red-500' : ratio >= 0.75 ? 'bg-amber-500' : 'bg-aura-accent'

            return (
              <button
                key={d.letter}
                type="button"
                onClick={() => onNavigate(`${d.letter}\\`)}
                title={`${d.label} · 可用 ${formatSize(d.freeSize) || '未知'} / 共 ${formatSize(d.totalSize) || '未知'}`}
                className={[
                  'group flex w-full items-start gap-2.5 rounded-fluent px-2.5 py-1.5 text-left fluent-transition',
                  normEq(currentPath, `${d.letter}\\`) ? 'bg-aura-active' : 'hover:bg-aura-hover',
                ].join(' ')}
              >
                <HardDrive
                  size={15}
                  className={[
                    'mt-[2px] shrink-0',
                    normEq(currentPath, `${d.letter}\\`) ? 'text-aura-accent' : 'text-aura-text-2',
                  ].join(' ')}
                />
                <div className="min-w-0 flex-1">
                  <div className="truncate text-[12px] leading-tight text-aura-text">{d.letter}</div>
                  <div className="mt-1 h-[3px] w-full overflow-hidden rounded-full bg-black/[0.08]">
                    <div
                      className={`h-full rounded-full ${barColor} transition-[width] duration-300`}
                      style={{ width: `${Math.max(2, ratio * 100)}%` }}
                    />
                  </div>
                  <div className="mt-0.5 truncate text-[10.5px] text-aura-text-3">
                    {d.totalSize > 0
                      ? `可用 ${formatSize(d.freeSize)} / ${formatSize(d.totalSize)}`
                      : '容量未知'}
                  </div>
                </div>
              </button>
            )
          })}
        </Section>
      </div>

      {/* 底部工具箱占位，保持视觉完整 */}
      <div className="border-t border-aura-border px-3 py-2">
        <button
          type="button"
          disabled
          className="flex h-7 w-full cursor-default items-center gap-2 rounded-fluent px-1.5 text-[11.5px] text-aura-text-3/70"
        >
          <Star size={13} />
          <span>工具箱（M5）</span>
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
  onClick,
}: {
  icon: React.ReactNode
  label: string
  active: boolean
  onClick: () => void
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={[
        'flex h-8 items-center gap-2.5 rounded-fluent px-2.5 text-left text-[12.5px] fluent-transition',
        active ? 'bg-aura-active font-medium text-aura-text' : 'text-aura-text-2 hover:bg-aura-hover',
      ].join(' ')}
    >
      <span className={active ? 'shrink-0 text-aura-accent' : 'shrink-0 text-aura-text-2'}>{icon}</span>
      <span className="truncate">{label}</span>
    </button>
  )
}

/** 路径相等比较（忽略末尾分隔符与大小写） */
function normEq(a: string, b: string): boolean {
  const norm = (s: string) => s.replace(/[\\/]+$/, '').toLowerCase()
  return norm(a) === norm(b)
}

export default Sidebar