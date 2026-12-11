import fs from 'node:fs'
import path from 'node:path'
import zlib from 'node:zlib'

/**
 * 零依赖 ZIP 读写（v1.3.2）。
 *
 * 为什么自己写：
 *   AGENTS 技术红线禁止原生编译依赖（`archiver`/`yauzl` 中的原生加速部分、
 *   `node-stream-zip` 可用但无 compress），PowerShell 的 Compress-Archive 又慢且受策略限制。
 *   ZIP 格式本身很简单（本地头 + 中央目录 + EOCD），配合 Node 内置 zlib 就能写出
 *   **DEFLATE 压缩**的标准 zip，任何解压软件都能打开。
 *
 * 安全：解压时做 Zip-Slip 防护，任何解析出的路径必须仍在目标目录内。
 */

/* ---------------- CRC32 ---------------- */

const CRC_TABLE = (() => {
  const table = new Uint32Array(256)
  for (let i = 0; i < 256; i += 1) {
    let c = i
    for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1
    table[i] = c >>> 0
  }
  return table
})()

function crc32(buf: Buffer): number {
  let c = 0xffffffff
  for (let i = 0; i < buf.length; i += 1) c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8)
  return (c ^ 0xffffffff) >>> 0
}

/* ---------------- 写入 ---------------- */

interface ZipEntryInput {
  /** zip 内相对路径，统一用 / */
  name: string
  data: Buffer
  isDirectory: boolean
  /** DOS 时间，可选 */
  mtime: Date
}

function dosTime(date: Date): { time: number; date: number } {
  const year = Math.max(1980, date.getFullYear())
  return {
    time: ((date.getHours() & 0x1f) << 11) | ((date.getMinutes() & 0x3f) << 5) | ((date.getSeconds() / 2) & 0x1f),
    date: (((year - 1980) & 0x7f) << 9) | ((date.getMonth() + 1) << 5) | (date.getDate() & 0x1f),
  }
}

/** 收集待压缩条目（递归目录） */
function collectEntries(root: string, baseName: string): ZipEntryInput[] {
  const out: ZipEntryInput[] = []

  const walk = (abs: string, rel: string): void => {
    const st = fs.lstatSync(abs)
    if (st.isDirectory()) {
      out.push({ name: `${rel}/`, data: Buffer.alloc(0), isDirectory: true, mtime: st.mtime })
      for (const name of fs.readdirSync(abs)) walk(path.join(abs, name), `${rel}/${name}`)
      return
    }
    if (!st.isFile()) return // 跳过符号链接/设备，避免把系统对象打进包
    out.push({ name: rel, data: fs.readFileSync(abs), isDirectory: false, mtime: st.mtime })
  }

  const st = fs.lstatSync(root)
  if (st.isDirectory()) {
    walk(root, baseName)
  } else {
    out.push({ name: baseName, data: fs.readFileSync(root), isDirectory: false, mtime: st.mtime })
  }
  return out
}

/**
 * 把一组文件/文件夹压缩为 zip。
 * @returns 生成的 zip 绝对路径
 */
export function createZip(sources: string[], targetDir: string): { zipPath: string; entries: number } {
  if (sources.length === 0) throw new Error('没有可压缩的项目')
  const dirInfo = fs.statSync(targetDir)
  if (!dirInfo.isDirectory()) throw new Error('目标目录不存在')

  // 命名：单个文件去掉原扩展名（a.pdf → a.zip），单个文件夹用文件夹名，多个用所在文件夹名
  const rawName = (src: string): string => {
    const trimmed = src.replace(/[\\/]+$/, '')
    const base = path.basename(trimmed)
    try {
      return fs.statSync(trimmed).isDirectory() ? base : path.basename(base, path.extname(base)) || base
    } catch {
      return base
    }
  }
  const baseName =
    sources.length === 1
      ? rawName(sources[0])
      : path.basename(targetDir.replace(/[\\/]+$/, '')) || 'archive'

  let fileName = `${baseName}.zip`
  let i = 1
  while (fs.existsSync(path.join(targetDir, fileName))) {
    fileName = `${baseName} (${i}).zip`
    i += 1
    if (i > 9999) throw new Error('同名压缩包过多')
  }
  const zipPath = path.join(targetDir, fileName)

  const entries: ZipEntryInput[] = []
  for (const src of sources) {
    if (!fs.existsSync(src)) continue
    entries.push(...collectEntries(src, path.basename(src.replace(/[\\/]+$/, ''))))
  }
  if (entries.length === 0) throw new Error('没有可压缩的项目')

  const chunks: Buffer[] = []
  const central: Buffer[] = []
  let offset = 0

  for (const entry of entries) {
    const nameBuf = Buffer.from(entry.name, 'utf8')
    const isDir = entry.isDirectory
    const comp = isDir ? Buffer.alloc(0) : zlib.deflateRawSync(entry.data, { level: 6 })
    const useDeflate = !isDir && comp.length < entry.data.length
    const body = useDeflate ? comp : entry.data
    const crc = isDir ? 0 : crc32(entry.data)
    const { time, date } = dosTime(entry.mtime)

    const local = Buffer.alloc(30)
    local.writeUInt32LE(0x04034b50, 0)
    local.writeUInt16LE(20, 4) // version needed
    local.writeUInt16LE(0x0800, 6) // UTF-8 文件名
    local.writeUInt16LE(useDeflate ? 8 : 0, 8)
    local.writeUInt16LE(time, 10)
    local.writeUInt16LE(date, 12)
    local.writeUInt32LE(crc, 14)
    local.writeUInt32LE(body.length, 18)
    local.writeUInt32LE(entry.data.length, 22)
    local.writeUInt16LE(nameBuf.length, 26)
    local.writeUInt16LE(0, 28)

    chunks.push(local, nameBuf, body)

    const cd = Buffer.alloc(46)
    cd.writeUInt32LE(0x02014b50, 0)
    cd.writeUInt16LE(20, 4) // version made by
    cd.writeUInt16LE(20, 6) // version needed
    cd.writeUInt16LE(0x0800, 8)
    cd.writeUInt16LE(useDeflate ? 8 : 0, 10)
    cd.writeUInt16LE(time, 12)
    cd.writeUInt16LE(date, 14)
    cd.writeUInt32LE(crc, 16)
    cd.writeUInt32LE(body.length, 20)
    cd.writeUInt32LE(entry.data.length, 24)
    cd.writeUInt16LE(nameBuf.length, 28)
    cd.writeUInt16LE(0, 30) // extra
    cd.writeUInt16LE(0, 32) // comment
    cd.writeUInt16LE(0, 34) // disk
    cd.writeUInt16LE(0, 36) // internal attrs
    cd.writeUInt32LE(isDir ? 0x10 : 0x20, 38) // external attrs
    cd.writeUInt32LE(offset, 42)
    central.push(cd, nameBuf)

    offset += local.length + nameBuf.length + body.length
  }

  const centralBuf = Buffer.concat(central)
  const eocd = Buffer.alloc(22)
  eocd.writeUInt32LE(0x06054b50, 0)
  eocd.writeUInt16LE(0, 4)
  eocd.writeUInt16LE(0, 6)
  eocd.writeUInt16LE(entries.length, 8)
  eocd.writeUInt16LE(entries.length, 10)
  eocd.writeUInt32LE(centralBuf.length, 12)
  eocd.writeUInt32LE(offset, 16)
  eocd.writeUInt16LE(0, 20)

  fs.writeFileSync(zipPath, Buffer.concat([...chunks, centralBuf, eocd]))
  return { zipPath, entries: entries.length }
}

/* ---------------- 解压 ---------------- */

/** 防止 Zip-Slip：确保解析后的路径仍在目标目录内 */
function safeJoin(targetDir: string, entryName: string): string | null {
  const normalized = entryName.replace(/\\/g, '/').replace(/^\/+/, '')
  if (!normalized) return null
  const abs = path.resolve(targetDir, normalized)
  const root = path.resolve(targetDir)
  if (abs !== root && !abs.startsWith(root + path.sep)) return null
  return abs
}

/** 从 EOCD 读取中央目录 */
function readCentralDirectory(buf: Buffer): { name: string; flag: number; method: number; crc: number; compSize: number; size: number; offset: number; isDir: boolean }[] {
  // EOCD 固定 22 字节，注释最多 65535，从尾部向前找签名
  let eocd = -1
  const minPos = Math.max(0, buf.length - 22 - 0xffff)
  for (let i = buf.length - 22; i >= minPos; i -= 1) {
    if (buf.readUInt32LE(i) === 0x06054b50) {
      eocd = i
      break
    }
  }
  if (eocd < 0) throw new Error('不是有效的 ZIP 文件（找不到目录区）')

  const count = buf.readUInt16LE(eocd + 10)
  const cdOffset = buf.readUInt32LE(eocd + 16)
  if (cdOffset === 0xffffffff || count === 0xffff) throw new Error('暂不支持 ZIP64 压缩包')

  const list: ReturnType<typeof readCentralDirectory> = []
  let p = cdOffset
  for (let i = 0; i < count; i += 1) {
    if (buf.readUInt32LE(p) !== 0x02014b50) break
    const flag = buf.readUInt16LE(p + 8)
    const method = buf.readUInt16LE(p + 10)
    const crc = buf.readUInt32LE(p + 16)
    const compSize = buf.readUInt32LE(p + 20)
    const size = buf.readUInt32LE(p + 24)
    const nameLen = buf.readUInt16LE(p + 28)
    const extraLen = buf.readUInt16LE(p + 30)
    const commentLen = buf.readUInt16LE(p + 32)
    const externalAttrs = buf.readUInt32LE(p + 38)
    const offset = buf.readUInt32LE(p + 42)
    const name = buf.toString('utf8', p + 46, p + 46 + nameLen)
    list.push({
      name,
      flag,
      method,
      crc,
      compSize,
      size,
      offset,
      isDir: name.endsWith('/') || (externalAttrs & 0x10) !== 0,
    })
    p += 46 + nameLen + extraLen + commentLen
  }
  return list
}

/**
 * 解压到同名子文件夹。
 * @returns 解压目录与文件数
 */
export function extractZip(zipPath: string, targetDir?: string): { dir: string; files: number } {
  const st = fs.statSync(zipPath)
  if (!st.isFile()) throw new Error('不是有效的压缩包')

  const parent = targetDir ?? path.dirname(zipPath)
  const base = path.basename(zipPath, path.extname(zipPath))
  let dirName = base
  let i = 1
  while (fs.existsSync(path.join(parent, dirName))) {
    dirName = `${base} (${i})`
    i += 1
  }
  const outDir = path.join(parent, dirName)

  const buf = fs.readFileSync(zipPath)
  const entries = readCentralDirectory(buf)
  if (entries.length === 0) throw new Error('压缩包内没有文件')

  fs.mkdirSync(outDir, { recursive: true })
  let files = 0

  for (const entry of entries) {
    const dest = safeJoin(outDir, entry.name)
    if (!dest) continue // 拦截越界路径

    if (entry.isDir) {
      fs.mkdirSync(dest, { recursive: true })
      continue
    }
    if ((entry.flag & 0x1) !== 0) continue // 加密条目跳过

    // 定位本地头，跳过文件名与扩展字段
    const lh = entry.offset
    if (buf.readUInt32LE(lh) !== 0x04034b50) continue
    const nameLen = buf.readUInt16LE(lh + 26)
    const extraLen = buf.readUInt16LE(lh + 28)
    const dataStart = lh + 30 + nameLen + extraLen
    const raw = buf.subarray(dataStart, dataStart + entry.compSize)

    let data: Buffer
    if (entry.method === 0) {
      data = Buffer.from(raw)
    } else if (entry.method === 8) {
      data = zlib.inflateRawSync(raw)
    } else {
      continue // 不支持的压缩算法
    }

    fs.mkdirSync(path.dirname(dest), { recursive: true })
    fs.writeFileSync(dest, data)
    files += 1
  }

  if (files === 0) {
    fs.rmSync(outDir, { recursive: true, force: true })
    throw new Error('压缩包内没有可解压的文件')
  }
  return { dir: outDir, files }
}
