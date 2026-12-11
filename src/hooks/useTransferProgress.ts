import { useCallback, useEffect, useRef, useState } from 'react'
import type { TransferProgress } from '../types/ipc'

const SHOW_DELAY_MS = 300
const SHOW_SIZE_BYTES = 5 * 1024 * 1024

/**
 * 订阅主进程推送的后台传输进度（BUG-030）。
 * 仅当任务超过 300ms 或总量 > 5MB 时才显示浮窗，小文件复制不打扰用户。
 */
export function useTransferProgress() {
  const [progress, setProgress] = useState<TransferProgress | null>(null)
  const [visible, setVisible] = useState(false)
  const visibleRef = useRef(false)

  const hide = useCallback(() => {
    visibleRef.current = false
    setVisible(false)
    setProgress(null)
  }, [])

  useEffect(() => {
    const offProgress = window.aura.fs.onTransferProgress((next) => {
      setProgress(next)
      if (
        !visibleRef.current &&
        (next.totalBytes > SHOW_SIZE_BYTES || Date.now() - next.startedAt > SHOW_DELAY_MS)
      ) {
        visibleRef.current = true
        setVisible(true)
      }
    })
    const offDone = window.aura.fs.onTransferDone(() => hide())
    return () => {
      offProgress()
      offDone()
    }
  }, [hide])

  const cancel = useCallback(async () => {
    const id = progress?.jobId
    if (!id) return
    await window.aura.fs.cancelTransfer(id)
  }, [progress?.jobId])

  return { progress, visible, cancel, hide }
}
