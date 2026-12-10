import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { PinnedTab } from '../types/models'

/** 路径归一化，与主进程 normPath 保持一致（用于本地判断"当前目录是否已固定"） */
export function normPath(p: string): string {
  return p.replace(/\//g, '\\').replace(/\\+$/, '').toLowerCase()
}

export interface PinnedApi {
  tabs: PinnedTab[]
  loading: boolean
  /** 当前路径对应的已固定标签（无则为 null） */
  activePin: PinnedTab | null
  /** 路径有效性缓存 { tabId: boolean }，仅在点击校验后填充 */
  invalidIds: Set<string>
  add: (payload: { path: string; alias?: string; color?: string }) => Promise<{ ok: boolean; duplicated: boolean; error?: string }>
  update: (payload: { id: string; alias?: string; color?: string }) => Promise<boolean>
  remove: (id: string) => Promise<boolean>
  move: (id: string, dir: 'left' | 'right') => Promise<boolean>
  reorder: (ids: string[]) => Promise<boolean>
  /** 校验标签路径是否仍有效，返回是否有效 */
  validate: (id: string) => Promise<boolean>
  markInvalid: (id: string) => void
  clearInvalid: (id: string) => void
}

/**
 * 常驻标签状态管理。
 * 所有写操作都走主进程 IPC（读取→修改→原子写回），本 hook 只做乐观同步与本地缓存。
 */
export function usePinnedTabs(currentPath: string): PinnedApi {
  const [tabs, setTabs] = useState<PinnedTab[]>([])
  const [loading, setLoading] = useState(true)
  const [invalidIds, setInvalidIds] = useState<Set<string>>(new Set())
  const tabsRef = useRef<PinnedTab[]>([])
  tabsRef.current = tabs

  // 启动时加载
  useEffect(() => {
    let alive = true
    void window.aura.pinned.list().then((res) => {
      if (!alive) return
      if (res.ok) setTabs(res.data.tabs)
      setLoading(false)
    })
    return () => {
      alive = false
    }
  }, [])

  // 启动后静默校验一次路径有效性，提前把失效标签标灰
  useEffect(() => {
    if (loading || tabs.length === 0) return
    let alive = true
    void window.aura.pinned.validate([]).then((res) => {
      if (!alive || !res.ok) return
      const bad = new Set<string>()
      for (const [id, valid] of Object.entries(res.data)) {
        if (!valid) bad.add(id)
      }
      setInvalidIds(bad)
    })
    return () => {
      alive = false
    }
  }, [loading, tabs.length])

  const activePin = useMemo(() => {
    if (!currentPath) return null
    const key = normPath(currentPath)
    return tabs.find((t) => normPath(t.path) === key) ?? null
  }, [tabs, currentPath])

  const add = useCallback(
    async (payload: { path: string; alias?: string; color?: string }) => {
      const res = await window.aura.pinned.add(payload)
      if (!res.ok) return { ok: false, duplicated: false, error: res.error }
      setTabs(res.data.file.tabs)
      if (!res.data.duplicated) {
        setInvalidIds((prev) => {
          const next = new Set(prev)
          next.delete(res.data.tab.id)
          return next
        })
      }
      return { ok: true, duplicated: res.data.duplicated }
    },
    [],
  )

  const update = useCallback(async (payload: { id: string; alias?: string; color?: string }) => {
    const res = await window.aura.pinned.update(payload)
    if (!res.ok) return false
    setTabs(res.data.tabs)
    return true
  }, [])

  const remove = useCallback(async (id: string) => {
    const res = await window.aura.pinned.remove(id)
    if (!res.ok) return false
    setTabs(res.data.tabs)
    setInvalidIds((prev) => {
      const next = new Set(prev)
      next.delete(id)
      return next
    })
    return true
  }, [])

  const reorder = useCallback(async (ids: string[]) => {
    const res = await window.aura.pinned.reorder(ids)
    if (!res.ok) return false
    setTabs(res.data.tabs)
    return true
  }, [])

  /** 左移 / 右移一位 */
  const move = useCallback(
    async (id: string, dir: 'left' | 'right') => {
      const list = [...tabsRef.current].sort((a, b) => a.order - b.order)
      const idx = list.findIndex((t) => t.id === id)
      if (idx < 0) return false
      const target = dir === 'left' ? idx - 1 : idx + 1
      if (target < 0 || target >= list.length) return false

      const swapped = [...list]
      const tmp = swapped[idx]
      swapped[idx] = swapped[target]
      swapped[target] = tmp

      // 乐观更新，UI 立即响应
      setTabs(swapped.map((t, i) => ({ ...t, order: i })))
      const ok = await reorder(swapped.map((t) => t.id))
      if (!ok) {
        // 失败回滚
        setTabs(list)
      }
      return ok
    },
    [reorder],
  )

  const validate = useCallback(async (id: string) => {
    const res = await window.aura.pinned.validate([id])
    if (!res.ok) return false
    const valid = res.data[id] ?? false
    setInvalidIds((prev) => {
      const next = new Set(prev)
      if (valid) next.delete(id)
      else next.add(id)
      return next
    })
    return valid
  }, [])

  const markInvalid = useCallback((id: string) => {
    setInvalidIds((prev) => new Set(prev).add(id))
  }, [])

  const clearInvalid = useCallback((id: string) => {
    setInvalidIds((prev) => {
      const next = new Set(prev)
      next.delete(id)
      return next
    })
  }, [])

  return {
    tabs,
    loading,
    activePin,
    invalidIds,
    add,
    update,
    remove,
    move,
    reorder,
    validate,
    markInvalid,
    clearInvalid,
  }
}