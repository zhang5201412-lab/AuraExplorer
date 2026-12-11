import { parentPort, workerData } from 'node:worker_threads'
import fs from 'node:fs/promises'
import path from 'node:path'
import crypto from 'node:crypto'
import type {
  TransferFailure,
  TransferJobRequest,
  TransferProgress,
  TransferResult,
  TransferWorkerEvent,
} from '../shared/transfer-types'

/**
 * 后台文件传输工作线程（BUG-030）。
 *
 * 铁律：
 *  - 主进程绝不执行任何 *Sync 文件拷贝/移动；
 *  - 4MB 分块流式读写，逐块检查共享内存取消标志；
 *  - 跨盘移动 = 流式复制 + 源/目标 SHA-256 校验一致后才删源；
 *  - 取消时清理本次创建的残缺目标，已 rename 成功的项保持完整。
 */

const CHUNK_SIZE = 4 * 1024 * 1024
const PROGRESS_INTERVAL = 150

const job = workerData as TransferJobRequest
const cancelFlag = new Int32Array(job.cancelFlag)

class CancelledError extends Error {
  constructor() {
    super('用户已取消')
    this.name = 'CancelledError'
  }
}

interface PlannedFile {
  src: string
  dest: string
  size: number
  name: string
}

interface PlannedDir {
  src: string
  dest: string
}

interface PlannedSource {
  src: string
  dest: string
  files: PlannedFile[]
  dirs: PlannedDir[]
  /** rename 成功（源已消失），取消/失败时不得删除目标 */
  renamed: boolean
  /** 本次成功完成，移动阶段结束后才允许删源 */
  complete: boolean
}

interface Plan {
  sources: PlannedSource[]
  totalFiles: number
  totalBytes: number
  sameDevice: boolean
}

let completedFiles = 0
let transferredBytes = 0
let lastPostAt = 0
let currentFile = ''

function post(event: TransferWorkerEvent): void {
  parentPort?.postMessage(event)
}

function emitProgress(force = false): void {
  const now = Date.now()
  if (!force && now - lastPostAt < PROGRESS_INTERVAL) return
  lastPostAt = now
  const elapsed = Math.max(0.001, (now - startedAt) / 1000)
  const payload: TransferProgress = {
    jobId: job.jobId,
    mode: job.mode,
    currentFile,
    completedFiles,
    totalFiles: plan?.totalFiles ?? 0,
    transferredBytes,
    totalBytes: plan?.totalBytes ?? 0,
    percent: plan && plan.totalBytes > 0 ? Math.min(100, (transferredBytes / plan.totalBytes) * 100) : 0,
    speedMbps: transferredBytes / elapsed / (1024 * 1024),
    startedAt,
  }
  post({ type: 'progress', payload })
}

const startedAt = Date.now()
let plan: Plan | null = null

function checkCancel(): void {
  if (Atomics.load(cancelFlag, 0) === 1) throw new CancelledError()
}

function normalize(p: string): string {
  const resolved = path.win32.resolve(path.win32.normalize(p))
  return resolved.length > 3 && resolved.endsWith('\\') ? resolved.slice(0, -1) : resolved
}

async function exists(p: string): Promise<boolean> {
  try {
    await fs.access(p)
    return true
  } catch {
    return false
  }
}

/** 目标目录内生成不冲突的名称，保持原有 (1)/(2) 语义 */
async function conflictName(targetDir: string, name: string): Promise<string> {
  const ext = path.win32.extname(name)
  const base = ext ? name.slice(0, -ext.length) : name
  let candidate = name
  let i = 1
  while (await exists(path.win32.join(targetDir, candidate))) {
    candidate = `${base} (${i})${ext}`
    i += 1
    if (i > 9999) throw new Error('同名文件过多，无法生成新名称')
  }
  return candidate
}

function isInside(child: string, parent: string): boolean {
  const a = normalize(child).toLowerCase()
  const b = normalize(parent).toLowerCase()
  return a === b || a.startsWith(b.endsWith('\\') ? b : `${b}\\`)
}

/** 递归枚举普通文件与目录；跳过符号链接，避免环与越界 */
async function walk(source: string, relative = ''): Promise<{ files: PlannedFile[]; dirs: PlannedDir[] }> {
  const files: PlannedFile[] = []
  const dirs: PlannedDir[] = []
  const stack: { abs: string; rel: string }[] = [{ abs: source, rel: relative }]

  while (stack.length) {
    checkCancel()
    const { abs, rel } = stack.pop()!
    const entries = await fs.readdir(abs, { withFileTypes: true })
    // 目录优先，保证创建顺序稳定
    entries.sort((a, b) => Number(b.isDirectory()) - Number(a.isDirectory()))
    for (const entry of entries) {
      if (entry.isSymbolicLink()) continue
      const childAbs = path.win32.join(abs, entry.name)
      const childRel = rel ? path.win32.join(rel, entry.name) : entry.name
      if (entry.isDirectory()) {
        dirs.push({ src: childAbs, dest: childRel })
        stack.push({ abs: childAbs, rel: childRel })
      } else if (entry.isFile()) {
        let size = 0
        try {
          size = (await fs.stat(childAbs)).size
        } catch {
          /* 无权限的单个文件按 0 计，复制阶段仍会报错并逐项汇总 */
        }
        files.push({ src: childAbs, dest: childRel, size, name: entry.name })
      }
    }
  }
  return { files, dirs }
}

async function buildPlan(): Promise<Plan> {
  const targetDir = normalize(job.targetDir)
  const targetStat = await fs.stat(targetDir)
  if (!targetStat.isDirectory()) throw new Error('目标目录不存在或不是文件夹')

  const result: Plan = { sources: [], totalFiles: 0, totalBytes: 0, sameDevice: false }

  if (job.sources.length > 0) {
    const srcStat = await fs.stat(job.sources[0]).catch(() => null)
    result.sameDevice = !!srcStat && srcStat.dev === targetStat.dev
  }

  for (const raw of job.sources) {
    checkCancel()
    const src = normalize(raw)
    const info = await fs.stat(src)
    const srcIsDir = info.isDirectory()

    if (normalize(path.win32.dirname(src)).toLowerCase() === targetDir.toLowerCase()) {
      throw new Error('源与目标目录相同')
    }
    if (job.mode === 'move' && isInside(targetDir, src)) {
      throw new Error('不能把文件夹移动到它自己的子文件夹里')
    }

    const name = await conflictName(targetDir, path.win32.basename(src))
    const dest = path.win32.join(targetDir, name)

    if (srcIsDir) {
      const { files, dirs } = await walk(src)
      result.sources.push({
        src,
        dest,
        dirs,
        files: files.map((f) => ({
          src: f.src,
          dest: path.win32.join(dest, f.dest),
          size: f.size,
          name: f.name,
        })),
        renamed: false,
        complete: false,
      })
      result.totalFiles += files.length
      result.totalBytes += files.reduce((sum, f) => sum + f.size, 0)
    } else {
      result.sources.push({
        src,
        dest,
        dirs: [],
        files: [{ src, dest, size: info.size, name: path.win32.basename(src) }],
        renamed: false,
        complete: false,
      })
      result.totalFiles += 1
      result.totalBytes += info.size
    }
  }
  return result
}

/** 4MB 分块流式复制；verify=true 时读回目标并比对 SHA-256（跨盘移动用） */
async function copyChunked(src: string, dest: string, verify: boolean): Promise<void> {
  await fs.mkdir(path.win32.dirname(dest), { recursive: true })
  const srcHandle = await fs.open(src, 'r')
  let destHandle: Awaited<ReturnType<typeof fs.open>> | null = null
  try {
    const sourceHash = verify ? crypto.createHash('sha256') : null
    const destHash = verify ? crypto.createHash('sha256') : null
    const buffer = Buffer.allocUnsafe(CHUNK_SIZE)
    destHandle = await fs.open(dest, 'wx', 0o600)
    let offset = 0
    for (;;) {
      checkCancel()
      const { bytesRead } = await srcHandle.read(buffer, 0, CHUNK_SIZE, offset)
      if (bytesRead === 0) break
      await destHandle.write(buffer, 0, bytesRead, offset)
      if (sourceHash) sourceHash.update(buffer.subarray(0, bytesRead))
      transferredBytes += bytesRead
      offset += bytesRead
      emitProgress()
    }
    await destHandle.sync()

    if (verify && sourceHash && destHash) {
      checkCancel()
      const readBack = Buffer.allocUnsafe(CHUNK_SIZE)
      const verifyHandle = await fs.open(dest, 'r')
      try {
        let readOffset = 0
        for (;;) {
          const { bytesRead } = await verifyHandle.read(readBack, 0, CHUNK_SIZE, readOffset)
          if (bytesRead === 0) break
          destHash.update(readBack.subarray(0, bytesRead))
          readOffset += bytesRead
        }
      } finally {
        await verifyHandle.close()
      }
      if (sourceHash.digest('hex') !== destHash.digest('hex')) {
        throw new Error('复制校验失败，目标文件与源文件不一致')
      }
    }
  } finally {
    await srcHandle.close()
    if (destHandle) await destHandle.close()
  }
}

/** 清理某次任务创建的目标。renamed 源已整体搬走，绝不能删除。 */
async function cleanupSource(source: PlannedSource): Promise<void> {
  if (source.renamed) return
  try {
    await fs.rm(source.dest, { recursive: true, force: true })
  } catch {
    /* 残缺文件清理失败不阻断其他任务，交由用户手动处理 */
  }
}

async function runJob(): Promise<void> {
  const failures: TransferFailure[] = []

  try {
    plan = await buildPlan()
    currentFile = plan.sources[0]?.files[0]?.name ?? path.win32.basename(job.sources[0] ?? '')
    emitProgress(true)

    for (const source of plan.sources) {
      try {
        checkCancel()
        currentFile = path.win32.basename(source.src)

        // 先建目录骨架（网格/列表复制后目标结构完整）
        for (const dir of source.dirs) {
          checkCancel()
          await fs.mkdir(path.win32.join(source.dest, dir.dest), { recursive: true })
        }
        if (!source.files.length) await fs.mkdir(source.dest, { recursive: true })

        let sourceOk = true
        for (const file of source.files) {
          try {
            checkCancel()
            currentFile = file.name
            await fs.mkdir(path.win32.dirname(file.dest), { recursive: true })
            let counted = false

            if (job.mode === 'move' && plan.sameDevice) {
              // 同盘：系统级原子改名，零字节拷贝
              try {
                await fs.rename(file.src, file.dest)
                source.renamed = true
                transferredBytes += file.size
                counted = true
                emitProgress()
              } catch (err) {
                const code = (err as NodeJS.ErrnoException).code
                if (code === 'EXDEV' || code === 'EACCES' || code === 'EPERM') {
                  await copyChunked(file.src, file.dest, true)
                } else {
                  throw err
                }
              }
            } else {
              // 复制 / 跨盘移动：分块流式 + 校验
              await copyChunked(file.src, file.dest, job.mode === 'move')
            }
            if (!counted) {
              completedFiles += 1
              emitProgress()
            }
          } catch (err) {
            if (err instanceof CancelledError) throw err
            sourceOk = false
            failures.push({
              path: file.src,
              reason: err instanceof Error ? err.message : String(err),
            })
          }
        }

        if (!sourceOk) {
          await cleanupSource(source)
          continue
        }

        source.complete = true
        emitProgress(true)
      } catch (err) {
        if (err instanceof CancelledError) throw err
        failures.push({
          path: source.src,
          reason: err instanceof Error ? err.message : String(err),
        })
        await cleanupSource(source)
      }
    }

    // 移动：全部文件复制/改名成功后才删源，逐项独立，单项失败不阻断其余
    if (job.mode === 'move') {
      for (const source of plan.sources) {
        if (!source.complete) continue
        try {
          checkCancel()
          await fs.rm(source.src, { recursive: true, force: true })
        } catch (err) {
          failures.push({
            path: source.src,
            reason: `源文件删除失败：${err instanceof Error ? err.message : String(err)}`,
          })
        }
      }
    }

    const result: TransferResult = {
      jobId: job.jobId,
      ok: failures.length === 0,
      cancelled: false,
      failed: failures,
    }
    post({ type: 'done', payload: result })
  } catch (err) {
    if (plan) {
      for (const source of plan.sources) await cleanupSource(source)
    }
    const cancelled = err instanceof CancelledError
    const reason = err instanceof Error ? err.message : String(err)
    const result: TransferResult = {
      jobId: job.jobId,
      ok: false,
      cancelled,
      failed: plan
        ? plan.sources.map((s) => ({ path: s.src, reason: cancelled ? '已取消' : reason }))
        : [{ path: job.sources[0] ?? '', reason }],
    }
    post({ type: 'done', payload: result })
  }
}

void runJob()
