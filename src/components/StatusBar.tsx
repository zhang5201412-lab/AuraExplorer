import type { FileEntry } from '../types/ipc'
import { viewModeLabel, type ViewMode } from '../types/models'
import { formatSize } from '../lib/format'

/** 底部状态栏：项目总数 / 选中数 / 选中总大小 */
export function StatusBar({
  total,
  totalSize,
  selectedCount,
  selectedEntries,
  viewMode,
  iconSize,
  error,
}: {
  total: number
  totalSize: number
  selectedCount: number
  selectedEntries: FileEntry[]
  viewMode: ViewMode
  iconSize: number
  error: string | null
}) {
  const selectedSize = selectedEntries.reduce((sum, e) => sum + (e.isDirectory ? 0 : e.size), 0)
  const selectedHasDir = selectedEntries.some((e) => e.isDirectory)

  return (
    <div className="flex h-7 shrink-0 items-center justify-between border-t border-aura-border bg-aura-bg px-3 text-[11.5px] text-aura-text-3">
      <div className="flex items-center gap-4">
        <span>
          {total} 个项目
          {totalSize > 0 && <span className="ml-1.5 opacity-70">（{formatSize(totalSize)}）</span>}
        </span>

        {selectedCount > 0 && (
          <span className="text-aura-text-2">
            已选中 {selectedCount} 项
            {(selectedSize > 0 || selectedHasDir) && (
              <span className="ml-1.5 opacity-70">
                （{formatSize(selectedSize) || '0 字节'}
                {selectedHasDir ? ' + 文件夹' : ''}）
              </span>
            )}
          </span>
        )}

        {error && <span className="truncate text-red-500">{error}</span>}
      </div>

      <div className="flex items-center gap-3">
        <span>{viewModeLabel(viewMode, iconSize)}</span>
      </div>
    </div>
  )
}

export default StatusBar