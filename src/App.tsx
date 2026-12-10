import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Copy, FolderOpen, Pencil, Scissors, Trash2, ClipboardPaste, FolderSearch } from 'lucide-react'
import type { DriveInfo, FileEntry, KnownFolder } from './types/ipc'
import type { SortField } from './types/models'
import { useBrowser } from './hooks/useBrowser'
import { useFileActions } from './hooks/useFileActions'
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

/**
 * 应用壳（M2）：Win11 Fluent 四区布局
 * 标题栏(标签页) / 导航栏 / 工具栏 / [左侧栏 + 文件区] / 状态栏
 */
export default function App() {
  const browser = useBrowser()
  const actions = useFileActions()

  const [knownFolders, setKnownFolders] = useState<KnownFolder[]>([])
  const [drives, setDrives] = useState<DriveInfo[]>([])
  const [menu, setMenu] = useState<ContextMenuState | null>(null)
  const [confirm, setConfirm] = useState<ConfirmState | null>(null)
  /** 当前右键菜单的点击分发函数（ref 避免每次渲染重建闭包） */
  const menuHandlerRef = useRef<(id: string) => void>(() => {})

  const { active, visibleEntries, selectedEntries } = browser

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
    [selectedEntries, actions, browser, active.path, handleOpen, requestDelete, handleNewFolder, menuHandlerRef],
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
      }
    }

    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [selectedEntries, visibleEntries, active, actions, browser, requestDelete, handleOpen, handleNewFolder])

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
      />

      <Toolbar
        sortField={active.sortField}
        sortDirection={active.sortDirection}
        viewMode={active.viewMode}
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
        onViewMode={browser.setViewMode}
      />

      <div className="flex min-h-0 flex-1">
        <Sidebar
          knownFolders={knownFolders}
          drives={drives}
          currentPath={active.path}
          onNavigate={(p) => void browser.navigate(p)}
        />

        <main className="flex min-w-0 flex-1 flex-col bg-white">
          {showThisPC ? (
            <ThisPCView drives={drives} onOpen={(p) => void browser.navigate(p)} />
          ) : (
            <FileList
              entries={visibleEntries}
              loading={active.loading}
              error={active.error}
              viewMode={active.viewMode}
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
            />
          )}

          <StatusBar
            total={visibleEntries.length}
            totalSize={totalSize}
            selectedCount={selectedEntries.length}
            selectedEntries={selectedEntries}
            viewMode={active.viewMode}
            error={active.error}
          />
        </main>
      </div>

      <ContextMenu state={menu} onClose={() => setMenu(null)} onSelect={onMenuSelect} />
      <ConfirmDialog state={confirm} onClose={() => setConfirm(null)} />
      <ToastStack toasts={actions.toasts} onDismiss={actions.dismissToast} />
    </div>
  )
}