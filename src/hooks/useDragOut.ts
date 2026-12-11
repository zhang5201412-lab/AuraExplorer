import { useEffect } from 'react'
import { dragSession } from '../lib/drag-session'

/**
 * 把文件拖出到外部程序（v1.3.0 / BUG-025）。
 *
 * 触发边界（关键）：
 *   - 内部拖拽走 HTML5 DnD，能正常投放到子文件夹 / 侧栏 / 面包屑 / 快捷标签；
 *   - 只有当指针**拖出窗口边界**时，才判定用户想拖到外部程序，
 *     此时调用 `webContents.startDrag` 接管为系统级拖拽（PS / AI / 微信 / 桌面）。
 *   - 两者互斥：一旦进入系统拖拽，内部投放自然失效；未越过边界则内部投放不受影响。
 *
 * 另外在窗口边缘留 2px 容差，避免手抖误触发。
 */
export function useDragOut(onDragOut: (paths: string[]) => void) {
  useEffect(() => {
    const EDGE = 2

    const maybeStartOutbound = (e: DragEvent | MouseEvent) => {
      const payload = dragSession.get()
      if (!payload || payload.paths.length === 0) return

      const x = (e as MouseEvent).clientX
      const y = (e as MouseEvent).clientY
      const outside =
        x <= EDGE || y <= EDGE || x >= window.innerWidth - EDGE || y >= window.innerHeight - EDGE
      if (!outside) return

      // 先清会话，避免 startDrag 阻塞期间再次触发
      dragSession.end()
      onDragOut(payload.paths)
    }

    // dragleave/dragend 在离开窗口时也会触发，配合坐标判断更稳
    const onDragLeave = (e: DragEvent) => {
      if (e.relatedTarget) return
      maybeStartOutbound(e)
    }
    const onMouseMove = (e: MouseEvent) => {
      if (!dragSession.get()) return
      // 部分环境下拖出时不再派发 dragleave，用 mousemove 兜底
      if (e.buttons === 0) return
      maybeStartOutbound(e)
    }

    document.addEventListener('dragleave', onDragLeave)
    document.addEventListener('mousemove', onMouseMove)
    return () => {
      document.removeEventListener('dragleave', onDragLeave)
      document.removeEventListener('mousemove', onMouseMove)
    }
  }, [onDragOut])
}

export default useDragOut
