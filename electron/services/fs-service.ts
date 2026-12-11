import { app, shell } from 'electron'
import fs from 'node:fs'
import path from 'node:path'
import { execFile } from 'node:child_process'
import type { DriveInfo, FileEntry, KnownFolder, OperationResult, PathInfo } from '../../src/types/ipc'
import { startTransfer } from './transfer-service'
import { invalidateThumbnailsForPath } from './thumb-service'

/**
 * Windows 隐藏属性（FILE_ATTRIBUTE_HIDDEN）检测。
 *
 * ★ 性能铁律（BUG-014 教训）：
 *   绝不允许「每个目录条目调用一次子进程」。v1.0.0 曾逐条 `execFileSync('attrib')`，
 *   61 个条目要 2080ms，用户点常驻标签直接卡 2 秒。
 *
 * 现在的做法：
 *   - 每个目录**只调用一次** `attrib "<dir>\*" /d`（实测 45ms，一次覆盖文件+目录）；
 *   - 用 `TextDecoder('gbk')` 解码，中文名不会乱码；
 *   - 结果按目录缓存 60s，重复访问 0 开销；
 *   - 300ms 超时兜底，超时只影响隐藏属性，不影响列表返回；
 *   - 非 Windows 直接返回空集合，仅用「点开头」规则。
 */

interface HiddenCacheEntry {
  at: number
  names: Set<string>
}

const HIDDEN_TTL = 60_000
const HIDDEN_MAX_DIRS = 120
const hiddenCache = new Map<string, HiddenCacheEntry>()
/** 同一目录并发请求合并，避免重复拉起进程 */
const hiddenInflight = new Map<string, Promise<Set<string>>>()

/** 单次 attrib 扫描，返回该目录下带 H 标记的条目名集合 */
function scanHiddenNames(dir: string): Promise<Set<string>> {
  return new Promise((resolve) => {
    if (process.platform !== 'win32') {
      resolve(new Set())
      return
    }

    // 通配 + /d：一次列出该目录下所有文件与目录的属性
    const child = execFile(
      'attrib',
      [`${dir}${path.sep}*`, '/d'],
      { encoding: 'buffer', windowsHide: true, timeout: 3000, maxBuffer: 8 * 1024 * 1024 },
      (err, stdout) => {
        if (err || !stdout) {
          resolve(new Set())
          return
        }
        try {
          // attrib 输出为系统 ANSI 代码页（中文环境是 GBK）
          const text = new TextDecoder('gbk').decode(stdout as unknown as Buffer)
          const names = new Set<string>()

          for (const line of text.split(/\r?\n/)) {
            if (!line.trim()) continue
            // 形如: "   SH                H:\桌面\desktop.ini"
            // 前 20 字符是属性位，之后是完整路径
            const flags = line.slice(0, 20)
            if (!/(^|\s)H(\s|$)/.test(flags)) continue

            const full = line.slice(20).trim()
            if (!full) continue
            const name = full.split(/[\\/]/).pop()
            if (name) names.add(name)
          }

          resolve(names)
        } catch {
          resolve(new Set())
        }
      },
    )

    // 双保险：即使底层超时机制失效，也不让调用方无限等待
    const timer = setTimeout(() => {
      try {
        child.kill()
      } catch {
        /* ignore */
      }
      resolve(new Set())
    }, 300)
    // v1.4.1：兜底定时器不得拖住主进程退出
    timer.unref?.()
    child.on('exit', () => clearTimeout(timer))
  })
}

/** 取目录的隐藏名集合（带 TTL 缓存 + 并发合并） */
export function getHiddenNames(dir: string): Promise<Set<string>> {
  const key = dir.toLowerCase()
  const hit = hiddenCache.get(key)
  if (hit && Date.now() - hit.at < HIDDEN_TTL) return Promise.resolve(hit.names)

  const running = hiddenInflight.get(key)
  if (running) return running

  const task = scanHiddenNames(dir)
    .then((names) => {
      // 简单 LRU：超量时删最早插入的一条
      if (hiddenCache.size >= HIDDEN_MAX_DIRS) {
        const firstKey = hiddenCache.keys().next().value
        if (firstKey) hiddenCache.delete(firstKey)
      }
      hiddenCache.set(key, { at: Date.now(), names })
      return names
    })
    .finally(() => hiddenInflight.delete(key))

  hiddenInflight.set(key, task)
  return task
}

/** 目录内容变更后主动失效缓存（新建/重命名/删除后调用） */
export function invalidateHiddenCache(dir: string): void {
  hiddenCache.delete(dir.toLowerCase())
}

/** 支持的图片扩展名（拼图引擎使用） */
export const IMAGE_EXTS = ['jpg', 'jpeg', 'png', 'webp', 'bmp']

/** 规范化路径：统一反斜杠、去掉末尾分隔符（盘符根目录除外） */
export function normalizePath(p: string): string {
  if (!p) return p
  let out = path.resolve(p)
  if (out.length > 3 && out.endsWith(path.sep)) out = out.slice(0, -1)
  return out
}

/** 路径合法性校验，主进程执行任何操作前必须先调用 */
export function inspectPath(p: string): PathInfo {
  const resolved = normalizePath(p)
  try {
    const st = fs.statSync(resolved)
    return { exists: true, isDirectory: st.isDirectory(), isFile: st.isFile(), resolved }
  } catch {
    return { exists: false, isDirectory: false, isFile: false, resolved }
  }
}

/** 枚举本机可用盘符 */
export function listDrives(): DriveInfo[] {
  const drives: DriveInfo[] = []
  const letters = 'CDEFGHIJKLMNOPQRSTUVWXYZ'.split('')
  for (const letter of letters) {
    const root = `${letter}:\\`
    try {
      if (!fs.existsSync(root)) continue
      // statfs 在部分盘符（光驱/网络盘未就绪）会抛错，单独兜底
      let totalSize = 0
      let freeSize = 0
      try {
        const st = fs.statfsSync(root)
        totalSize = Number(st.blocks) * Number(st.bsize)
        freeSize = Number(st.bavail) * Number(st.bsize)
      } catch {
        /* 容量未知，保留 0 */
      }
      drives.push({
        letter: `${letter}:`,
        label: `本地磁盘 (${letter}:)`,
        totalSize,
        freeSize,
      })
    } catch {
      /* 该盘符不可访问，跳过 */
    }
  }
  return drives
}

/** 常用位置：桌面 / 下载 / 文档 / 图片。不存在的自动剔除。 */
export function listKnownFolders(): KnownFolder[] {
  const defs: { key: string; label: string; get: () => string }[] = [
    { key: 'desktop', label: '桌面', get: () => app.getPath('desktop') },
    { key: 'downloads', label: '下载', get: () => app.getPath('downloads') },
    { key: 'documents', label: '文档', get: () => app.getPath('documents') },
    { key: 'pictures', label: '图片', get: () => app.getPath('pictures') },
  ]

  const out: KnownFolder[] = []
  for (const def of defs) {
    try {
      const p = def.get()
      if (p && fs.existsSync(p)) out.push({ key: def.key, label: def.label, path: p })
    } catch {
      /* 某些精简系统缺少该目录，跳过 */
    }
  }
  return out
}

/** 目录扫描请求版本控制（BUG-031）：快速切换目录时立即作废旧扫描 */
const latestDirRequest = new Map<string, number>()
const cancelledDirRequests = new Set<number>()

class StaleReadError extends Error {
  constructor() {
    super('目录扫描已被新请求取代')
    this.name = 'StaleReadError'
  }
}

/** 渲染进程每次扫描前调用，返回当前请求是否为最新 */
export function beginReadDir(dirPath: string, requestId: number): void {
  latestDirRequest.set(dirPath.toLowerCase(), requestId)
  cancelledDirRequests.delete(requestId)
}

/** 用户切换目录时立即标记旧请求作废 */
export function cancelReadDir(requestId: number): void {
  cancelledDirRequests.add(requestId)
  // 防止长时间运行后集合无限增长
  setTimeout(() => cancelledDirRequests.delete(requestId), 60_000).unref?.()
}

/** 渲染进程明确放弃某次扫描时也可主动释放版本号 */
export function releaseDirRequest(dirPath: string, requestId: number): void {
  const key = dirPath.toLowerCase()
  if (latestDirRequest.get(key) === requestId) latestDirRequest.delete(key)
}

function isStale(dirPath: string, requestId?: number): boolean {
  if (requestId === undefined) return false
  if (cancelledDirRequests.has(requestId)) return true
  return latestDirRequest.get(dirPath.toLowerCase()) !== requestId
}

const STAT_BATCH = 64

/**
 * 读取目录条目（异步，热路径）。
 *
 * 性能设计（BUG-014 / BUG-031）：
 *   1. `fs.promises.readdir({ withFileTypes: true })` 拿到类型，省掉一半 stat；
 *   2. stat 每批 64 个，批次之间 `setImmediate` 让出事件循环，大目录不独占主线程；
 *   3. 隐藏属性每目录只问一次 attrib（带缓存）；
 *   4. 每次 await 后校验请求版本，旧扫描立即中止，不再写回已切走的标签页；
 *   5. 绝不递归统计子文件夹大小。
 */
export async function readDir(dirPath: string, requestId?: number): Promise<FileEntry[]> {
  const info = inspectPath(dirPath)
  if (!info.exists) throw new Error('路径不存在或已被移动')
  if (!info.isDirectory) throw new Error('目标不是文件夹')
  if (isStale(info.resolved, requestId)) throw new StaleReadError()

  let dirents: fs.Dirent[]
  try {
    dirents = await fs.promises.readdir(info.resolved, { withFileTypes: true })
  } catch (err) {
    const code = (err as NodeJS.ErrnoException).code
    if (code === 'EACCES' || code === 'EPERM') {
      throw new Error('无访问权限：该文件夹受系统保护')
    }
    if (code === 'ENOENT') throw new Error('路径不存在或已被移动')
    throw err
  }
  if (isStale(info.resolved, requestId)) throw new StaleReadError()

  // 隐藏属性与目录列表并行，二者互不等待对方完成
  const hiddenPromise = getHiddenNames(info.resolved)
  const entries: (FileEntry | null)[] = new Array(dirents.length)

  for (let start = 0; start < dirents.length; start += STAT_BATCH) {
    if (isStale(info.resolved, requestId)) throw new StaleReadError()
    const end = Math.min(start + STAT_BATCH, dirents.length)
    await Promise.all(
      dirents.slice(start, end).map(async (dirent, offset): Promise<void> => {
        const fullPath = path.join(info.resolved, dirent.name)
        try {
          const st = await fs.promises.stat(fullPath)
          const isDirectory = st.isDirectory()
          const rawExt = path.extname(dirent.name)
          entries[start + offset] = {
            name: dirent.name,
            path: fullPath,
            isDirectory,
            size: isDirectory ? 0 : st.size,
            modifiedAt: st.mtimeMs,
            ext: isDirectory ? '' : rawExt.replace('.', '').toLowerCase(),
            // 先用「点开头」占位，隐藏属性集合到达后统一补齐
            isHidden: dirent.name.startsWith('.'),
          }
        } catch {
          // 单个条目无权限（如系统文件）时跳过，不影响整个目录
          entries[start + offset] = null
        }
      }),
    )
    // 让出事件循环：2000+ 条目的大目录不会连续占用主线程
    await new Promise<void>((resolve) => setImmediate(resolve))
  }

  if (isStale(info.resolved, requestId)) throw new StaleReadError()
  const hidden = await hiddenPromise
  if (isStale(info.resolved, requestId)) throw new StaleReadError()

  const list = entries.filter((e): e is FileEntry => e !== null)
  if (hidden.size > 0) {
    for (const e of list) {
      if (!e.isHidden && hidden.has(e.name)) e.isHidden = true
    }
  }

  // 文件夹优先，其次按名称自然序
  return list.sort((a, b) => {
    if (a.isDirectory !== b.isDirectory) return a.isDirectory ? -1 : 1
    return a.name.localeCompare(b.name, 'zh-CN', { numeric: true, sensitivity: 'base' })
  })
}

/** child 是否等于 parent 或位于 parent 之内（大小写不敏感，Windows 语义） */
export function isSameOrInside(child: string, parent: string): boolean {
  const a = normalizePath(child).toLowerCase()
  const b = normalizePath(parent).toLowerCase()
  if (a === b) return true
  return a.startsWith(b.endsWith('\\') ? b : `${b}\\`)
}

/** 目标目录内生成不冲突的名称：a.txt → a (1).txt */
export function resolveConflictName(targetDir: string, name: string): string {
  const ext = path.extname(name)
  const base = ext ? name.slice(0, -ext.length) : name
  let candidate = name
  let i = 1
  while (fs.existsSync(path.join(targetDir, candidate))) {
    candidate = `${base} (${i})${ext}`
    i += 1
    if (i > 9999) throw new Error('同名文件过多，无法生成新名称')
  }
  return candidate
}

export function createFolder(parent: string, name: string): OperationResult {
  const info = inspectPath(parent)
  if (!info.isDirectory) throw new Error('父目录不存在或不是文件夹')
  const safeName = name.trim()
  if (!safeName) throw new Error('名称不能为空')
  if (/[\\/:*?"<>|]/.test(safeName)) throw new Error('名称包含非法字符')

  const finalName = resolveConflictName(info.resolved, safeName)
  const target = path.join(info.resolved, finalName)
  fs.mkdirSync(target)
  return { ok: true, path: target }
}

export function createFile(parent: string, name: string, content = ''): OperationResult {
  const info = inspectPath(parent)
  if (!info.isDirectory) throw new Error('父目录不存在或不是文件夹')
  const safeName = name.trim()
  if (!safeName) throw new Error('名称不能为空')
  if (/[\\/:*?"<>|]/.test(safeName)) throw new Error('名称包含非法字符')

  const finalName = resolveConflictName(info.resolved, safeName)
  const target = path.join(info.resolved, finalName)
  fs.writeFileSync(target, content, 'utf8')
  return { ok: true, path: target }
}

export function renamePath(srcPath: string, newName: string): OperationResult {
  const info = inspectPath(srcPath)
  if (!info.exists) throw new Error('源文件不存在')
  const safeName = newName.trim()
  if (!safeName) throw new Error('名称不能为空')
  if (/[\\/:*?"<>|]/.test(safeName)) throw new Error('名称包含非法字符')

  const parent = path.dirname(info.resolved)
  const target = path.join(parent, safeName)
  if (normalizePath(target) === normalizePath(info.resolved)) {
    return { ok: true, path: info.resolved }
  }
  if (fs.existsSync(target)) throw new Error('名称已存在')
  fs.renameSync(info.resolved, target)
  return { ok: true, path: target }
}

/**
 * 复制 / 移动统一入口（v1.4.0）。
 * 主进程只调度后台 worker，不再使用 cpSync / renameSync / rmSync 处理用户文件。
 */
export function copyPaths(sources: string[], targetDir: string): Promise<OperationResult> {
  return startTransfer(sources, targetDir, 'copy')
}

export function movePaths(sources: string[], targetDir: string): Promise<OperationResult> {
  return startTransfer(sources, targetDir, 'move')
}

/** Windows 路径净化：win32.resolve(normalize(p))，去掉尾部多余反斜杠（盘符根除外） */
export function toWindowsSafePath(p: string): string {
  const resolved = path.win32.resolve(path.win32.normalize(p))
  return resolved.length > 3 && resolved.endsWith('\\') ? resolved.slice(0, -1) : resolved
}

/** shell.trashItem 错误归类；绝不把 Electron 英文错误直接抛给用户 */
function classifyTrashError(err: unknown, target: string): { reason: string; unsupported: boolean } {
  const code = ((err as NodeJS.ErrnoException)?.code ?? '').toUpperCase()
  const message = err instanceof Error ? err.message : String(err)
  const text = `${code} ${message}`.toLowerCase()

  if (code === 'EBUSY' || /in use|busy|占用/.test(text)) {
    return { reason: '文件或文件夹正被其他程序占用，请先关闭相关软件后重试', unsupported: false }
  }
  if (code === 'EACCES' || code === 'EPERM' || /denied|access|permission|权限/.test(text)) {
    return { reason: '权限不足，无法删除，请以管理员身份重试或检查文件只读属性', unsupported: false }
  }
  if (code === 'ENOENT' || /not exist|no such file|不存在/.test(text)) {
    return { reason: '文件或文件夹已不存在', unsupported: false }
  }
  if (
    /recycle|trash bin|recycler|unsupported|not supported|not.*support|drive|volume|disk/.test(text) ||
    code === 'EINVAL' ||
    code === 'ENOSYS' ||
    code === 'ENOTSUP'
  ) {
    return { reason: '当前磁盘不支持移至回收站', unsupported: true }
  }
  return { reason: `无法移至回收站：${message}`, unsupported: false }
}

/**
 * 移至系统回收站（BUG-032）。
 * 默认 100% 优先回收站；仅当明确识别为「分区不支持回收站」时返回 unsupported 列表，
 * 由渲染进程二次确认后调用 deletePermanently。
 */
export async function trashPaths(paths: string[]): Promise<OperationResult> {
  const failed: { path: string; reason: string }[] = []
  const trashUnsupported: string[] = []
  let trashed = 0

  for (const raw of paths) {
    // 先清理主进程缩略图缓存中涉及该路径的记录，减少文件占用冲突
    invalidateThumbnailsForPath(raw)
    const target = toWindowsSafePath(raw)
    /**
     * 自动化验证钩子：仅当显式设置 AURA_TEST_TRASH_UNSUPPORTED=1 时，
     * 让文件名含 unsupported 的项模拟「分区不支持回收站」，用于回归二次确认链路。
     * 默认完全不生效，常规删除始终 100% 走回收站。
     */
    const simulatedUnsupported =
      process.env.AURA_TEST_TRASH_UNSUPPORTED === '1' && /unsupported/i.test(path.win32.basename(target))
    if (simulatedUnsupported) {
      trashUnsupported.push(target)
      failed.push({ path: target, reason: '当前磁盘不支持移至回收站' })
      continue
    }
    try {
      await fs.promises.access(target)
      await shell.trashItem(target)
      trashed += 1
      invalidateHiddenCache(path.win32.dirname(target))
    } catch (err) {
      const classified = classifyTrashError(err, target)
      if (classified.unsupported) {
        trashUnsupported.push(target)
        failed.push({ path: target, reason: classified.reason })
      } else {
        failed.push({ path: target, reason: classified.reason })
      }
    }
  }

  return {
    ok: failed.length === 0,
    failed,
    succeeded: trashed,
    trashUnsupported: trashUnsupported.length ? trashUnsupported : undefined,
  }
}

/** 受控永久删除：只有用户明确二次确认后，由独立 IPC 调用 */
export async function deletePermanently(paths: string[]): Promise<OperationResult> {
  const failed: { path: string; reason: string }[] = []
  let deleted = 0
  for (const raw of paths) {
    const target = toWindowsSafePath(raw)
    try {
      await fs.promises.access(target)
      invalidateThumbnailsForPath(target)
      await fs.promises.rm(target, { recursive: true, force: true })
      invalidateHiddenCache(path.win32.dirname(target))
      deleted += 1
    } catch (err) {
      const code = ((err as NodeJS.ErrnoException)?.code ?? '').toUpperCase()
      const reason =
        code === 'EBUSY' || code === 'EPERM' || code === 'EACCES'
          ? '文件或文件夹正被占用或权限不足，无法永久删除'
          : err instanceof Error
            ? err.message
            : String(err)
      failed.push({ path: target, reason })
    }
  }
  return {
    ok: failed.length === 0,
    failed,
    succeeded: deleted,
  }
}

export async function openPath(p: string): Promise<void> {
  const info = inspectPath(p)
  if (!info.exists) throw new Error('路径不存在')
  const errorMsg = await shell.openPath(info.resolved)
  if (errorMsg) throw new Error(errorMsg)
}

export function showInExplorer(p: string): void {
  const info = inspectPath(p)
  if (!info.exists) throw new Error('路径不存在')
  shell.showItemInFolder(info.resolved)
}

/** 保存 dataURL 图片到用户选择的位置 */
export async function saveImageDataUrl(
  defaultName: string,
  dataUrl: string,
): Promise<OperationResult> {
  const { dialog } = await import('electron')
  const result = await dialog.showSaveDialog({
    title: '导出拼图',
    defaultPath: path.join(app.getPath('pictures'), defaultName),
    filters: [{ name: 'PNG 图片', extensions: ['png'] }],
  })
  if (result.canceled || !result.filePath) return { ok: false, failed: [] }

  const base64 = dataUrl.replace(/^data:image\/\w+;base64,/, '')
  fs.writeFileSync(result.filePath, Buffer.from(base64, 'base64'))
  return { ok: true, path: result.filePath }
}
