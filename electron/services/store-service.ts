import { app } from 'electron'
import fs from 'node:fs'
import path from 'node:path'
import { STORE_ALLOWED_KEYS, type StoreKey } from '../ipc-channels'

/** 数据目录：<userData>/data */
function dataDir(): string {
  const dir = path.join(app.getPath('userData'), 'data')
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true })
  return dir
}

function fileFor(key: string): string {
  if (!(STORE_ALLOWED_KEYS as readonly string[]).includes(key)) {
    throw new Error(`非法的 store key: ${key}`)
  }
  return path.join(dataDir(), `${key as StoreKey}.json`)
}

/**
 * 读取 JSON。文件不存在返回 null；
 * 内容损坏时备份为 <key>.corrupted.<ts>.json 并返回 null，避免崩溃。
 */
export function readStore<T = unknown>(key: string): T | null {
  const file = fileFor(key)
  if (!fs.existsSync(file)) return null
  try {
    const raw = fs.readFileSync(file, 'utf8')
    return JSON.parse(raw) as T
  } catch {
    try {
      const backup = file.replace(/\.json$/, `.corrupted.${Date.now()}.json`)
      fs.renameSync(file, backup)
    } catch {
      /* 备份失败不阻塞主流程 */
    }
    return null
  }
}

/** 原子写入：先写 .tmp 再 rename，避免断电产生半截文件 */
export function writeStore(key: string, value: unknown): void {
  const file = fileFor(key)
  const tmp = `${file}.tmp`
  fs.writeFileSync(tmp, JSON.stringify(value, null, 2), 'utf8')
  fs.renameSync(tmp, file)
}

export function getUserDataPath(): string {
  return app.getPath('userData')
}
