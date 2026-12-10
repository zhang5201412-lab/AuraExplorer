import { ChevronLeft, ChevronRight, ChevronUp, RefreshCw, Search, LayoutGrid, List } from 'lucide-react'

/** 主内容区顶部命令栏（M1 为静态占位，M2 接入真实交互） */
export function CommandBar() {
  return (
    <div className="flex items-center gap-1 border-b border-aura-border bg-aura-surface px-2 py-1.5">
      <button
        type="button"
        disabled
        title="后退"
        className="flex h-8 w-8 items-center justify-center rounded-fluent text-aura-text-3"
      >
        <ChevronLeft size={16} />
      </button>
      <button
        type="button"
        disabled
        title="前进"
        className="flex h-8 w-8 items-center justify-center rounded-fluent text-aura-text-3"
      >
        <ChevronRight size={16} />
      </button>
      <button
        type="button"
        disabled
        title="返回上级"
        className="flex h-8 w-8 items-center justify-center rounded-fluent text-aura-text-3"
      >
        <ChevronUp size={16} />
      </button>
      <button
        type="button"
        disabled
        title="刷新"
        className="flex h-8 w-8 items-center justify-center rounded-fluent text-aura-text-3"
      >
        <RefreshCw size={15} />
      </button>

      {/* 面包屑占位 */}
      <div className="mx-1 flex h-8 flex-1 items-center rounded-fluent border border-aura-border bg-white px-2.5 text-aura-text-2">
        <span className="truncate">此电脑</span>
      </div>

      {/* 搜索框占位 */}
      <div className="flex h-8 w-48 items-center gap-1.5 rounded-fluent border border-aura-border bg-white px-2.5 text-aura-text-3">
        <Search size={14} />
        <span className="truncate">搜索</span>
      </div>

      <div className="ml-1 flex items-center rounded-fluent border border-aura-border bg-white">
        <button
          type="button"
          disabled
          title="列表视图"
          className="flex h-7 w-7 items-center justify-center rounded-l-fluent text-aura-text-3"
        >
          <List size={14} />
        </button>
        <button
          type="button"
          disabled
          title="大图标视图"
          className="flex h-7 w-7 items-center justify-center rounded-r-fluent bg-aura-active text-aura-accent"
        >
          <LayoutGrid size={14} />
        </button>
      </div>
    </div>
  )
}

export default CommandBar