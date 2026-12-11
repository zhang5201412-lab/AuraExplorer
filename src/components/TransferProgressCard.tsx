import { Copy, MoveRight, X } from 'lucide-react'
import type { TransferProgress } from '../types/ipc'
import { formatSize } from '../lib/format'

/**
 * Win11 风格实时传输进度卡片（BUG-030）。
 * 固定在右下角、面积很小，不抢焦点也不遮挡列表操作；「取消」为安全中止。
 */
export default function TransferProgressCard({
  progress,
  onCancel,
}: {
  progress: TransferProgress | null
  onCancel: () => void
}) {
  if (!progress) return null

  const percent = Math.max(0, Math.min(100, progress.percent))
  const verb = progress.mode === 'copy' ? '正在复制' : '正在移动'

  return (
    <div
      className="fixed bottom-11 right-4 z-[65] w-[336px] rounded-fluent-lg border border-aura-border bg-white/95 p-3.5 shadow-fluent-pop backdrop-blur-md animate-dialog-in"
      role="status"
      aria-live="polite"
    >
      <div className="flex items-start gap-2.5">
        <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-aura-active text-aura-accent">
          {progress.mode === 'copy' ? <Copy size={16} /> : <MoveRight size={16} />}
        </div>
        <div className="min-w-0 flex-1">
          <div className="flex items-center justify-between gap-2">
            <p className="text-[12.5px] font-semibold text-aura-text">{verb}</p>
            <span className="shrink-0 text-[11.5px] font-medium text-aura-accent">
              {percent.toFixed(0)}%
            </span>
          </div>
          <p className="mt-0.5 truncate text-[11.5px] text-aura-text-2" title={progress.currentFile}>
            {progress.currentFile || '准备文件…'}
          </p>
        </div>
        <button
          type="button"
          onClick={onCancel}
          title="取消传输"
          className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md text-aura-text-3 fluent-transition hover:bg-aura-hover hover:text-aura-text"
        >
          <X size={14} />
        </button>
      </div>

      <div className="mt-3 h-1.5 w-full overflow-hidden rounded-full bg-aura-divider">
        <div
          className="h-full rounded-full bg-aura-accent fluent-transition"
          style={{ width: `${percent}%` }}
        />
      </div>

      <div className="mt-2 flex items-center justify-between gap-2 text-[11px] text-aura-text-3">
        <span>
          {formatSize(progress.transferredBytes)} / {formatSize(progress.totalBytes)}
        </span>
        <span>
          {progress.completedFiles}/{progress.totalFiles} 项 · {progress.speedMbps.toFixed(1)} MB/s
        </span>
      </div>
    </div>
  )
}
