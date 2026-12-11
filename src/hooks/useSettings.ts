import { useCallback, useEffect, useRef, useState } from 'react'
import {
  clampIconSize,
  DEFAULT_SETTINGS,
  SIDEBAR_MAX_WIDTH,
  SIDEBAR_MIN_WIDTH,
  type AppSettings,
  type ViewMode,
} from '../types/models'

const STORE_KEY = 'settings'

/**
 * 应用设置持久化（data/settings.json）。
 * 只把「用户显式选择」的项写盘，读取时与默认值合并，保证旧版本配置可平滑升级。
 */
export function useSettings() {
  const [settings, setSettings] = useState<AppSettings>(DEFAULT_SETTINGS)
  const [ready, setReady] = useState(false)
  const settingsRef = useRef(settings)
  settingsRef.current = settings
  /**
   * 是否已从磁盘加载完成。
   * 卸载清理必须检查它：React StrictMode 会「挂载→卸载→再挂载」，
   * 若在加载完成前用默认值回写，会把用户保存的设置直接清空（v1.1.0 实测踩到）。
   */
  const loadedRef = useRef(false)

  useEffect(() => {
    let alive = true
    void window.aura.store.read(STORE_KEY).then((res) => {
      if (!alive) return
      const saved = (res.ok ? res.data : null) as Partial<AppSettings> | null
      if (saved && typeof saved === 'object') {
        setSettings({
          ...DEFAULT_SETTINGS,
          ...saved,
          version: DEFAULT_SETTINGS.version,
          // 容错：非法值回退默认
          sidebarWidth: clampSidebar(saved.sidebarWidth ?? DEFAULT_SETTINGS.sidebarWidth!),
          iconSize: clampIconSize(saved.iconSize ?? DEFAULT_SETTINGS.iconSize!),
        })
      }
      loadedRef.current = true
      setReady(true)
    })
    return () => {
      alive = false
    }
  }, [])

  /** 写盘（防抖：拖拽调宽/滚轮缩放时避免高频 IPC） */
  const saveTimer = useRef<number | null>(null)
  const flush = useCallback((next: AppSettings, delay = 200) => {
    if (saveTimer.current !== null) window.clearTimeout(saveTimer.current)
    saveTimer.current = window.setTimeout(() => {
      void window.aura.store.write(STORE_KEY, next)
    }, delay)
  }, [])

  const patch = useCallback(
    (delta: Partial<AppSettings>, delay = 200) => {
      setSettings((prev) => {
        const next = { ...prev, ...delta }
        flush(next, delay)
        return next
      })
    },
    [flush],
  )

  const setViewMode = useCallback((viewMode: ViewMode) => patch({ viewMode }), [patch])

  /** Ctrl+滚轮缩放：只改 iconSize，落盘 300ms 防抖（BUG-023） */
  const setIconSize = useCallback(
    (iconSize: number) => {
      const size = clampIconSize(iconSize)
      patch({ iconSize: size }, 300)
      return size
    },
    [patch],
  )
  const setSidebarWidth = useCallback(
    (w: number) => patch({ sidebarWidth: clampSidebar(w) }),
    [patch],
  )
  const toggleSidebar = useCallback(
    () => patch({ sidebarVisible: !settingsRef.current.sidebarVisible }),
    [patch],
  )
  const toggleTagsBar = useCallback(
    () => patch({ tagsBarVisible: !settingsRef.current.tagsBarVisible }),
    [patch],
  )

  // 卸载前确保最后一次改动落盘（未加载完成时绝不回写，避免覆盖用户配置）
  useEffect(
    () => () => {
      if (!loadedRef.current) return
      if (saveTimer.current !== null) window.clearTimeout(saveTimer.current)
      void window.aura.store.write(STORE_KEY, settingsRef.current)
    },
    [],
  )

  return { settings, ready, patch, setViewMode, setIconSize, setSidebarWidth, toggleSidebar, toggleTagsBar }
}

export function clampSidebar(w: number): number {
  if (!Number.isFinite(w)) return DEFAULT_SETTINGS.sidebarWidth!
  return Math.round(Math.max(SIDEBAR_MIN_WIDTH, Math.min(SIDEBAR_MAX_WIDTH, w)))
}
