import { app, shell } from 'electron'
import fs from 'node:fs'
import path from 'node:path'
import { execFileSync } from 'node:child_process'
import type { DriveInfo, FileEntry, KnownFolder, OperationResult, PathInfo } from '../../src/types/ipc'

/**
 * 判断 Windows 真实隐藏属性（FILE_ATTRIBUTE_HIDDEN）。
 * Windows 上 Node 没有原生 API 读取属性位，这里用 `attrib` 单次调用；
 * 非 Windows 或调用失败时返回 false，由「点开头」规则兜底。
 */
function isWindowsHidden(fullPath: string): boolean {
  if (process.platform !== 'win32') return false
  try {
    // attrib 输出形如 "A    H     D:\path\file"，H 位代表隐藏
    const out = execFileSync('attrib', [fullPath], {
      encoding: 'utf8',
      windowsHide: true,
      timeout: 1500,
    })
    const flags = out.slice(0, 20)
    return /(^|[A-Z\s])H([A-Z\s]|$)/.test(flags)
  } catch {
    return false
  }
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

/** 读取目录条目；隐藏/系统文件保留但标记 isHidden */
export function readDir(dirPath: string): FileEntry[] {
  const info = inspectPath(dirPath)
  if (!info.exists) throw new Error('路径不存在或已被移动')
  if (!info.isDirectory) throw new Error('目标不是文件夹')

  let dirents: fs.Dirent[]
  try {
    dirents = fs.readdirSync(info.resolved, { withFileTypes: true })
  } catch (err) {
    const code = (err as NodeJS.ErrnoException).code
    if (code === 'EACCES' || code === 'EPERM') {
      throw new Error('无访问权限：该文件夹受系统保护')
    }
    if (code === 'ENOENT') throw new Error('路径不存在或已被移动')
    throw err
  }

  const entries: FileEntry[] = []

  for (const dirent of dirents) {
    const fullPath = path.join(info.resolved, dirent.name)
    try {
      const st = fs.statSync(fullPath)
      const isDirectory = st.isDirectory()
      const rawExt = path.extname(dirent.name)
      entries.push({
        name: dirent.name,
        path: fullPath,
        isDirectory,
        size: isDirectory ? 0 : st.size,
        modifiedAt: st.mtimeMs,
        ext: isDirectory ? '' : rawExt.replace('.', '').toLowerCase(),
        // 双重判定：点开头（Unix 习惯）或 Windows 真实隐藏属性
        isHidden: dirent.name.startsWith('.') || isWindowsHidden(fullPath),
      })
    } catch {
      // 单个条目无权限（如系统文件）时跳过，不影响整个目录
    }
  }

  // 文件夹优先，其次按名称自然序
  return entries.sort((a, b) => {
    if (a.isDirectory !== b.isDirectory) return a.isDirectory ? -1 : 1
    return a.name.localeCompare(b.name, 'zh-CN', { numeric: true, sensitivity: 'base' })
  })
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
      const finalName = resolveConflictName(targetInfo.resolved, path.basename(info.resolved))
      const dest = path.join(targetInfo.resolved, finalName)
      if (mode === 'copy') {
        fs.cpSync(info.resolved, dest, { recursive: true, force: false, errorOnExist: true })
      } else {
        fs.renameSync(info.resolved, dest)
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
