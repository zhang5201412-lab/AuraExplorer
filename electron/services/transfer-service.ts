import path from 'node:path'
import { BrowserWindow } from 'electron'
import { Worker } from 'node:worker_threads'
import { IPC } from '../ipc-channels'
import type { OperationResult } from '../../src/types/ipc'
import type {
  TransferJobRequest,
  TransferMode,
  TransferProgress,
  TransferResult,
  TransferWorkerEvent,
} from '../shared/transfer-types'

/**
 * 传输任务调度：主进程只负责创建工作线程、转发进度和汇总结果。
 * 所有大文件读写都在 worker_threads 中完成，窗口事件循环全程不阻塞（BUG-030）。
 */

interface ActiveJob {
  worker: Worker
  cancelFlag: Int32Array
  resolve: (result: OperationResult) => void
}

let jobSeq = 0
const activeJobs = new Map<string, ActiveJob>()

function workerScript(): string {
  // 开发 / 打包产物都在 dist-electron 下，与 main.js 同目录
  return path.join(__dirname, 'transfer-worker.js')
}

function broadcast(channel: string, payload: unknown): void {
  for (const win of BrowserWindow.getAllWindows()) {
    if (!win.isDestroyed()) win.webContents.send(channel, payload)
  }
}

/** 启动一次复制/移动；返回与旧 API 完全一致的 OperationResult */
export function startTransfer(
  sources: string[],
  targetDir: string,
  mode: TransferMode,
): Promise<OperationResult> {
  jobSeq += 1
  const jobId = `transfer-${Date.now()}-${jobSeq}`
  const cancelBuffer = new SharedArrayBuffer(Int32Array.BYTES_PER_ELEMENT)
  const cancelFlag = new Int32Array(cancelBuffer)

  return new Promise<OperationResult>((resolve) => {
    const request: TransferJobRequest = {
      jobId,
      mode,
      sources: sources.filter((p) => typeof p === 'string' && p.length > 0),
      targetDir,
      cancelFlag: cancelBuffer,
    }

    let worker: Worker
    try {
      worker = new Worker(workerScript(), { workerData: request })
    } catch (err) {
      resolve({
        ok: false,
        failed: [{ path: targetDir, reason: err instanceof Error ? err.message : String(err) }],
      })
      return
    }

    const job: ActiveJob = { worker, cancelFlag, resolve }
    activeJobs.set(jobId, job)

    const finish = (result: OperationResult): void => {
      if (!activeJobs.delete(jobId)) return
      broadcast(IPC.fs.transferDone, { jobId, ...result })
      void worker.terminate().catch(() => undefined)
      resolve(result)
    }

    worker.on('message', (msg: TransferWorkerEvent) => {
      if (msg.type === 'progress') {
        broadcast(IPC.fs.transferProgress, msg.payload satisfies TransferProgress)
        return
      }
      const payload: TransferResult = msg.payload
      finish({ ok: payload.ok, failed: payload.failed, cancelled: payload.cancelled })
    })

    worker.on('error', (err) => {
      finish({ ok: false, failed: [{ path: targetDir, reason: err.message }] })
    })

    worker.on('exit', (code) => {
      if (!activeJobs.has(jobId)) return
      finish({
        ok: false,
        failed: [{ path: targetDir, reason: `传输线程异常退出（code=${code}）` }],
      })
    })
  })
}

/** 取消任务：只置共享标志，由 worker 清理残缺文件后回报结果 */
export function cancelTransfer(jobId?: string): boolean {
  if (jobId) {
    const job = activeJobs.get(jobId)
    if (!job) return false
    Atomics.store(job.cancelFlag, 0, 1)
    return true
  }
  if (activeJobs.size === 0) return false
  for (const job of activeJobs.values()) Atomics.store(job.cancelFlag, 0, 1)
  return true
}

/**
 * 应用退出前取消全部任务，避免残留 worker（v1.4.1 加固）。
 *
 * 退出路径上绝不能因为某个 worker 卡在磁盘 IO 而挂住进程：
 * 每个 worker 的 terminate 都加 800ms 上限，超时直接放弃等待，
 * 由 main.ts 的看门狗做最终兜底。
 */
export async function cancelAllTransfers(): Promise<void> {
  const jobs = [...activeJobs.values()]
  activeJobs.clear()
  for (const job of jobs) Atomics.store(job.cancelFlag, 0, 1)
  await Promise.all(
    jobs.map(async (job) => {
      try {
        await Promise.race([
          job.worker.terminate(),
          new Promise<void>((resolve) => {
            const timer = setTimeout(resolve, 800)
            if (typeof timer.unref === 'function') timer.unref()
          }),
        ])
      } catch {
        /* 退出阶段不阻塞 */
      }
    }),
  )
}
