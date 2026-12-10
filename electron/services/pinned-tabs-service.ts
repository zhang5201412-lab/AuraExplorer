import { app } from 'electron'
import fs from 'node:fs'
import path from 'node:path'
import type { PinnedTab, PinnedTabsFile } from '../../src/types/models'
/**
 * 常驻标签持久化服务。
 *
 * 存储位置：<userData>/pinned-tabs.json（与 data/ 目录区分开，便于用户定位）
 *
 * 可靠性设计：
 *  1. 原子写入 —— 先写 <file>.tmp 再 rename 覆盖，避免断电/崩溃产生半截 JSON。
 *  2. 损坏降级 —— 读取失败或 JSON 非法时，把原文件备份为 <file>.bak 并返回空列表，
 *     保证软件永远能打开，不会因为一个坏文件而卡死在启动阶段。
 *  3. 结构校验 —— 逐条校验必需字段，丢弃非法条目而非整体失败。
 */

const FILE_NAME = 'pinned-tabs.json'
const CURRENT_VERSION = 1

export function pinnedTabsFile(): string {
  return path.join(app.getPath('userData'), FILE_NAME)
}

function emptyFile(): PinnedTabsFile {
  return { version: CURRENT_VERSION, updatedAt: new Date().toISOString(), tabs: [] }
}

/** 单条标签的结构校验；非法返回 null 由调用方丢弃 */
function sanitizeTab(raw: unknown, index: number): PinnedTab | null {
  if (!raw || typeof raw !== 'object') return null
  const t = raw as Record<string, unknown>

  const pathValue = typeof t.path === 'string' ? t.path.trim() : ''
  if (!pathValue) return null

  const alias = typeof t.alias === 'string' && t.alias.trim() ? t.alias.trim().slice(0, 32) : pathValue
  const color = typeof t.color === 'string' ? t.color : 'blue'
  const id = typeof t.id === 'string' && t.id ? t.id : `pin_${Date.now()}_${index}`
  const order = typeof t.order === 'number' && Number.isFinite(t.order) ? t.order : index
  const createdAt =
    typeof t.createdAt === 'string' && t.createdAt ? t.createdAt : new Date().toISOString()

  return { id, path: pathValue, alias, color: color as PinnedTab['color'], order, createdAt }
}

/** 读取标签列表。任何异常都降级为空列表，绝不抛出。 */
export function readPinnedTabs(): PinnedTabsFile {
  const file = pinnedTabsFile()

  if (!fs.existsSync(file)) return emptyFile()

  let raw: string
  try {
    raw = fs.readFileSync(file, 'utf8')
  } catch {
    return emptyFile()
  }

  // 空文件（0 字节）视为首次运行，不备份
  if (!raw.trim()) return emptyFile()

  let parsed: unknown
  try {
    parsed = JSON.parse(raw)
  } catch {
    backupCorrupted(file)
    return emptyFile()
  }

  const obj = parsed as Partial<PinnedTabsFile> | null
  if (!obj || !Array.isArray(obj.tabs)) {
    backupCorrupted(file)
    return emptyFile()
  }

  const tabs = obj.tabs
    .map((t, i) => sanitizeTab(t, i))
    .filter((t): t is PinnedTab => t !== null)

  // 去重（同路径只保留第一条）+ 重排 order
  const seen = new Set<string>()
  const deduped: PinnedTab[] = []
  for (const t of tabs.sort((a, b) => a.order - b.order)) {
    const key = normPath(t.path)
    if (seen.has(key)) continue
    seen.add(key)
    deduped.push({ ...t, order: deduped.length })
  }

  return {
    version: typeof obj.version === 'number' ? obj.version : CURRENT_VERSION,
    updatedAt: typeof obj.updatedAt === 'string' ? obj.updatedAt : new Date().toISOString(),
    tabs: deduped,
  }
}

/** 原子写入标签列表 */
export function writePinnedTabs(tabs: PinnedTab[]): PinnedTabsFile {
  const payload: PinnedTabsFile = {
    version: CURRENT_VERSION,
    updatedAt: new Date().toISOString(),
    // 写入前统一重排 order，保证 0..n-1 连续
    tabs: tabs.map((t, i) => ({ ...t, order: i })),
  }

  const file = pinnedTabsFile()
  const tmp = `${file}.tmp`
  const json = JSON.stringify(payload, null, 2)

  fs.writeFileSync(tmp, json, 'utf8')
  try {
    fs.renameSync(tmp, file)
  } catch (err) {
    // rename 在某些杀软/占用场景会失败，兜底清理 tmp 后抛出，让上层提示用户
    try {
      fs.unlinkSync(tmp)
    } catch {
      /* 忽略清理失败 */
    }
    throw err
  }

  return payload
}

/** 备份损坏文件为 <name>.bak（同名已存在时加时间戳，避免覆盖上次证据） */
function backupCorrupted(file: string): void {
  try {
    const bak = file.replace(/\.json$/, '.bak')
    if (fs.existsSync(bak)) {
      fs.renameSync(bak, file.replace(/\.json$/, `.bak.${Date.now()}`))
    }
    fs.renameSync(file, bak)
  } catch {
    /* 备份失败不影响主流程 */
  }
}

/** 路径归一化：统一分隔符、去末尾分隔符、小写（Windows 大小写不敏感） */
export function normPath(p: string): string {
  return p.replace(/\//g, '\\').replace(/\\+$/, '').toLowerCase()
}
