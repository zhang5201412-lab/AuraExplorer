/** 主进程 / 后台工作线程共用的传输协议类型（零第三方依赖）。 */

export type TransferMode = 'copy' | 'move'

export interface TransferJobRequest {
  jobId: string
  mode: TransferMode
  sources: string[]
  targetDir: string
  /** 共享内存取消标志：worker 每写完一个分块检查一次，无需等待消息队列 */
  cancelFlag: SharedArrayBuffer
}

export interface TransferProgress {
  jobId: string
  mode: TransferMode
  /** 正在处理的文件名（非全路径），供进度卡片展示 */
  currentFile: string
  completedFiles: number
  totalFiles: number
  transferredBytes: number
  totalBytes: number
  percent: number
  /** 实时速率，MB/s */
  speedMbps: number
  /** 主进程记录的任务开始时间；渲染进程据此决定是否弹出浮窗 */
  startedAt: number
}

export interface TransferFailure {
  path: string
  reason: string
}

export interface TransferResult {
  jobId: string
  ok: boolean
  cancelled: boolean
  failed: TransferFailure[]
}

export type TransferWorkerEvent =
  | { type: 'progress'; payload: TransferProgress }
  | { type: 'done'; payload: TransferResult }
