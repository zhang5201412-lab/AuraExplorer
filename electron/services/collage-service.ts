import { app, clipboard, dialog, nativeImage } from 'electron'
import fs from 'node:fs'
import path from 'node:path'
import type { OperationResult } from '../../src/types/ipc'

/**
 * 拼图导出服务。
 *
 * 渲染进程用 Canvas 2D 生成 dataURL，主进程只负责「落盘 / 剪贴板」两件事。
 * 这样既遵守了「渲染进程无 Node 能力」的安全基线，
 * 又避免了任何原生图像库（sharp / node-canvas）。
 */

/** dataURL 解析：返回 MIME 与 Buffer */
function decodeDataUrl(dataUrl: string): { mime: string; buffer: Buffer } {
  const m = /^data:(image\/(?:png|jpeg));base64,([\s\S]+)$/.exec(dataUrl)
  if (!m) throw new Error('图片数据格式非法（预期 PNG/JPG 的 base64 dataURL）')
  return { mime: m[1], buffer: Buffer.from(m[2], 'base64') }
}

/** 拼图默认文件名：Aura拼图_YYYYMMDD_HHmmss.ext */
export function buildCollageFileName(ext: 'png' | 'jpg', at = new Date()): string {
  const pad = (n: number) => String(n).padStart(2, '0')
  const stamp =
    `${at.getFullYear()}${pad(at.getMonth() + 1)}${pad(at.getDate())}` +
    `_${pad(at.getHours())}${pad(at.getMinutes())}${pad(at.getSeconds())}`
  return `Aura拼图_${stamp}.${ext}`
}

/**
 * 保存到指定目录（通常是当前浏览的文件夹）。
 * 同名已存在时追加 (1)(2)… 避免覆盖用户已有文件。
 */
export function saveCollageToDir(
  dir: string,
  dataUrl: string,
  format: 'png' | 'jpg',
): OperationResult {
  if (!dir) throw new Error('未指定保存目录')
  const st = (() => {
    try {
      return fs.statSync(dir)
    } catch {
      return null
    }
  })()
  if (!st || !st.isDirectory()) throw new Error('目标文件夹不存在或不可访问')

  const { buffer } = decodeDataUrl(dataUrl)

  const base = buildCollageFileName(format)
  const ext = path.extname(base)
  const stem = base.slice(0, -ext.length)

  let target = path.join(dir, base)
  let i = 1
  while (fs.existsSync(target)) {
    target = path.join(dir, `${stem} (${i})${ext}`)
    i += 1
    if (i > 9999) throw new Error('同名文件过多，无法生成新文件名')
  }

  // 写临时文件再改名，避免生成半截图片
  const tmp = `${target}.tmp`
  fs.writeFileSync(tmp, buffer)
  fs.renameSync(tmp, target)

  return { ok: true, path: target }
}

/** 另存为：系统保存对话框 */
export async function saveCollageAs(
  dataUrl: string,
  format: 'png' | 'jpg',
  defaultDir?: string,
): Promise<OperationResult> {
  const { buffer } = decodeDataUrl(dataUrl)

  const isPng = format === 'png'
  const fileName = buildCollageFileName(format)
  const startDir = defaultDir && fs.existsSync(defaultDir) ? defaultDir : app.getPath('pictures')

  const result = await dialog.showSaveDialog({
    title: '导出拼图',
    defaultPath: path.join(startDir, fileName),
    filters: isPng
      ? [{ name: 'PNG 图片', extensions: ['png'] }]
      : [{ name: 'JPG 图片', extensions: ['jpg', 'jpeg'] }],
    properties: ['createDirectory', 'showOverwriteConfirmation'],
  })

  if (result.canceled || !result.filePath) {
    return { ok: false, failed: [{ path: '', reason: '用户取消了保存' }] }
  }

  fs.writeFileSync(result.filePath, buffer)
  return { ok: true, path: result.filePath }
}

/**
 * 复制拼图到系统剪贴板。
 * clipboard.writeImage 需要 NativeImage，先 createFromDataURL 再写入。
 */
export function copyCollageToClipboard(dataUrl: string, format: 'png' | 'jpg'): OperationResult {
  decodeDataUrl(dataUrl) // 仅做格式校验，失败时抛出明确错误

  const image = nativeImage.createFromDataURL(dataUrl)
  if (image.isEmpty()) {
    // JPG dataURL 在部分平台下 createFromDataURL 可能返回空图，这里给出可读原因
    throw new Error(`剪贴板写入失败：无法解析 ${format.toUpperCase()} 图片数据`)
  }
  clipboard.writeImage(image)
  return { ok: true }
}