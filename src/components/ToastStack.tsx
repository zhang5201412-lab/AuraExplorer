import { AlertCircle, CheckCircle2, Info, X } from 'lucide-react'
import type { Toast } from '../hooks/useFileActions'

/** 右下角轻提示堆栈 */
export function ToastStack({ toasts, onDismiss }: { toasts: Toast[]; onDismiss: (id: number) => void }) {
  if (!toasts.length) return null

  return (
    <div className="pointer-events-none fixed bottom-10 right-4 z-[60] flex w-80 flex-col gap-2">
      {toasts.map((t) => {
        const tone =
          t.kind === 'error'
            ? 'border-red-200 bg-red-50 text-red-800'
            : t.kind === 'success'
              ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
              : 'border-aura-border bg-white text-aura-text'

        const Icon = t.kind === 'error' ? AlertCircle : t.kind === 'success' ? CheckCircle2 : Info
        const iconColor =
          t.kind === 'error' ? 'text-red-500' : t.kind === 'success' ? 'text-emerald-600' : 'text-aura-accent'

        return (
          <div
            key={t.id}
            className={`pointer-events-auto flex items-start gap-2.5 rounded-fluent-lg border px-3.5 py-2.5 shadow-fluent-pop animate-toast-in ${tone}`}
          >
            <Icon size={15} className={`mt-0.5 shrink-0 ${iconColor}`} />
            <p className="flex-1 break-words text-[12.5px] leading-snug">{t.message}</p>
            <button
              type="button"
              onClick={() => onDismiss(t.id)}
              className="shrink-0 rounded p-0.5 opacity-50 hover:opacity-100"
              aria-label="关闭提示"
            >
              <X size={12} />
            </button>
          </div>
        )
      })}
    </div>
  )
}

export default ToastStack