import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  Copy,
  FolderOpen,
  Pencil,
  Scissors,
  Trash2,
  ClipboardPaste,
  FolderSearch,
  Pin,
  Palette,
  ArrowLeft,
  ArrowRight,
  PinOff,
} from 'lucide-react'
import type { DriveInfo, FileEntry, KnownFolder } from './types/ipc'
import type { PinnedTab, SortField } from './types/models'
import { useBrowser } from './hooks/useBrowser'
import { useFileActions } from './hooks/useFileActions'
import { usePinnedTabs } from './hooks/usePinnedTabs'
import TitleBar from './components/TitleBar'
import Sidebar from './components/Sidebar'
import NavigationBar from './components/NavigationBar'
import Toolbar from './components/Toolbar'
import FileList from './components/FileList'
import ThisPCView from './components/ThisPCView'
import StatusBar from './components/StatusBar'
import ContextMenu, { type ContextMenuState, type MenuItem } from './components/ContextMenu'
import ConfirmDialog, { type ConfirmState } from './components/ConfirmDialog'
import ToastStack from './components/ToastStack'
import PinDialog, { type PinDialogState } from './components/PinDialog'
import QuickTagsBar from './components/QuickTagsBar'
import SidebarResizer from './components/SidebarResizer'
import { useSettings } from './hooks/useSettings'
import CollageDialog, { pickCollageImages } from './features/collage/CollageDialog'
import ToolboxPanel from './features/toolbox/ToolboxPanel'
import BatchRenameDialog from './features/toolbox/BatchRenameDialog'
import { type ToolDef, type ToolRunContext, getTool } from './features/toolbox/tool-registry'
import { useToolbox } from './features/toolbox/useToolbox'
import { isInside, normalizeDir, samePath } from './lib/drag-session'
import { useDragOut } from './hooks/useDragOut'
import {
  ICON_SIZE_MIN,
  ICON_SIZE_STEP,
  clampIconSize,
  presetForSize,
  sizeForPreset,
  type ViewMode,
} from './types/models'

/**
 * 应用壳（M3）：Win11 Fluent 布局 + 自定义常驻文件夹标签
 * 标题栏(常驻标签 | 临时标签页) / 导航栏 / 工具栏 / [左侧栏 + 文件区] / 状态栏
 */
export default function App() {
  /** 隐藏文件显示开关（持久化在工具箱设置里） */
  const [showHidden, setShowHidden] = useState(false)
  const toolbox = useToolbox()

  const browser = useBrowser(showHidden)
  const actions = useFileActions()
  const { settings, setViewMode, setIconSize, patch: patchSettings, toggleSidebar, toggleTagsBar } =
    useSettings()
  /** 拖拽中的临时宽度（松手才落盘） */
  const [liveSidebarWidth, setLiveSidebarWidth] = useState<number | null>(null)

  /** 当前视图模式与连续图标尺寸（持久化在 settings，v1.2.1） */
  const viewMode: ViewMode = settings.viewMode ?? 'large'
  const iconSize = settings.iconSize ?? 116

  /**
   * 缩放状态镜像：同一帧内可能连续收到多个 wheel 事件，
   * 若从闭包读 iconSize，多个事件会全部基于旧值计算（等于只生效一次）。
   * 用 ref 立即写回，保证连续缩放真正累积。
   */
  const zoomRef = useRef<{ size: number; mode: ViewMode }>({ size: iconSize, mode: viewMode })
  zoomRef.current.size = iconSize
  zoomRef.current.mode = viewMode

  /** 「查看」菜单点档位：图标档同时更新 iconSize，details 保留上次尺寸 */
  const changeViewMode = useCallback(
    (mode: ViewMode) => {
      if (mode === 'details') {
        setViewMode('details')
        return
      }
      const size = sizeForPreset(mode)
      zoomRef.current = { size, mode }
      setIconSize(size)
      setViewMode(mode)
    },
    [setViewMode, setIconSize],
  )

  /**
   * Ctrl+滚轮无级缩放（BUG-023）。
   * - details 态向上滚 → 无缝切入小图标视图
   * - 图标态缩到下限继续向下滚 → 无缝切回详细信息
   */
  const handleCtrlWheel = useCallback(
    (direction: 1 | -1) => {
      const cur = zoomRef.current

      if (cur.mode === 'details') {
        if (direction === 1) {
          const size = sizeForPreset('small')
          const mode = presetForSize(size)
          zoomRef.current = { size, mode }
          setIconSize(size)
          setViewMode(mode)
        }
        return
      }

      const raw = cur.size + direction * ICON_SIZE_STEP
      if (raw < ICON_SIZE_MIN && direction === -1) {
        zoomRef.current = { size: ICON_SIZE_MIN, mode: 'details' }
        setIconSize(ICON_SIZE_MIN)
        setViewMode('details')
        return
      }

      const size = clampIconSize(raw)
      const mode = presetForSize(size)
      zoomRef.current = { size, mode }
      setIconSize(size)
      setViewMode(mode)
    },
    [setIconSize, setViewMode],
  )

  /** 滚轮处理函数最新引用（避免每次尺寸变化都重绑监听） */
  const ctrlWheelRef = useRef(handleCtrlWheel)
  ctrlWheelRef.current = handleCtrlWheel

  /**
   * 把 Ctrl+滚轮监听绑到主内容区（BUG-023）。
   * 必须 passive:false 才能 preventDefault，阻止 Chromium 整页视觉缩放。
   * 用回调 ref 而非 useEffect：加载态/空态会替换根节点，只有回调 ref 能重新绑定。
   */
  const wheelCleanupRef = useRef<(() => void) | null>(null)
  const attachMain = useCallback((node: HTMLDivElement | null) => {
    wheelCleanupRef.current?.()
    wheelCleanupRef.current = null
    if (!node) return
    const onWheel = (e: WheelEvent) => {
      if (!e.ctrlKey) return
      e.preventDefault()
      e.stopPropagation()
      if (e.deltaY === 0) return
      ctrlWheelRef.current(e.deltaY < 0 ? 1 : -1)
    }
    node.addEventListener('wheel', onWheel, { passive: false })
    wheelCleanupRef.current = () => node.removeEventListener('wheel', onWheel)
  }, [])


  const [knownFolders, setKnownFolders] = useState<KnownFolder[]>([])
  const [drives, setDrives] = useState<DriveInfo[]>([])
  const [menu, setMenu] = useState<ContextMenuState | null>(null)
  const [confirm, setConfirm] = useState<ConfirmState | null>(null)
  const [pinDialog, setPinDialog] = useState<PinDialogState | null>(null)
  /** 拼图弹窗开关 */
  const [collageOpen, setCollageOpen] = useState(false)
  /** 批量重命名弹窗 */
  const [renameOpen, setRenameOpen] = useState(false)
  /** 工具箱抽屉 */
  const [toolboxOpen, setToolboxOpen] = useState(false)
  /** 拖拽排序状态 */
  const [pinDragId, setPinDragId] = useState<string | null>(null)
  const [pinDragOverId, setPinDragOverId] = useState<string | null>(null)
  /** 当前右键菜单的点击分发函数（ref 避免每次渲染重建闭包） */
  const menuHandlerRef = useRef<(id: string) => void>(() => {})

  const { active, visibleEntries, selectedEntries } = browser
  const pinned = usePinnedTabs(active?.path ?? '')

  // 初始化：读取常用位置与盘符；默认进入桌面（若存在）
  useEffect(() => {
    let alive = true
    void Promise.all([window.aura.fs.listKnownFolders(), window.aura.fs.listDrives()]).then(
      ([foldersRes, drivesRes]) => {
        if (!alive) return
        if (foldersRes.ok) setKnownFolders(foldersRes.data)
        if (drivesRes.ok) setDrives(drivesRes.data)

        // 首个标签页初始为空路径，自动导航到桌面
        if (foldersRes.ok) {
          const desktop = foldersRes.data.find((f) => f.key === 'desktop')
          if (desktop) void browser.navigate(desktop.path, { replace: true })
        }
      },
    )
    return () => {
      alive = false
    }
    // 仅在挂载时执行一次
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const totalSize = useMemo(
    () => active.entries.reduce((sum, e) => (e.isDirectory ? sum : sum + e.size), 0),
    [active.entries],
  )

  /** 打开条目：文件夹导航，文件交给系统 */
  const handleOpen = useCallback(
    (entry: { isDirectory: boolean; path: string }) => {
      if (entry.isDirectory) void browser.navigate(entry.path)
      else void actions.open(entry as never)
    },
    [browser, actions],
  )

  /** 重命名提交 */
  const handleRenameCommit = useCallback(
    async (entry: FileEntry, name: string) => {
      browser.setRenaming(null)
      if (name === entry.name) return
      const ok = await actions.rename(entry, name)
      if (ok) await browser.reload()
    },
    [browser, actions],
  )

  /** 删除（走确认框 → 回收站） */
  const requestDelete = useCallback(() => {
    const targets = selectedEntries
    if (!targets.length) return
    const preview =
      targets.length === 1
        ? `「${targets[0].name}」`
        : `选中的 ${targets.length} 个项目`

    setConfirm({
      title: '确认删除',
      message: `${preview}将被移至回收站，可在系统回收站中还原。`,
      confirmLabel: '移至回收站',
      danger: true,
      onConfirm: () => {
        void actions.trash(targets.map((t) => t.path)).then((ok) => {
          if (ok) {
            browser.clearSelection()
            void browser.reload()
          }
        })
      },
    })
  }, [selectedEntries, actions, browser])

  /** 新建文件夹并进入重命名态 */
  const handleNewFolder = useCallback(async () => {
    const created = await actions.createFolder(active.path)
    if (!created) return
    await browser.reload()
    browser.setRenaming(created)
  }, [actions, active.path, browser])

  /** 打开常驻标签：校验路径 → 有效则导航，失效则友好提示 */
  /* ---------------- 拖拽体系（v1.3.0 / BUG-025） ---------------- */

  /** 把路径列表移入/复制到目标目录，带前置校验与结果提示 */
  const moveOrCopy = useCallback(
    async (paths: string[], targetDir: string, copy: boolean) => {
      // 注意：不能用简单的去尾斜杠 —— 'D:\' 会退化成 'D:'，在 Node 里表示"当前盘当前目录"
      const dir = normalizeDir(targetDir)
      const list = paths.filter((p) => !samePath(p, dir))
      if (list.length === 0) {
        actions.toast('info', '源目录与目标目录相同，无需移动')
        return
      }

      // 父文件夹拖进自己的子文件夹 → 静默拦截（主进程也会兜底拒绝）
      const bad = list.filter((p) => isInside(dir, p))
      if (bad.length > 0) {
        actions.toast('info', '不能把文件夹移动到它自己的子文件夹里')
        return
      }

      // 目标是当前目录时，等同"原地不动"
      if (samePath(dir, active.path)) {
        actions.toast('info', '已经在当前文件夹里了')
        return
      }

      const res = copy
        ? await window.aura.fs.copy(list, dir)
        : await window.aura.fs.move(list, dir)

      if (!res.ok) {
        actions.toast('error', `操作失败：${res.error ?? '未知错误'}`)
        return
      }
      // IPC 成功 ≠ 操作成功：transfer 会逐条失败并回传 failed[]（BUG-025 兜底）
      const inner = res.data as { ok?: boolean; failed?: { reason?: string }[] } | undefined
      if (inner && inner.ok === false) {
        const reason = inner.failed?.[0]?.reason ?? '未知原因'
        actions.toast('error', `操作失败：${reason}`)
        return
      }

      const verb = copy ? '复制' : '移动'
      actions.toast('success', `已${verb} ${list.length} 项到「${dir.split('\\').pop() || dir}」`)
      browser.clearSelection()
      browser.invalidateDir(dir)
      await browser.reload()
    },
    [actions, active.path, browser],
  )

  /** 外部文件拖入（Windows 资源管理器 / 微信 / 桌面）→ 复制到目标目录 */
  const dropExternalFiles = useCallback(
    async (files: File[], dir: string | null) => {
      const target = dir ?? active.path
      if (!target) {
        actions.toast('error', '请先打开一个文件夹')
        return
      }
      const paths = files.map((f) => window.aura.fs.pathForFile(f)).filter((p): p is string => !!p)
      if (paths.length === 0) {
        actions.toast('error', '无法读取拖入文件的路径')
        return
      }
      const res = await window.aura.fs.copy(paths, target)
      if (!res.ok) {
        actions.toast('error', `复制失败：${res.error ?? '未知错误'}`)
        return
      }
      actions.toast('success', `已从外部复制 ${paths.length} 项到「${target.split('\\').pop() || target}」`)
      browser.invalidateDir(target)
      await browser.reload()
    },
    [actions, active.path, browser],
  )

  /** 拖出到外部程序（PS / AI / 微信 / 桌面）：越过窗口边界才触发 */
  const handleDragOut = useCallback(
    (paths: string[]) => {
      void window.aura.fs.startDrag(paths).then((res) => {
        if (!res.ok) actions.toast('error', `拖出失败：${res.error ?? '未知错误'}`)
      })
    },
    [actions],
  )
  useDragOut(handleDragOut)

  /**
   * 整窗兜底：阻止 Chromium 默认「用浏览器打开拖入文件」，
   * 避免用户落在状态栏/工具栏等非投放区时窗口被导航走。
   */
  useEffect(() => {
    const prevent = (e: DragEvent) => {
      if (e.dataTransfer?.types?.includes('Files')) e.preventDefault()
    }
    const onDrop = (e: DragEvent) => {
      if (e.dataTransfer?.types?.includes('Files')) e.preventDefault()
    }
    window.addEventListener('dragover', prevent)
    window.addEventListener('drop', onDrop)
    return () => {
      window.removeEventListener('dragover', prevent)
      window.removeEventListener('drop', onDrop)
    }
  }, [])

  /** 文件夹拖到快捷标签栏空白处 → 固定为新标签（v1.3.1：明确成功/失败反馈） */
  const pinFoldersFromDrop = useCallback(
    async (paths: string[]) => {
      let added = 0
      let duplicated = 0
      let lastError = ''
      const addedAliases: string[] = []

      for (const p of paths) {
        const alias = p.replace(/[\\/]+$/, '').split('\\').filter(Boolean).pop() ?? p
        const res = await pinned.add({ path: p, alias, color: 'blue' })
        if (!res.ok) {
          lastError = res.error ?? '未知错误'
          continue
        }
        if (res.duplicated) duplicated += 1
        else {
          added += 1
          addedAliases.push(alias)
        }
      }

      // 单个标签：直接报名字，符合「已固定快捷标签：XXX」
      if (paths.length === 1) {
        if (added === 1) {
          actions.toast('success', `已固定快捷标签：${addedAliases[0]}`)
        } else if (duplicated === 1) {
          actions.toast('info', '该文件夹已经是快捷标签了')
        } else {
          actions.toast('error', `固定失败：${lastError || '未知错误'}`)
        }
        return
      }

      if (added > 0) actions.toast('success', `已固定 ${added} 个快捷标签`)
      if (duplicated > 0) actions.toast('info', `${duplicated} 个文件夹已经是快捷标签`)
      if (added === 0 && duplicated === 0) {
        actions.toast('error', `固定失败：${lastError || '未知错误'}`)
      }
    },
    [pinned, actions],
  )

  /** 非文件夹拖到标签栏 → 明确禁止反馈 */
  const rejectPinFromDrop = useCallback(() => {
    actions.toast('info', '只有文件夹才能固定为快捷标签')
  }, [actions])

  /**
   * 打开常驻标签（BUG-014 优化）。
   * 不再先发一次独立的 validate IPC，直接读目录；
   * 读取失败才判定为失效并弹提示，省掉一次串行往返。
   */
  const openPinned = useCallback(
    async (tab: PinnedTab, newTab: boolean) => {
      if (newTab) {
        browser.openTab(tab.path)
        return
      }

      const ok = await browser.navigate(tab.path)
      if (ok) return

      setConfirm({
        title: '该文件夹不存在或已移动',
        message: `「${tab.alias}」指向的文件夹已不可访问（可能被删除、移动，或所在磁盘/U 盘已拔出）。\n\n路径：${tab.path}`,
        confirmLabel: '移除该标签',
        danger: true,
        onConfirm: () => {
          void pinned.remove(tab.id).then((removed) => {
            if (removed) actions.toast('success', `已移除标签「${tab.alias}」`)
          })
        },
      })
    },
    [pinned, browser, actions],
  )

  /** 打开「钉为常驻标签」浮窗（已固定时进入编辑） */
  const openPinDialog = useCallback(
    (targetPath?: string, editTab?: PinnedTab) => {
      if (editTab) {
        setPinDialog({
          path: editTab.path,
          defaultAlias: editTab.alias,
          editId: editTab.id,
          initialAlias: editTab.alias,
          initialColor: editTab.color,
          onSave: (alias, color) => {
            void pinned.update({ id: editTab.id, alias, color }).then((ok) => {
              if (ok) actions.toast('success', `已更新标签「${alias}」`)
              else actions.toast('error', '更新标签失败')
            })
          },
        })
        return
      }

      const p = targetPath ?? active.path
      if (!p) {
        actions.toast('error', '请先打开一个文件夹')
        return
      }
      const defaultAlias = p.replace(/[\\/]+$/, '').split('\\').filter(Boolean).pop() ?? p

      setPinDialog({
        path: p,
        defaultAlias,
        onSave: (alias, color) => {
          void pinned.add({ path: p, alias, color }).then((res) => {
            if (!res.ok) {
              actions.toast('error', `固定失败：${res.error ?? '未知错误'}`)
              return
            }
            if (res.duplicated) {
              actions.toast('info', '该文件夹已固定，已为你定位到原标签')
            } else {
              actions.toast('success', `已固定「${alias}」`)
            }
          })
        },
      })
    },
    [active.path, pinned, actions],
  )

  /** 常驻标签右键菜单 */
  const openPinMenu = useCallback(
    (e: React.MouseEvent, tab: PinnedTab) => {
      const list = [...pinned.tabs].sort((a, b) => a.order - b.order)
      const idx = list.findIndex((t) => t.id === tab.id)

      const items: MenuItem[] = [
        { id: 'pin-open', label: '在当前标签页打开', icon: <FolderOpen size={13} /> },
        { id: 'pin-open-new', label: '在新标签页打开', icon: <Copy size={13} /> },
        { id: 'sep1', label: '', separator: true },
        { id: 'pin-edit', label: '重命名 / 换颜色', icon: <Palette size={13} /> },
        {
          id: 'pin-left',
          label: '左移',
          icon: <ArrowLeft size={13} />,
          disabled: idx <= 0,
        },
        {
          id: 'pin-right',
          label: '右移',
          icon: <ArrowRight size={13} />,
          disabled: idx < 0 || idx >= list.length - 1,
        },
        { id: 'sep2', label: '', separator: true },
        { id: 'pin-remove', label: '取消固定（移除标签）', danger: true, icon: <PinOff size={13} /> },
      ]

      setMenu({ x: e.clientX, y: e.clientY, items })

      menuHandlerRef.current = (id: string) => {
        switch (id) {
          case 'pin-open':
            void openPinned(tab, false)
            break
          case 'pin-open-new':
            void openPinned(tab, true)
            break
          case 'pin-edit':
            openPinDialog(tab.path, tab)
            break
          case 'pin-left':
            void pinned.move(tab.id, 'left')
            break
          case 'pin-right':
            void pinned.move(tab.id, 'right')
            break
          case 'pin-remove':
            setConfirm({
              title: '取消固定',
              message: `将移除标签「${tab.alias}」。\n\n注意：只会移除标签记录，磁盘上的文件夹不会被删除。`,
              confirmLabel: '移除标签',
              danger: true,
              onConfirm: () => {
                void pinned.remove(tab.id).then((ok) => {
                  if (ok) actions.toast('success', `已移除标签「${tab.alias}」`)
                  else actions.toast('error', '移除失败')
                })
              },
            })
            break
        }
      }
    },
    [pinned, openPinned, openPinDialog, actions],
  )

  /** 当前目录里的可拼图图片 */
  const collageImages = useMemo(() => pickCollageImages(active.entries), [active.entries])

  /** 打开拼图弹窗：无图片时只提示，不开空弹窗 */
  const openCollage = useCallback(() => {
    if (!active.path) {
      actions.toast('error', '请先打开一个文件夹')
      return
    }
    if (collageImages.length === 0) {
      actions.toast('info', '当前文件夹没有可拼接的图片')
      return
    }
    setCollageOpen(true)
  }, [active.path, collageImages.length, actions])

  /** 打开批量重命名：未选中文件时给出明确提示 */
  const openBatchRename = useCallback(() => {
    if (!active.path) {
      actions.toast('error', '请先打开一个文件夹')
      return
    }
    const files = selectedEntries.filter((e) => !e.isDirectory)
    if (files.length === 0) {
      actions.toast('info', '请先在文件列表中选择要重命名的文件（可按住 Ctrl 多选）')
      return
    }
    setRenameOpen(true)
  }, [active.path, selectedEntries, actions])

  /** 工具执行上下文：注册表里的 run 只依赖这个对象 */
  const toolContext: ToolRunContext = useMemo(
    () => ({
      currentDir: active.path,
      selected: selectedEntries.map((e) => ({ path: e.path, name: e.name, isDirectory: e.isDirectory })),
      allEntries: active.entries.map((e) => ({
        path: e.path,
        name: e.name,
        isDirectory: e.isDirectory,
        ext: e.ext,
      })),
      openCollage,
      openBatchRename,
      launchImageReplace: (folderPath: string) =>
        window.aura.toolbox.launchImageReplace(folderPath).then((res) =>
          res.ok ? { ok: true } : { ok: false, error: res.error },
        ),
      setShowHidden,
      showHidden,
      toast: actions.toast,
    }),
    [active.path, active.entries, selectedEntries, openCollage, openBatchRename, showHidden, actions.toast],
  )

  /** 执行某个已注册工具 */
  const runTool = useCallback(
    (tool: ToolDef) => {
      if (!toolbox.isEnabled(tool.id)) {
        actions.toast('info', `「${tool.name}」已在工具箱中关闭，请先启用`)
        return
      }
      tool.run(toolContext)
    },
    [toolbox, actions, toolContext],
  )

  /** 拖动排序 */
  const onPinDragStart = useCallback((e: React.DragEvent, tab: PinnedTab) => {
    setPinDragId(tab.id)
    e.dataTransfer.effectAllowed = 'move'
    // 必须 setData 才能在部分环境下触发 drop
    e.dataTransfer.setData('text/plain', tab.id)
  }, [])

  const onPinDragOver = useCallback((e: React.DragEvent, tab: PinnedTab) => {
    e.preventDefault()
    e.dataTransfer.dropEffect = 'move'
    setPinDragOverId(tab.id)
  }, [])

  const onPinDrop = useCallback(
    (e: React.DragEvent, target: PinnedTab) => {
      e.preventDefault()
      const fromId = pinDragId
      setPinDragId(null)
      setPinDragOverId(null)
      if (!fromId || fromId === target.id) return

      const list = [...pinned.tabs].sort((a, b) => a.order - b.order)
      const fromIdx = list.findIndex((t) => t.id === fromId)
      const toIdx = list.findIndex((t) => t.id === target.id)
      if (fromIdx < 0 || toIdx < 0) return

      const next = [...list]
      const [moved] = next.splice(fromIdx, 1)
      next.splice(toIdx, 0, moved)
      void pinned.reorder(next.map((t) => t.id))
    },
    [pinDragId, pinned],
  )

  const onPinDragEnd = useCallback(() => {
    setPinDragId(null)
    setPinDragOverId(null)
  }, [])

  // 右键菜单项构造
  const openFileMenu = useCallback(
    (e: React.MouseEvent, entry: FileEntry | null) => {
      e.preventDefault()
      const hasSel = selectedEntries.length > 0

      const items: MenuItem[] = entry
        ? [
            { id: 'open', label: '打开', icon: <FolderOpen size={13} /> },
            { id: 'reveal', label: '在资源管理器中显示', icon: <FolderSearch size={13} /> },
            { id: 'sep1', label: '', separator: true },
            { id: 'rename', label: '重命名', shortcut: 'F2', icon: <Pencil size={13} /> },
            { id: 'copy', label: '复制', shortcut: 'Ctrl+C', icon: <Copy size={13} /> },
            { id: 'cut', label: '剪切', shortcut: 'Ctrl+X', icon: <Scissors size={13} /> },
            {
              id: 'paste',
              label: '粘贴',
              shortcut: 'Ctrl+V',
              icon: <ClipboardPaste size={13} />,
              disabled: !actions.hasClipboard || !entry.isDirectory,
            },
            { id: 'sep2', label: '', separator: true },
            // 仅文件夹可钉为常驻标签
            {
              id: 'pin',
              label: '钉为常驻标签',
              icon: <Pin size={13} />,
              disabled: !entry.isDirectory,
            },
            { id: 'sep3', label: '', separator: true },
            { id: 'delete', label: '删除（移至回收站）', shortcut: 'Delete', danger: true, icon: <Trash2 size={13} /> },
          ]
        : [
            {
              id: 'newFolder',
              label: '新建文件夹',
              shortcut: 'Ctrl+Shift+N',
              disabled: !active.path,
            },
            {
              id: 'paste-blank',
              label: '粘贴',
              shortcut: 'Ctrl+V',
              disabled: !actions.hasClipboard || !active.path,
            },
            { id: 'sep1', label: '', separator: true },
            { id: 'refresh', label: '刷新', shortcut: 'F5' },
          ]

      const rect = { x: e.clientX, y: e.clientY }
      setMenu({ x: rect.x, y: rect.y, items })

      // 菜单选中后的分发（存到 ref，避免闭包过期）
      menuHandlerRef.current = (id: string) => {
        switch (id) {
          case 'open':
            if (entry) handleOpen(entry)
            break
          case 'reveal':
            if (entry) void actions.revealInExplorer(entry)
            break
          case 'rename':
            if (entry) browser.setRenaming(entry.path)
            break
          case 'copy':
            if (hasSel) actions.copyToClipboard(selectedEntries.map((s) => s.path), 'copy')
            break
          case 'cut':
            if (hasSel) actions.copyToClipboard(selectedEntries.map((s) => s.path), 'cut')
            break
          case 'paste':
            if (entry?.isDirectory) {
              void actions.paste(entry.path).then((ok) => {
                if (ok) void browser.reload()
              })
            }
            break
          case 'delete':
            requestDelete()
            break
          case 'pin':
            if (entry?.isDirectory) openPinDialog(entry.path)
            break
          case 'newFolder':
            void handleNewFolder()
            break
          case 'paste-blank':
            void actions.paste(active.path).then((ok) => {
              if (ok) void browser.reload()
            })
            break
          case 'refresh':
            void browser.refresh()
            break
        }
      }
    },
    [
      selectedEntries,
      actions,
      browser,
      active.path,
      handleOpen,
      requestDelete,
      handleNewFolder,
      menuHandlerRef,
      openPinDialog,
    ],
  )

  const onMenuSelect = useCallback((id: string) => menuHandlerRef.current(id), [menuHandlerRef])

  // 快捷键
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null
      const typing =
        target?.tagName === 'INPUT' ||
        target?.tagName === 'TEXTAREA' ||
        target?.isContentEditable === true

      const ctrl = e.ctrlKey || e.metaKey

      // F2 / Delete / F5 在输入态下不拦截
      if (!typing) {
        if (e.key === 'F2') {
          e.preventDefault()
          const first = selectedEntries[0]
          if (first) browser.setRenaming(first.path)
          return
        }
        if (e.key === 'Delete') {
          e.preventDefault()
          requestDelete()
          return
        }
        if (e.key === 'F5') {
          e.preventDefault()
          void browser.refresh()
          return
        }
        if (e.key === 'Backspace') {
          e.preventDefault()
          browser.goUp()
          return
        }
        if (e.key === 'Enter') {
          const first = selectedEntries[0]
          if (first) {
            e.preventDefault()
            handleOpen(first)
          }
          return
        }
        if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
          // 简单键盘导航：在可见条目间移动选中
          e.preventDefault()
          const list = visibleEntries
          if (!list.length) return
          const curIdx = list.findIndex((x) => active.selected.has(x.path))
          const nextIdx =
            e.key === 'ArrowDown'
              ? Math.min(list.length - 1, curIdx + 1)
              : Math.max(0, curIdx < 0 ? 0 : curIdx - 1)
          browser.select(list[nextIdx].path, 'single')
          return
        }
      }

      if (ctrl) {
        const k = e.key.toLowerCase()
        if (k === 'c' && !typing) {
          e.preventDefault()
          if (selectedEntries.length) actions.copyToClipboard(selectedEntries.map((s) => s.path), 'copy')
          return
        }
        if (k === 'x' && !typing) {
          e.preventDefault()
          if (selectedEntries.length) actions.copyToClipboard(selectedEntries.map((s) => s.path), 'cut')
          return
        }
        if (k === 'v' && !typing) {
          e.preventDefault()
          void actions.paste(active.path).then((ok) => ok && void browser.reload())
          return
        }
        if (k === 'a' && !typing) {
          e.preventDefault()
          browser.selectAll()
          return
        }
        if (k === 't') {
          e.preventDefault()
          browser.openTab('')
          return
        }
        if (k === 'w') {
          e.preventDefault()
          browser.closeTab(browser.activeId)
          return
        }
        if (k === 'n' && e.shiftKey) {
          e.preventDefault()
          void handleNewFolder()
          return
        }
        // Ctrl+B：显隐导航窗格（v1.1.0）
        if (k === 'b' && !e.shiftKey) {
          e.preventDefault()
          toggleSidebar()
          return
        }
      }
    }

    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [
    selectedEntries,
    visibleEntries,
    active,
    actions,
    browser,
    requestDelete,
    handleOpen,
    handleNewFolder,
    toggleSidebar,
  ])

  const showThisPC = !active.path

  return (
    <div className="flex h-full w-full flex-col overflow-hidden bg-aura-bg">
      <TitleBar
        tabs={browser.tabs}
        activeId={browser.activeId}
        onActivate={browser.activateTab}
        onClose={browser.closeTab}
        onNew={() => browser.openTab('')}
      />

      <NavigationBar
        path={active.path}
        search={active.search}
        canGoBack={browser.canGoBack}
        canGoForward={browser.canGoForward}
        canGoUp={browser.canGoUp}
        onBack={browser.goBack}
        onForward={browser.goForward}
        onUp={browser.goUp}
        onRefresh={() => void browser.refresh()}
        onNavigate={(p) => void browser.navigate(p)}
        onSearch={browser.setSearch}
        isPinned={!!pinned.activePin}
        canPin={!!active.path}
        onPinClick={() => {
          // 已固定 → 编辑标签；未固定 → 新建
          if (pinned.activePin) openPinDialog(pinned.activePin.path, pinned.activePin)
          else openPinDialog()
        }}
        onDropInto={(paths, dir, copy) => void moveOrCopy(paths, dir, copy)}
        onDropFiles={(files, dir) => void dropExternalFiles(files, dir)}
      />

      <Toolbar
        sortField={active.sortField}
        sortDirection={active.sortDirection}
        viewMode={viewMode}
        iconSize={iconSize}
        hasSelection={selectedEntries.length > 0}
        canPaste={actions.hasClipboard && !!active.path}
        canCreate={!!active.path}
        onNewFolder={() => void handleNewFolder()}
        onRename={() => {
          const first = selectedEntries[0]
          if (first) browser.setRenaming(first.path)
        }}
        onCopy={() => actions.copyToClipboard(selectedEntries.map((s) => s.path), 'copy')}
        onCut={() => actions.copyToClipboard(selectedEntries.map((s) => s.path), 'cut')}
        onPaste={() => void actions.paste(active.path).then((ok) => ok && void browser.reload())}
        onDelete={requestDelete}
        onSort={(f: SortField) => browser.setSort(f)}
        onViewMode={changeViewMode}
        collageImageCount={collageImages.length}
        onCollage={openCollage}
        showCollageEntry={toolbox.isEnabled('collage')}
        showRenameEntry={toolbox.isEnabled('batchRename')}
        showImageReplaceEntry={toolbox.isEnabled('imageReplace')}
        onImageReplace={() => {
          const tool = getTool('imageReplace')
          if (tool) runTool(tool)
        }}
        showHidden={showHidden}
        onBatchRename={openBatchRename}
        onToggleHidden={() =>
          setShowHidden((v) => {
            const next = !v
            actions.toast('info', next ? '已显示隐藏文件' : '已隐藏系统文件')
            return next
          })
        }
        onOpenToolbox={() => setToolboxOpen(true)}
        sidebarVisible={settings.sidebarVisible !== false}
        tagsBarVisible={settings.tagsBarVisible !== false}
        onToggleSidebar={toggleSidebar}
        onToggleTagsBar={toggleTagsBar}
      />

      {/* 独立快捷标签栏（地址栏下方，浏览器书签栏位置） */}
      {settings.tagsBarVisible !== false && (
        <QuickTagsBar
          tabs={[...pinned.tabs].sort((a, b) => a.order - b.order)}
          activeId={pinned.activePin?.id ?? null}
          invalidIds={pinned.invalidIds}
          onCollapse={toggleTagsBar}
          onOpen={(tab, newTab) => void openPinned(tab, newTab)}
          onContextMenu={openPinMenu}
          onDragStart={onPinDragStart}
          onDragOver={onPinDragOver}
          onDrop={onPinDrop}
          onDragEnd={onPinDragEnd}
          dragOverId={pinDragOverId}
          draggingId={pinDragId}
          onAddTag={() => openPinDialog()}
          onFilesInto={(paths, dir, copy) => void moveOrCopy(paths, dir, copy)}
          onPinFolders={(paths) => void pinFoldersFromDrop(paths)}
          onRejectPin={rejectPinFromDrop}
        />
      )}

      <div className="flex min-h-0 flex-1">
        {settings.sidebarVisible !== false && (
          <>
            <Sidebar
              knownFolders={knownFolders}
              drives={drives}
              currentPath={active.path}
              width={liveSidebarWidth ?? settings.sidebarWidth ?? 216}
              onNavigate={(p) => void browser.navigate(p)}
              onOpenToolbox={() => setToolboxOpen(true)}
              onDropInto={(paths, dir, copy) => void moveOrCopy(paths, dir, copy)}
              onDropFiles={(files, dir) => void dropExternalFiles(files, dir)}
            />
            <SidebarResizer
              width={liveSidebarWidth ?? settings.sidebarWidth ?? 216}
              onResize={setLiveSidebarWidth}
              onResizeEnd={(w) => {
                setLiveSidebarWidth(null)
                patchSettings({ sidebarWidth: w })
              }}
            />
          </>
        )}

        <main
          ref={attachMain}
          data-drop-dir={active.path || undefined}
          className="flex min-w-0 flex-1 flex-col bg-white"
        >
          {showThisPC ? (
            <ThisPCView drives={drives} onOpen={(p) => void browser.navigate(p)} />
          ) : (
            <FileList
              entries={visibleEntries}
              loading={active.loading}
              error={active.error}
              viewMode={viewMode}
              iconSize={iconSize}
              sortField={active.sortField}
              selected={active.selected}
              renamingPath={active.renamingPath}
              searching={!!active.search.trim()}
              hasPath={!!active.path}
              onOpen={handleOpen}
              onSelect={browser.select}
              onClearSelection={browser.clearSelection}
              onContextMenu={openFileMenu}
              onRenameCommit={(entry, name) => void handleRenameCommit(entry, name)}
              onRenameCancel={() => browser.setRenaming(null)}
              onBlankContextMenu={(e) => openFileMenu(e, null)}
              onDropInto={(paths, dir, copy) => void moveOrCopy(paths, dir, copy)}
              onDropFiles={(files, dir) => void dropExternalFiles(files, dir)}
              currentDir={active.path}
            />
          )}

          <StatusBar
            total={visibleEntries.length}
            totalSize={totalSize}
            selectedCount={selectedEntries.length}
            selectedEntries={selectedEntries}
            viewMode={viewMode}
            iconSize={iconSize}
            error={active.error}
          />
        </main>
      </div>

      <ContextMenu state={menu} onClose={() => setMenu(null)} onSelect={onMenuSelect} />
      <ConfirmDialog state={confirm} onClose={() => setConfirm(null)} />
      <PinDialog state={pinDialog} onClose={() => setPinDialog(null)} />
      {collageOpen && (
        <CollageDialog
          dir={active.path}
          entries={active.entries}
          onClose={() => setCollageOpen(false)}
          onSaved={() => void browser.reload()}
          toast={actions.toast}
        />
      )}
      {renameOpen && (
        <BatchRenameDialog
          files={selectedEntries.filter((e) => !e.isDirectory)}
          existingNames={active.entries.map((e) => e.name)}
          onClose={() => setRenameOpen(false)}
          onDone={() => void browser.reload()}
          toast={actions.toast}
        />
      )}
      <ToolboxPanel
        open={toolboxOpen}
        isEnabled={toolbox.isEnabled}
        onToggle={(id, enabled) => {
          void toolbox.setEnabled(id, enabled).then((ok) => {
            if (ok) actions.toast('success', enabled ? '已启用该工具' : '已关闭该工具')
            else actions.toast('error', '保存开关失败')
          })
        }}
        onRun={(tool) => {
          setToolboxOpen(false)
          runTool(tool)
        }}
        onClose={() => setToolboxOpen(false)}
      />
      <ToastStack toasts={actions.toasts} onDismiss={actions.dismissToast} />
    </div>
  )
}