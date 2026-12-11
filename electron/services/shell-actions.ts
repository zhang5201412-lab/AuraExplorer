import { spawn } from 'node:child_process'
import fs from 'node:fs'

/**
 * Windows Shell 动作（v1.3.2）。
 *
 * 「打开方式…」必须调用系统原生弹窗，不能自己造一个列表 —— 设计师装的 PS/AI/浏览器
 * 都注册在 `HKEY_CLASSES_ROOT\\*\\shell\\...`，只有系统弹窗才能完整枚举。
 */

/** 校验目标存在（文件或目录） */
function assertExists(target: string): void {
  if (!fs.existsSync(target)) throw new Error('目标不存在')
}

/**
 * 呼出系统「选择打开应用」弹窗。
 * 等价于资源管理器右键 → 打开方式…
 */
export function openWith(target: string): void {
  assertExists(target)
  // rundll32 + shell32.dll,OpenAs_RunDLL 是唯一稳定的无 UI 依赖方式
  const child = spawn('rundll32.exe', ['shell32.dll,OpenAs_RunDLL', target], {
    detached: true,
    stdio: 'ignore',
    windowsHide: false,
  })
  child.unref()
}
