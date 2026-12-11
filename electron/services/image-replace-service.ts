import { app } from 'electron'
import { spawn } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import type { ImageReplaceLaunch } from '../../src/types/ipc'

/**
 * 内置原生工具「净图替换」（ImageReplace）启动器。
 *
 * 架构决策：ImageReplace 是 C# WinForms + GDI+ 程序，依赖精确的 DPI/厘米换算，
 * **严禁重写为 JS/Canvas**。这里只做「定位 exe → 校验 → detached 拉起」，
 * 业务逻辑全部留在原生进程内。
 *
 * 路径解析：
 *   开发模式 → <项目根>/tools/image-replace/dist/ImageReplace.exe
 *   生产模式 → <process.resourcesPath>/tools/ImageReplace.exe   （electron-builder extraResources）
 */

const EXE_NAME = 'ImageReplace.exe'

/** 解析可执行文件路径（导出以便诊断/测试） */
export function resolveImageReplacePath(): string {
  if (app.isPackaged) {
    return path.join(process.resourcesPath, 'tools', EXE_NAME)
  }
  // 开发模式：app.getAppPath() 即项目根目录
  return path.join(app.getAppPath(), 'tools', 'image-replace', 'dist', EXE_NAME)
}

/**
 * 拉起 ImageReplace。
 * @param folderPath 当前浏览的文件夹；空串表示「此电脑」，不传路径（保持原生默认行为）
 */
export function launchImageReplace(folderPath: string): ImageReplaceLaunch {
  const exePath = resolveImageReplacePath()

  if (!fs.existsSync(exePath)) {
    throw new Error(
      `未找到内置工具 ${EXE_NAME}：${exePath}\n请先在 tools/image-replace 执行 build.ps1 -Verify 编译。`,
    )
  }
  const st = fs.statSync(exePath)
  if (!st.isFile() || st.size === 0) {
    throw new Error(`内置工具文件异常（可能为空或被截断）：${exePath}`)
  }

  // 只有路径真实存在且是目录时才传参，避免把「此电脑」的空串传进去
  let target = ''
  if (typeof folderPath === 'string' && folderPath.trim()) {
    const candidate = path.resolve(folderPath)
    if (fs.existsSync(candidate) && fs.statSync(candidate).isDirectory()) {
      target = candidate
    }
  }

  const args = target ? [target] : []
  const child = spawn(exePath, args, {
    // detached：AuraExplorer 关闭后原生工具独立存活，互不牵连
    detached: true,
    stdio: 'ignore',
    windowsHide: false,
    cwd: target ? path.dirname(target) : path.dirname(exePath),
  })
  // 让父进程不再持有子进程句柄，避免僵尸进程
  child.unref()

  if (child.pid === undefined) {
    throw new Error('启动失败：未获得进程 ID')
  }

  return { exePath, withFolder: !!target, pid: child.pid }
}
