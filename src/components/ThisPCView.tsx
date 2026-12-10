import { HardDrive } from 'lucide-react'
import type { DriveInfo } from '../types/ipc'
import { formatSize } from '../lib/format'

/** 「此电脑」虚拟视图：盘符卡片网格 */
export function ThisPCView({
  drives,
  onOpen,
}: {
  drives: DriveInfo[]
  onOpen: (path: string) => void
}) {
  if (drives.length === 0) {
    return (
      <div className="flex flex-1 items-center justify-center bg-white text-[12.5px] text-aura-text-3">
        正在读取磁盘信息…
      </div>
    )
  }

  return (
    <div className="flex-1 overflow-auto bg-white p-5">
      <h2 className="mb-3 text-[13px] font-semibold text-aura-text">设备和驱动器</h2>
      <div
        className="grid gap-2.5"
        style={{ gridTemplateColumns: 'repeat(auto-fill, minmax(226px, 1fr))' }}
      >
        {drives.map((d) => {
          const used = Math.max(0, d.totalSize - d.freeSize)
          const ratio = d.totalSize > 0 ? Math.min(1, used / d.totalSize) : 0
          const barColor =
            ratio >= 0.9 ? 'bg-red-500' : ratio >= 0.75 ? 'bg-amber-500' : 'bg-aura-accent'

          return (
            <button
              key={d.letter}
              type="button"
              onDoubleClick={() => onOpen(`${d.letter}\\`)}
              onClick={() => onOpen(`${d.letter}\\`)}
              className="flex items-center gap-3 rounded-fluent border border-aura-border bg-white px-3.5 py-3 text-left fluent-transition hover:border-aura-accent/40 hover:bg-aura-hover/60"
            >
              <HardDrive size={30} className="shrink-0 text-aura-accent" strokeWidth={1.4} />
              <div className="min-w-0 flex-1">
                <div className="truncate text-[12.5px] font-medium text-aura-text">{d.label}</div>
                <div className="mt-1.5 h-[4px] w-full overflow-hidden rounded-full bg-black/[0.08]">
                  <div
                    className={`h-full rounded-full ${barColor}`}
                    style={{ width: `${Math.max(2, ratio * 100)}%` }}
                  />
                </div>
                <div className="mt-1 truncate text-[11px] text-aura-text-3">
                  {d.totalSize > 0
                    ? `可用 ${formatSize(d.freeSize)}，共 ${formatSize(d.totalSize)}`
                    : '容量未知'}
                </div>
              </div>
            </button>
          )
        })}
      </div>
    </div>
  )
}

export default ThisPCView