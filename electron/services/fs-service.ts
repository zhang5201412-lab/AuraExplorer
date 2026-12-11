import { app, shell } from 'electron'
import fs from 'node:fs'
import path from 'node:path'
import { execFile } from 'node:child_process'
import type { DriveInfo, FileEntry, KnownFolder, OperationResult, PathInfo } from '../../src/types/ipc'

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

/**
 * 读取目录条目（异步，热路径）。
 *
 * 性能设计（BUG-014）：
 *   1. `fs.promises.readdir({ withFileTypes: true })` 拿到类型，省掉一半 stat；
 *   2. 剩余的 stat 用 `Promise.all` 并发，总耗时≈单次 stat；
 *   3. 隐藏属性**每目录只问一次** attrib（带缓存），绝不逐条起进程；
 *   4. 隐藏属性扫描超时/失败只影响 isHidden 精度，不阻塞列表返回。
 */
export async function readDir(dirPath: string): Promise<FileEntry[]> {
  const info = inspectPath(dirPath)
  if (!info.exists) throw new Error('路径不存在或已被移动')
  if (!info.isDirectory) throw new Error('目标不是文件夹')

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

  // 隐藏属性与目录列表并行，二者互不等待对方完成
  const hiddenPromise = getHiddenNames(info.resolved)

  const entries = await Promise.all(
    dirents.map(async (dirent): Promise<FileEntry | null> => {
      const fullPath = path.join(info.resolved, dirent.name)
      try {
        const st = await fs.promises.stat(fullPath)
        const isDirectory = st.isDirectory()
        const rawExt = path.extname(dirent.name)
        return {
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
        return null
      }
    }),
  )

  const hidden = await hiddenPromise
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

function transfer(sources: string[], targetDir: string, mode: 'copy' | 'move'): OperationResult {
  const targetInfo = inspectPath(targetDir)
  if (!targetInfo.isDirectory) throw new Error('目标目录不存在或不是文件夹')

  const failed: { path: string; reason: string }[] = []
  for (const src of sources) {
    try {
      const info = inspectPath(src)
      if (!info.exists) {
        failed.push({ path: src, reason: '源不存在' })
        continue
      }
      if (normalizePath(path.dirname(info.resolved)) === targetInfo.resolved) {
        failed.push({ path: src, reason: '源与目标目录相同' })
        continue
      }
      // 禁止把文件夹拖进它自己的子目录（改名后会形成环或直接失败）
      if (isSameOrInside(targetInfo.resolved, info.resolved)) {
        failed.push({ path: src, reason: '不能把文件夹移动到它自己的子文件夹里' })
        continue
      }
      const finalName = resolveConflictName(targetInfo.resolved, path.basename(info.resolved))
      const dest = path.join(targetInfo.resolved, finalName)
      if (mode === 'copy') {
        fs.cpSync(info.resolved, dest, { recursive: true, force: false, errorOnExist: true })
      } else {
        try {
          fs.renameSync(info.resolved, dest)
        } catch (renameErr) {
          // 跨盘（D: → H:）rename 会抛 EXDEV；文件管理器语义应降级为「复制后删源」
          if ((renameErr as NodeJS.ErrnoException).code === 'EXDEV') {
            fs.cpSync(info.resolved, dest, { recursive: true, force: false, errorOnExist: true })
            fs.rmSync(info.resolved, { recursive: true, force: true })
          } else {
            throw renameErr
          }
        }
      }
    } catch (err) {
      failed.push({ path: src, reason: err instanceof Error ? err.message : String(err) })
    }
  }
  return { ok: failed.length === 0, failed }
}

export function copyPaths(sources: string[], targetDir: string): OperationResult {
  return transfer(sources, targetDir, 'copy')
}

export function movePaths(sources: string[], targetDir: string): OperationResult {
  return transfer(sources, targetDir, 'move')
}

/** 移至系统回收站。绝不降级为永久删除。 */
export async function trashPaths(paths: string[]): Promise<OperationResult> {
  const failed: { path: string; reason: string }[] = []
  for (const p of paths) {
    try {
      const info = inspectPath(p)
      if (!info.exists) {
        failed.push({ path: p, reason: '文件不存在' })
        continue
      }
      await shell.trashItem(info.resolved)
    } catch (err) {
      failed.push({ path: p, reason: err instanceof Error ? err.message : String(err) })
    }
  }
  return { ok: failed.length === 0, failed }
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
