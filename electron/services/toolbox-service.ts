import { app } from 'electron'
import fs from 'node:fs'
import path from 'node:path'
import type { ToolboxFile } from '../../src/types/models'

/**
 * 工具箱开关持久化。
 * 存储：<userData>/toolbox-settings.json
 *
 * 与 pinned-tabs-service 同款可靠性策略：
 *  原子写入（.tmp → rename）、损坏降级（备份 .bak）、结构校验。
 * 只记录"已关闭"的工具 id，新增工具默认开启 —— 这样后续加工具不需要迁移配置。
 */

const FILE_NAME = 'toolbox-settings.json'
const VERSION = 1

export function toolboxFile(): string {
  return path.join(app.getPath('userData'), FILE_NAME)
}

function emptyFile(): ToolboxFile {
  return { version: VERSION, updatedAt: new Date().toISOString(), disabled: [] }
}

export function readToolbox(): ToolboxFile {
  const file = toolboxFile()
  if (!fs.existsSync(file)) return emptyFile()

  let raw: string
  try {
    raw = fs.readFileSync(file, 'utf8')
  } catch {
    return emptyFile()
  }
  if (!raw.trim()) return emptyFile()

  let parsed: unknown
  try {
    parsed = JSON.parse(raw)
  } catch {
    backupCorrupted(file)
    return emptyFile()
  }

  const obj = parsed as Partial<ToolboxFile> | null
  if (!obj || !Array.isArray(obj.disabled)) {
    backupCorrupted(file)
    return emptyFile()
  }

  // 只保留字符串，去重
  const disabled = [...new Set(obj.disabled.filter((x): x is string => typeof x === 'string'))]

  return {
    version: typeof obj.version === 'number' ? obj.version : VERSION,
    updatedAt: typeof obj.updatedAt === 'string' ? obj.updatedAt : new Date().toISOString(),
    disabled,
  }
}

export function writeToolbox(file: ToolboxFile): ToolboxFile {
  const payload: ToolboxFile = {
    version: VERSION,
    updatedAt: new Date().toISOString(),
    disabled: [...new Set(file.disabled)],
  }

  const target = toolboxFile()
  const tmp = `${target}.tmp`
  fs.writeFileSync(tmp, JSON.stringify(payload, null, 2), 'utf8')
  try {
    fs.renameSync(tmp, target)
  } catch (err) {
    try {
      fs.unlinkSync(tmp)
    } catch {
      /* ignore */
    }
    throw err
  }
  return payload
}

function backupCorrupted(file: string): void {
  try {
    const bak = file.replace(/\.json$/, '.bak')
    if (fs.existsSync(bak)) fs.renameSync(bak, file.replace(/\.json$/, `.bak.${Date.now()}`))
    fs.renameSync(file, bak)
  } catch {
    /* ignore */
  }
}