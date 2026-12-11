import { useCallback, useMemo, useRef, useState } from 'react'
import type { FileEntry } from '../types/ipc'
import type { SortDirection, SortField } from '../types/models'
import { parentPath } from '../lib/format'

/** 单个标签页的状态 */
export interface TabState {
  id: string
  /** 当前路径，'' 表示「此电脑」虚拟视图 */
  path: string
  /** 访问历史栈 */
  history: string[]
  historyIndex: number
  entries: FileEntry[]
  loading: boolean
  /** 错误信息，非空时主内容区显示错误态 */
  error: string | null
  search: string
  sortField: SortField
  sortDirection: SortDirection
  selected: Set<string>
  /** 正在重命名的条目路径 */
  renamingPath: string | null
}
let tabSeq = 0
function nextTabId(): string {
  tabSeq += 1
  return `tab_${Date.now()}_${tabSeq}`
}

function createTab(path = ''): TabState {
  return {
    id: nextTabId(),
    path,
    history: [path],
    historyIndex: 0,
    entries: [],
    loading: false,
    error: null,
    search: '',
    sortField: 'name',
    sortDirection: 'asc',
    selected: new Set<string>(),
    renamingPath: null,
  }
}

/** 排序：文件夹永远优先，其余按字段比较 */
export function sortEntries(
  entries: FileEntry[],
  field: SortField,
  dir: SortDirection,
): FileEntry[] {
  const factor = dir === 'asc' ? 1 : -1
  const collator = new Intl.Collator('zh-CN', { numeric: true, sensitivity: 'base' })

  return [...entries].sort((a, b) => {
    if (a.isDirectory !== b.isDirectory) return a.isDirectory ? -1 : 1
    let diff = 0
    switch (field) {
      case 'name':
        diff = collator.compare(a.name, b.name)
        break
      case 'modifiedAt':
        diff = a.modifiedAt - b.modifiedAt
        break
      case 'size':
        diff = a.size - b.size
        break
      case 'type': {
        const ta = a.isDirectory ? '' : a.ext
        const tb = b.isDirectory ? '' : b.ext
        diff = collator.compare(ta, tb) || collator.compare(a.name, b.name)
        break
      }
    }
    return diff * factor
  })
}

export interface BrowserApi {
  tabs: TabState[]
  activeId: string
  active: TabState
  /** 排序并过滤后的可见条目 */
  visibleEntries: FileEntry[]
  selectedEntries: FileEntry[]
  canGoBack: boolean
  canGoForward: boolean
  canGoUp: boolean
  openTab: (path?: string) => void
  closeTab: (id: string) => void
  activateTab: (id: string) => void
  /** 返回 false 表示目录不可读（不存在/无权限），调用方可据此提示 */
  navigate: (path: string, opts?: { replace?: boolean }) => Promise<boolean>
  goBack: () => void
  goForward: () => void
  goUp: () => void
  refresh: () => Promise<void>
  setSearch: (v: string) => void
  setSort: (field: SortField) => void
  toggleSortDirection: () => void
  select: (path: string, mode: 'single' | 'toggle' | 'range') => void
  selectAll: () => void
  clearSelection: () => void
  setRenaming: (path: string | null) => void
  patchActive: (patch: Partial<TabState>) => void
  /** 文件操作后重新加载当前目录 */
  reload: () => Promise<void>
  /** 使某个目录的 SWR 缓存失效（拖拽移动进该目录后调用） */
  invalidateDir: (path: string) => void
}

export function useBrowser(showHidden = false): BrowserApi {
  const [tabs, setTabs] = useState<TabState[]>(() => [createTab('')])
  const [activeId, setActiveId] = useState<string>(() => '')
  const tabsRef = useRef(tabs)
  tabsRef.current = tabs

  // 首个 tab 的 id 在初始化后回填
  const resolvedActiveId = activeId || tabs[0]?.id || ''
  const active = tabs.find((t) => t.id === resolvedActiveId) ?? tabs[0]

  const patchTab = useCallback((id: string, patch: Partial<TabState> | ((t: TabState) => Partial<TabState>)) => {
    setTabs((prev) =>
      prev.map((t) => {
        if (t.id !== id) return t
        const delta = typeof patch === 'function' ? patch(t) : patch
        return { ...t, ...delta }
      }),
    )
  }, [])

  const patchActive = useCallback(
    (patch: Partial<TabState>) => {
      patchTab(resolvedActiveId, patch)
    },
    [patchTab, resolvedActiveId],
  )

  /**
   * 目录列表 SWR 缓存（BUG-014）。
   * 最近 15 个目录的条目常驻内存：切回曾经打开过的文件夹时
   * **立即用缓存渲染（不出现「正在读取…」）**，同时在后台静默刷新。
   */
  const dirCacheRef = useRef<Map<string, FileEntry[]>>(new Map())
  const CACHE_MAX = 15

  const readCache = useCallback((target: string): FileEntry[] | null => {
    const key = target.toLowerCase()
    const hit = dirCacheRef.current.get(key)
    if (!hit) return null
    // LRU：命中后挪到队尾
    dirCacheRef.current.delete(key)
    dirCacheRef.current.set(key, hit)
    return hit
  }, [])

  /** 目录扫描版本号：快速切换目录时立即作废上一次未完成的扫描（BUG-031） */
  const readSeqRef = useRef<Map<string, number>>(new Map())
  /** 每个标签上一次真正加载的目录，用于判断是否为「切换文件夹」 */
  const loadedPathRef = useRef<Map<string, string>>(new Map())

  const writeCache = useCallback((target: string, entries: FileEntry[]) => {
    const key = target.toLowerCase()
    dirCacheRef.current.delete(key)
    dirCacheRef.current.set(key, entries)
    if (dirCacheRef.current.size > CACHE_MAX) {
      const oldest = dirCacheRef.current.keys().next().value
      if (oldest) dirCacheRef.current.delete(oldest)
    }
  }, [])

  /** 读取目录并写入该标签页（SWR：先缓存后网络）。返回是否读取成功 */
  const loadPath = useCallback(
    async (tabId: string, target: string): Promise<boolean> => {
      const previousSeq = readSeqRef.current.get(tabId)
      if (previousSeq !== undefined) {
        void window.aura.fs.cancelReadDir(previousSeq)
      }
      const seq = (previousSeq ?? 0) + 1
      readSeqRef.current.set(tabId, seq)

      // 切换目录立即清空上一目录尚未执行的缩略图任务，绝不积压（BUG-031）
      if (loadedPathRef.current.get(tabId) !== target) {
        loadedPathRef.current.set(tabId, target)
        void window.aura.fs.clearThumbnailQueue()
      }

      if (!target) {
        // 「此电脑」虚拟视图：不列文件，由 UI 渲染盘符网格
        patchTab(tabId, { entries: [], loading: false, error: null, search: '', selected: new Set() })
        return true
      }

      const cached = readCache(target)
      if (cached) {
        // 命中缓存：0ms 出内容，且不进入 loading 态（不闪白屏）
        patchTab(tabId, { entries: cached, loading: false, error: null, search: '', selected: new Set() })
      } else {
        patchTab(tabId, { loading: true, error: null, search: '', selected: new Set() })
      }

      const res = await window.aura.fs.readDir(target, seq)
      // 扫描期间用户又切了目录：旧结果一律丢弃，不写回任何标签
      if (readSeqRef.current.get(tabId) !== seq) return false
      if (!res.ok) {
        // 有缓存时容忍失败，保留上次内容，避免"读不到就白屏"
        if (!cached) patchTab(tabId, { entries: [], loading: false, error: res.error || '读取失败' })
        else patchTab(tabId, { loading: false })
        return false
      }

      writeCache(target, res.data)
      patchTab(tabId, { entries: res.data, loading: false, error: null })
      return true
    },
    [patchTab, readCache, writeCache],
  )

  /** 导航到指定路径（写入历史栈）。返回 false 表示目录读取失败（含不存在） */
  const navigate = useCallback(
    async (target: string, opts?: { replace?: boolean }): Promise<boolean> => {
      const tabId = resolvedActiveId
      const tab = tabsRef.current.find((t) => t.id === tabId)
      if (!tab) return false

      let history = tab.history
      let historyIndex = tab.historyIndex

      if (opts?.replace) {
        history = [...history.slice(0, historyIndex), target]
      } else if (tab.path === target) {
        // 同路径视为刷新，不新增历史
        await loadPath(tabId, target)
        patchTab(tabId, { path: target })
        return true
      } else {
        // 丢弃前进分支
        history = [...history.slice(0, historyIndex + 1), target]
        historyIndex = history.length - 1
      }

      patchTab(tabId, { path: target, history, historyIndex })
      return loadPath(tabId, target)
    },
    [resolvedActiveId, loadPath, patchTab],
  )

  const goBack = useCallback(() => {
    const tab = tabsRef.current.find((t) => t.id === resolvedActiveId)
    if (!tab || tab.historyIndex <= 0) return
    const idx = tab.historyIndex - 1
    const target = tab.history[idx]
    patchTab(tab.id, { historyIndex: idx, path: target })
    void loadPath(tab.id, target)
  }, [resolvedActiveId, loadPath, patchTab])

  const goForward = useCallback(() => {
    const tab = tabsRef.current.find((t) => t.id === resolvedActiveId)
    if (!tab || tab.historyIndex >= tab.history.length - 1) return
    const idx = tab.historyIndex + 1
    const target = tab.history[idx]
    patchTab(tab.id, { historyIndex: idx, path: target })
    void loadPath(tab.id, target)
  }, [resolvedActiveId, loadPath, patchTab])

  const goUp = useCallback(() => {
    const tab = tabsRef.current.find((t) => t.id === resolvedActiveId)
    if (!tab || !tab.path) return
    void navigate(parentPath(tab.path))
  }, [resolvedActiveId, navigate])

  /** 使某个目录缓存失效（不影响当前视图） */
  const invalidateDir = useCallback((target: string) => {
    if (!target) return
    dirCacheRef.current.delete(target.toLowerCase())
  }, [])

  /** 文件操作后重新加载当前目录（强制绕过缓存，保证删/改后不显示旧数据） */
  const refresh = useCallback(async () => {
    const tab = tabsRef.current.find((t) => t.id === resolvedActiveId)
    if (!tab) return
    dirCacheRef.current.delete(tab.path.toLowerCase())
    await loadPath(tab.id, tab.path)
  }, [resolvedActiveId, loadPath])

  const openTab = useCallback(
    (target = '') => {
      const tab = createTab(target)
      setTabs((prev) => [...prev, tab])
      setActiveId(tab.id)
      if (target) void loadPath(tab.id, target)
    },
    [loadPath],
  )

  const closeTab = useCallback((id: string) => {
    setTabs((prev) => {
      if (prev.length <= 1) return prev // 至少保留一个标签页
      const idx = prev.findIndex((t) => t.id === id)
      const next = prev.filter((t) => t.id !== id)
      setActiveId((cur) => {
        if (cur !== id) return cur
        // 关闭激活页后，优先激活右侧邻居，否则左侧
        return next[Math.min(idx, next.length - 1)]?.id ?? next[0].id
      })
      return next
    })
  }, [])

  const activateTab = useCallback((id: string) => setActiveId(id), [])

  const setSearch = useCallback((v: string) => patchActive({ search: v }), [patchActive])

  const setSort = useCallback(
    (field: SortField) => {
      const tab = tabsRef.current.find((t) => t.id === resolvedActiveId)
      if (!tab) return
      if (tab.sortField === field) {
        patchActive({ sortDirection: tab.sortDirection === 'asc' ? 'desc' : 'asc' })
      } else {
        patchActive({ sortField: field, sortDirection: 'asc' })
      }
    },
    [resolvedActiveId, patchActive],
  )

  const toggleSortDirection = useCallback(() => {
    const tab = tabsRef.current.find((t) => t.id === resolvedActiveId)
    if (!tab) return
    patchActive({ sortDirection: tab.sortDirection === 'asc' ? 'desc' : 'asc' })
  }, [resolvedActiveId, patchActive])


  const select = useCallback(
    (path: string, mode: 'single' | 'toggle' | 'range') => {
      const tab = tabsRef.current.find((t) => t.id === resolvedActiveId)
      if (!tab) return

      if (mode === 'single') {
        patchActive({ selected: new Set([path]) })
      } else if (mode === 'toggle') {
        const next = new Set(tab.selected)
        if (next.has(path)) next.delete(path)
        else next.add(path)
        patchActive({ selected: next })
      } else {
        // range：从未选状态开始，M2 简化为追加
        const next = new Set(tab.selected)
        next.add(path)
        patchActive({ selected: next })
      }
    },
    [resolvedActiveId, patchActive],
  )

  const selectAll = useCallback(() => {
    const tab = tabsRef.current.find((t) => t.id === resolvedActiveId)
    if (!tab) return
    patchActive({ selected: new Set(tab.entries.map((e) => e.path)) })
  }, [resolvedActiveId, patchActive])

  const clearSelection = useCallback(() => patchActive({ selected: new Set() }), [patchActive])

  const setRenaming = useCallback((path: string | null) => patchActive({ renamingPath: path }), [patchActive])

  const reload = useCallback(async () => {
    const tab = tabsRef.current.find((t) => t.id === resolvedActiveId)
    if (!tab) return
    await loadPath(tab.id, tab.path)
  }, [resolvedActiveId, loadPath])

  // 排序 + 隐藏文件过滤 + 搜索过滤
  const visibleEntries = useMemo(() => {
    if (!active) return []
    let list = active.entries
    if (!showHidden) list = list.filter((e) => !e.isHidden)
    const q = active.search.trim().toLowerCase()
    if (q) list = list.filter((e) => e.name.toLowerCase().includes(q))
    return sortEntries(list, active.sortField, active.sortDirection)
  }, [active, showHidden])

  const selectedEntries = useMemo(() => {
    if (!active) return []
    return active.entries.filter((e) => active.selected.has(e.path))
  }, [active])

  return {
    tabs,
    activeId: resolvedActiveId,
    active,
    visibleEntries,
    selectedEntries,
    canGoBack: !!active && active.historyIndex > 0,
    canGoForward: !!active && active.historyIndex < active.history.length - 1,
    canGoUp: !!active && !!active.path,
    openTab,
    closeTab,
    activateTab,
    navigate,
    goBack,
    goForward,
    goUp,
    refresh,
    invalidateDir,
    setSearch,
    setSort,
    toggleSortDirection,
    select,
    selectAll,
    clearSelection,
    setRenaming,
    patchActive,
    reload,
  }
}