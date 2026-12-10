import { useEffect, useRef, useState } from 'react'

interface Props {
  initial: string
  /** 是否选中主文件名（不含扩展名） */
  selectBaseName?: boolean
  onCommit: (value: string) => void
  onCancel: () => void
}

/**
 * 行内重命名输入框。
 * Win11 行为：默认选中主文件名（不含扩展名），Enter 提交，Esc 取消，失焦提交。
 */
export function RenameInput({ initial, selectBaseName = true, onCommit, onCancel }: Props) {
  const [value, setValue] = useState(initial)
  const inputRef = useRef<HTMLInputElement>(null)
  const committedRef = useRef(false)

  useEffect(() => {
    const el = inputRef.current
    if (!el) return
    el.focus()

    if (selectBaseName) {
      const dot = initial.lastIndexOf('.')
      const end = dot > 0 ? dot : initial.length
      el.setSelectionRange(0, end)
    } else {
      el.select()
    }
  }, [initial, selectBaseName])

  const commit = () => {
    if (committedRef.current) return
    committedRef.current = true
    const next = value.trim()
    if (!next || next === initial) onCancel()
    else onCommit(next)
  }

  return (
    <input
      ref={inputRef}
      value={value}
      onChange={(e) => setValue(e.target.value)}
      onKeyDown={(e) => {
        e.stopPropagation()
        if (e.key === 'Enter') {
          e.preventDefault()
          commit()
        } else if (e.key === 'Escape') {
          e.preventDefault()
          committedRef.current = true
          onCancel()
        }
      }}
      onBlur={commit}
      onClick={(e) => e.stopPropagation()}
      onDoubleClick={(e) => e.stopPropagation()}
      className="w-full min-w-0 rounded-[3px] border border-aura-accent bg-white px-1 py-0.5 text-[12.5px] text-aura-text outline-none ring-2 ring-aura-accent/25"
    />
  )
}

export default RenameInput