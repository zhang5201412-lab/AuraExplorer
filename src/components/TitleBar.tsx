import { Plus, X, FolderHeart } from 'lucide-react'

/**
 * 顶部标签栏（M1 为占位外观）。
 * 左侧为常驻文件夹标签区，右侧为窗口控制按钮占位。
 * M3 将接入真实标签数据与拖拽排序。
 */
export function TitleBar() {
  return (
    <div className="app-drag flex h-11 shrink-0 items-center gap-2 border-b border-aura-border bg-aura-bg pl-3 pr-0">
      {/* 应用标识 */}
      <div className="flex items-center gap-2 pr-1">
        <div className="flex h-6 w-6 items-center justify-center rounded-md bg-aura-accent text-white">
          <FolderHeart size={13} strokeWidth={2.2} />
        </div>
        <span className="text-[12.5px] font-semibold tracking-tight text-aura-text">
          AuraExplorer
        </span>
      </div>

      <div className="h-5 w-px bg-aura-border" />

      {/* 常驻标签占位 */}
      <div className="app-no-drag flex flex-1 items-center gap-1 overflow-x-auto">
        <div className="flex h-7 items-center gap-1.5 rounded-fluent bg-white px-2.5 text-[12px] text-aura-text shadow-fluent">
          <FolderHeart size={12} className="text-aura-accent" />
          <span>常驻标签占位</span>
          <button
            type="button"
            disabled
            className="ml-0.5 flex h-4 w-4 items-center justify-center rounded text-aura-text-3"
            title="移除标签"
          >
            <X size={10} />
          </button>
        </div>
        <button
          type="button"
          disabled
          title="固定当前文件夹到标签栏"
          className="flex h-7 w-7 items-center justify-center rounded-fluent border border-dashed border-aura-border text-aura-text-3"
        >
          <Plus size={13} />
        </button>
      </div>

      {/* 窗口控制按钮占位（frame:true 时系统自带，此处仅作视觉占位） */}
      <div className="app-no-drag flex h-11 items-center" aria-hidden="true">
        <div className="flex h-11 w-11 items-center justify-center text-[10px] text-aura-text-3">
          —
        </div>
        <div className="flex h-11 w-11 items-center justify-center text-[10px] text-aura-text-3">
          ▢
        </div>
        <div className="flex h-11 w-11 items-center justify-center text-[10px] text-aura-text-3">
          ✕
        </div>
      </div>
    </div>
  )
}

export default TitleBar