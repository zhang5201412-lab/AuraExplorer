import { useEffect } from 'react'
import { AlertTriangle, Trash2 } from 'lucide-react'

export interface ConfirmState {
  title: string
  message: string
  confirmLabel: string
  danger?: boolean
  onConfirm: () => void
}

/** Win11 风格模态确认框（删除等破坏性操作必须经过此步） */
export function ConfirmDialog({ state, onClose }: { state: ConfirmState | null; onClose: () => void }) {
  useEffect(() => {
    if (!state) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault()
        onClose()
      } else if (e.key === 'Enter') {
        e.preventDefault()
        // 先关闭再由回调决定下一步：允许 onConfirm 里连开二次确认弹窗
        onClose()
        state.onConfirm()
      }
    }
    document.addEventListener('keydown', onKey, true)
    return () => document.removeEventListener('keydown', onKey, true)
  }, [state, onClose])

  if (!state) return null

  return (
    <div
      className="fixed inset-0 z-[70] flex items-center justify-center bg-black/25 backdrop-blur-[2px] animate-fade-in"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose()
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="confirm-title"
        className="w-[420px] max-w-[calc(100vw-48px)] rounded-fluent-lg border border-aura-border bg-white p-5 shadow-fluent-pop animate-dialog-in"
      >
        <div className="mb-3 flex items-start gap-3">
          <div
            className={[
              'flex h-9 w-9 shrink-0 items-center justify-center rounded-full',
              state.danger ? 'bg-red-50 text-red-600' : 'bg-aura-active text-aura-accent',
            ].join(' ')}
          >
            {state.danger ? <Trash2 size={17} /> : <AlertTriangle size={17} />}
          </div>
          <div className="min-w-0 flex-1">
            <h2 id="confirm-title" className="text-[14px] font-semibold text-aura-text">
              {state.title}
            </h2>
            <p className="mt-1.5 break-words text-[12.5px] leading-relaxed text-aura-text-2">
              {state.message}
            </p>
          </div>
        </div>

        <div className="mt-5 flex justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="h-8 rounded-fluent border border-aura-border bg-white px-4 text-[12.5px] text-aura-text fluent-transition hover:bg-aura-hover"
          >
            取消
          </button>
          <button
            type="button"
            autoFocus
            onClick={() => {
              onClose()
              state.onConfirm()
            }}
            className={[
              'h-8 rounded-fluent px-4 text-[12.5px] font-medium text-white fluent-transition',
              state.danger
                ? 'bg-red-600 hover:bg-red-700'
                : 'bg-aura-accent hover:bg-aura-accent-hover',
            ].join(' ')}
          >
            {state.confirmLabel}
          </button>
        </div>
      </div>
    </div>
  )
}

export default ConfirmDialog