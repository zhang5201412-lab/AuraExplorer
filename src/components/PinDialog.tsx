import { useEffect, useRef, useState } from 'react'
import { Pin, X } from 'lucide-react'
import { DEFAULT_PIN_COLOR, PIN_COLORS, type PinnedColorKey } from '../types/models'

export interface PinDialogState {
  /** 目标文件夹绝对路径 */
  path: string
  /** 默认别名（文件夹名） */
  defaultAlias: string
  /** 编辑已有标签时传入 id；新增时为 undefined */
  editId?: string
  initialAlias?: string
  initialColor?: PinnedColorKey
  onSave: (alias: string, color: PinnedColorKey) => void
}

/**
 * 「钉为常驻标签」轻量浮窗。
 * 锚定在导航栏图钉按钮下方，也可作为编辑别名/颜色的复用弹窗。
 */
export function PinDialog({ state, onClose }: { state: PinDialogState | null; onClose: () => void }) {
  const [alias, setAlias] = useState('')
  const [color, setColor] = useState<PinnedColorKey>(DEFAULT_PIN_COLOR)
  const inputRef = useRef<HTMLInputElement>(null)
  const isEdit = !!state?.editId

  // 打开时初始化并聚焦、全选
  useEffect(() => {
    if (!state) return
    setAlias(state.initialAlias ?? state.defaultAlias)
    setColor(state.initialColor ?? DEFAULT_PIN_COLOR)
    const t = setTimeout(() => {
      inputRef.current?.focus()
      inputRef.current?.select()
    }, 40)
    return () => clearTimeout(t)
  }, [state])

  useEffect(() => {
    if (!state) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault()
        onClose()
      }
    }
    document.addEventListener('keydown', onKey, true)
    return () => document.removeEventListener('keydown', onKey, true)
  }, [state, onClose])

  if (!state) return null

  const commit = () => {
    const next = alias.trim() || state.defaultAlias
    state.onSave(next.slice(0, 32), color)
    onClose()
  }

  return (
    <>
      {/* 透明遮罩：点击外部关闭，不做暗化以保持"轻量浮窗"观感 */}
      <div className="fixed inset-0 z-[65]" onMouseDown={onClose} />

      <div
        role="dialog"
        aria-modal="true"
        aria-label={isEdit ? '编辑常驻标签' : '钉为常驻标签'}
        className="fixed left-[268px] top-[86px] z-[66] w-[332px] rounded-fluent-lg border border-aura-border bg-white p-4 shadow-fluent-pop animate-dialog-in"
        onMouseDown={(e) => e.stopPropagation()}
      >
        <div className="mb-3 flex items-center gap-2">
          <div className="flex h-7 w-7 items-center justify-center rounded-md bg-aura-active text-aura-accent">
            <Pin size={14} strokeWidth={2.2} />
          </div>
          <h3 className="flex-1 text-[13px] font-semibold text-aura-text">
            {isEdit ? '编辑常驻标签' : '钉为常驻标签'}
          </h3>
          <button
            type="button"
            onClick={onClose}
            aria-label="关闭"
            className="rounded p-1 text-aura-text-3 fluent-transition hover:bg-aura-hover hover:text-aura-text"
          >
            <X size={13} />
          </button>
        </div>

        {/* 别名 */}
        <label className="mb-1 block text-[11.5px] text-aura-text-2">标签名称</label>
        <input
          ref={inputRef}
          value={alias}
          maxLength={32}
          onChange={(e) => setAlias(e.target.value)}
          onKeyDown={(e) => {
            e.stopPropagation()
            if (e.key === 'Enter') {
              e.preventDefault()
              commit()
            }
          }}
          placeholder={state.defaultAlias}
          className="mb-3 h-8 w-full rounded-fluent border border-aura-border bg-white px-2.5 text-[12.5px] text-aura-text outline-none fluent-transition focus:border-aura-accent focus:ring-2 focus:ring-aura-accent/20"
          spellCheck={false}
        />

        {/* 颜色 */}
        <label className="mb-1.5 block text-[11.5px] text-aura-text-2">标记颜色</label>
        <div className="mb-4 flex items-center gap-2">
          {PIN_COLORS.map((c) => {
            const selected = c.key === color
            return (
              <button
                key={c.key}
                type="button"
                onClick={() => setColor(c.key)}
                title={c.label}
                aria-label={`颜色 ${c.label}`}
                aria-pressed={selected}
                className={[
                  'flex h-6 w-6 items-center justify-center rounded-full fluent-transition',
                  selected ? 'ring-2 ring-offset-2' : 'hover:scale-110',
                ].join(' ')}
                style={{
                  backgroundColor: c.value,
                  // ring 颜色跟随色点本身
                  ...(selected ? ({ '--tw-ring-color': c.value } as React.CSSProperties) : {}),
                }}
              >
                {selected && (
                  <svg viewBox="0 0 12 12" className="h-3 w-3" fill="none" stroke="white" strokeWidth="2">
                    <path d="M2.5 6.2l2.4 2.4L9.5 3.8" strokeLinecap="round" strokeLinejoin="round" />
                  </svg>
                )}
              </button>
            )
          })}
        </div>

        {/* 路径预览 */}
        <p
          className="mb-3 truncate rounded-fluent bg-aura-bg px-2 py-1.5 font-mono text-[10.5px] text-aura-text-3"
          title={state.path}
        >
          {state.path}
        </p>

        <div className="flex justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="h-8 rounded-fluent border border-aura-border bg-white px-3.5 text-[12.5px] text-aura-text fluent-transition hover:bg-aura-hover"
          >
            取消
          </button>
          <button
            type="button"
            onClick={commit}
            className="h-8 rounded-fluent bg-aura-accent px-4 text-[12.5px] font-medium text-white fluent-transition hover:bg-aura-accent-hover"
          >
            {isEdit ? '保存' : '固定'}
          </button>
        </div>
      </div>
    </>
  )
}

export default PinDialog