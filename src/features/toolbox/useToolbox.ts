import { useEffect, useRef, useState } from 'react'
import type { ToolboxState } from '../../types/ipc'

/** 工具箱状态：加载、开关、持久化 */
export function useToolbox() {
  const [state, setState] = useState<ToolboxState | null>(null)
  const [loading, setLoading] = useState(true)
  const stateRef = useRef<ToolboxState | null>(null)
  stateRef.current = state

  useEffect(() => {
    let alive = true
    void window.aura.toolbox.read().then((res) => {
      if (!alive) return
      if (res.ok) setState(res.data)
      setLoading(false)
    })
    return () => {
      alive = false
    }
  }, [])

  /** 某工具是否启用（默认启用） */
  const isEnabled = (id: string): boolean => {
    if (!state) return true
    return !state.disabled.includes(id)
  }

  const setEnabled = async (id: string, enabled: boolean): Promise<boolean> => {
    // 乐观更新，UI 立即响应
    const prev = stateRef.current
    setState((cur) => {
      if (!cur) return cur
      const set = new Set(cur.disabled)
      if (enabled) set.delete(id)
      else set.add(id)
      return { ...cur, disabled: [...set] }
    })

    const res = await window.aura.toolbox.setEnabled({ id, enabled })
    if (!res.ok) {
      setState(prev) // 失败回滚
      return false
    }
    setState(res.data)
    return true
  }

  /** 任一工具的启用态变化时触发（供工具栏隐藏/显示快捷入口） */
  const enabledMap = (ids: string[]): Record<string, boolean> => {
    const map: Record<string, boolean> = {}
    for (const id of ids) map[id] = isEnabled(id)
    return map
  }

  return { state, loading, isEnabled, setEnabled, enabledMap }
}