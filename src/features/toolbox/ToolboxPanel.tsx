import { Images, Palette, Eye, EyeOff, Plus } from 'lucide-react'
import type { ToolDef } from './tool-registry'
import { TOOL_REGISTRY } from './tool-registry'

const ICONS: Record<string, React.ReactNode> = {
  collage: <Images size={17} strokeWidth={1.9} />,
  batchRename: <Palette size={17} strokeWidth={1.9} />,
  showHidden: <Eye size={17} strokeWidth={1.9} />,
}

const TAG_ORDER: ToolDef['tag'][] = ['媒体', '文件', '视图']

interface Props {
  open: boolean
  isEnabled: (id: string) => boolean
  onToggle: (id: string, enabled: boolean) => void
  onRun: (tool: ToolDef) => void
  onClose: () => void
}

/**
 * 效率工具箱抽屉（右侧滑出，Win11 风格）。
 * ★ 完全由 TOOL_REGISTRY 驱动，新增工具不需要改本文件。
 */
export function ToolboxPanel({ open, isEnabled, onToggle, onRun, onClose }: Props) {
  if (!open) return null

  const enabledCount = TOOL_REGISTRY.filter((t) => isEnabled(t.id)).length

  return (
    <>
      <div className="fixed inset-0 z-[63] bg-black/15 animate-fade-in" onMouseDown={onClose} />
      <aside
        role="dialog"
        aria-modal="true"
        aria-label="效率工具箱"
        className="fixed right-0 top-0 z-[64] flex h-full w-[380px] max-w-[92vw] flex-col border-l border-aura-border bg-white shadow-fluent-pop animate-drawer-in"
        onMouseDown={(e) => e.stopPropagation()}
      >
        {/* 头部 */}
        <div className="flex h-12 shrink-0 items-center gap-2.5 border-b border-aura-border px-4">
          <div className="flex h-7 w-7 items-center justify-center rounded-md bg-aura-accent text-white">
            <Palette size={15} strokeWidth={2.2} />
          </div>
          <div className="min-w-0 flex-1">
            <h2 className="text-[13.5px] font-semibold text-aura-text">效率工具箱</h2>
          </div>
          <span className="text-[11px] text-aura-text-3">
            {enabledCount} / {TOOL_REGISTRY.length} 已启用
          </span>
        </div>

        {/* 工具列表 */}
        <div className="min-h-0 flex-1 overflow-y-auto p-3">
          {TAG_ORDER.map((tag) => {
            const list = TOOL_REGISTRY.filter((t) => t.tag === tag)
            if (!list.length) return null

            return (
              <div key={tag} className="mb-4">
                <div className="mb-1.5 px-1 text-[11px] font-medium text-aura-text-3">{tag}</div>
                <div className="flex flex-col gap-1.5">
                  {list.map((tool) => {
                    const enabled = isEnabled(tool.id)
                    return (
                      <div
                        key={tool.id}
                        className={[
                          'rounded-fluent-lg border p-2.5 fluent-transition',
                          enabled
                            ? 'border-aura-border bg-white'
                            : 'border-transparent bg-aura-bg opacity-70',
                        ].join(' ')}
                      >
                        <div className="flex items-start gap-2.5">
                          <div
                            className={[
                              'mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-md fluent-transition',
                              enabled ? 'bg-aura-active text-aura-accent' : 'bg-black/[0.04] text-aura-text-3',
                            ].join(' ')}
                          >
                            {ICONS[tool.id] ?? <Palette size={17} />}
                          </div>

                          <div className="min-w-0 flex-1">
                            <div className="flex items-center gap-2">
                              <h3 className="truncate text-[12.5px] font-medium text-aura-text">
                                {tool.name}
                              </h3>
                              {tool.hasToolbarEntry && (
                                <span className="shrink-0 rounded-full bg-aura-active px-1.5 py-px text-[9.5px] text-aura-accent">
                                  工具栏
                                </span>
                              )}
                            </div>
                            <p className="mt-0.5 text-[11px] leading-snug text-aura-text-3">
                              {tool.description}
                            </p>

                            <div className="mt-1.5 flex items-center gap-2">
                              <button
                                type="button"
                                disabled={!enabled}
                                onClick={() => onRun(tool)}
                                className="h-6 rounded-fluent bg-aura-accent px-2.5 text-[11px] font-medium text-white fluent-transition hover:bg-aura-accent-hover disabled:cursor-default disabled:bg-aura-accent/40"
                              >
                                立即使用
                              </button>
                              {tool.id === 'showHidden' && (
                                <span className="text-[10.5px] text-aura-text-3">
                                  当前：{isEnabled('showHidden') ? '随开关生效' : '已禁用'}
                                </span>
                              )}
                            </div>
                          </div>

                          {/* 开关 */}
                          <button
                            type="button"
                            onClick={() => onToggle(tool.id, !enabled)}
                            aria-pressed={enabled}
                            aria-label={`${enabled ? '关闭' : '启用'}${tool.name}`}
                            className={[
                              'relative mt-1 h-4 w-7 shrink-0 rounded-full fluent-transition',
                              enabled ? 'bg-aura-accent' : 'bg-black/20',
                            ].join(' ')}
                          >
                            <span
                              className={[
                                'absolute top-0.5 h-3 w-3 rounded-full bg-white transition-all',
                                enabled ? 'left-3.5' : 'left-0.5',
                              ].join(' ')}
                            />
                          </button>
                        </div>
                      </div>
                    )
                  })}
                </div>
              </div>
            )
          })}

          {/* 预留扩展入口（PRD D-4） */}
          <div className="rounded-fluent-lg border border-dashed border-aura-border px-3 py-3 text-center">
            <div className="mb-1 flex justify-center text-aura-text-3/60">
              <Plus size={16} />
            </div>
            <p className="text-[11.5px] text-aura-text-3">更多工具开发中</p>
            <p className="mt-0.5 text-[10px] leading-snug text-aura-text-3/70">
              新增工具只需在 <code className="rounded bg-aura-bg px-1">tool-registry.ts</code> 追加一项
            </p>
          </div>
        </div>

        {/* 底部状态 */}
        <div className="shrink-0 border-t border-aura-border px-4 py-2.5">
          <p className="flex items-center gap-1.5 text-[10.5px] text-aura-text-3">
            {isEnabled('showHidden') ? <Eye size={11} /> : <EyeOff size={11} />}
            开关状态自动保存，重启后保留
          </p>
        </div>
      </aside>
    </>
  )
}

export default ToolboxPanel