import fs from 'node:fs'
import path from 'node:path'
import type { BatchRenameResult, RenameItemResult } from '../../src/types/ipc'
import type { RenameOptions } from '../../src/types/models'

/**
 * 批量重命名执行（主进程）。
 *
 * 铁律：
 *  1. 绝不改扩展名 —— 只对主文件名做变换，扩展名原样保留。
 *  2. 绝不误覆盖 —— 目标已存在时自动追加 (1)(2)…，冲突不失败只顺延。
 *  3. 全部预检通过才执行 —— 任何一条非法（含禁用字符/空名）整批拒绝，不产生半成品。
 *  4. 每条独立 rename，失败收集后汇总返回，不回滚已成功的（避免二次混乱）。
 */

/** Windows 非法字符 + 保留名 */
const ILLEGAL = /[<>:"/\\|?*\u0000-\u001f]/
const RESERVED = new Set(['CON', 'PRN', 'AUX', 'NUL', 'COM1', 'COM2', 'LPT1', 'LPT2'])

/** 拆分主名与扩展名（.env 这种以点开头的视为无扩展名） */
export function splitName(name: string): { base: string; ext: string } {
  const dot = name.lastIndexOf('.')
  if (dot <= 0) return { base: name, ext: '' }
  return { base: name.slice(0, dot), ext: name.slice(dot) }
}

/** 校验单个主文件名合法性 */
export function validateBase(base: string): string | null {
  if (!base.trim()) return '名称为空'
  if (ILLEGAL.test(base)) return '包含非法字符 < > : " / \\ | ? *'
  if (RESERVED.has(base.split('.')[0]?.toUpperCase() ?? '')) return '系统保留名'
  if (base.length > 200) return '名称过长'
  return null
}

/** 按配置生成新主名（不含扩展名） */
export function buildNewBase(oldName: string, options: RenameOptions, index: number): string {
  const { base } = splitName(oldName)

  switch (options.mode) {
    case 'affix':
      return `${options.prefix}${base}${options.suffix}`
    case 'replace':
      // 空查找串会让 replaceAll 在每字符间插入，必须拦截
      if (!options.find) return base
      return base.split(options.find).join(options.replaceWith)
    case 'sequence': {
      const n = String(options.startAt + index).padStart(Math.max(1, options.padding), '0')
      return `${options.baseName}_${n}`
    }
    default:
      return base
  }
}

/**
 * 生成不冲突的完整文件名（同目录下）。
 *
 * 关键：必须排除"文件名与自己相同"这种情况。
 * 例如 a.txt 经配置后仍叫 a.txt，`fs.existsSync` 会命中它自己，
 * 若不加 selfPath 判断就会被误改成 a (1).txt（BUG-011）。
 */
function uniqueTarget(
  dir: string,
  base: string,
  ext: string,
  taken: Set<string>,
  selfPath: string,
): string {
  const selfKey = selfPath.toLowerCase()
  let candidate = `${base}${ext}`
  let i = 1

  while (true) {
    const full = path.join(dir, candidate)
    const key = candidate.toLowerCase()

    // 目标就是文件当前的名字 → 直接可用，不算冲突
    if (full.toLowerCase() === selfKey) {
      taken.add(key)
      return full
    }
    if (!taken.has(key) && !fs.existsSync(full)) {
      taken.add(key)
      return full
    }

    candidate = `${base} (${i})${ext}`
    i += 1
    if (i > 9999) throw new Error('同名文件过多，无法生成新名称')
  }
}

/**
 * 执行批量重命名。
 * @param paths 待重命名的文件绝对路径（同一目录内）
 */
export function executeBatchRename(paths: string[], options: RenameOptions): BatchRenameResult {
  if (!Array.isArray(paths) || paths.length === 0) throw new Error('未选择任何文件')

  // ---- 预检 ----
  const plans: { from: string; dir: string; base: string; ext: string; index: number }[] = []
  for (let i = 0; i < paths.length; i += 1) {
    const p = paths[i]
    if (typeof p !== 'string' || !p) throw new Error('路径参数非法')

    let st: fs.Stats
    try {
      st = fs.statSync(p)
    } catch {
      throw new Error(`文件不存在：${path.basename(p)}`)
    }
    if (st.isDirectory()) throw new Error(`暂只支持文件：${path.basename(p)}`)

    const oldName = path.basename(p)
    const { ext } = splitName(oldName)
    const newBase = buildNewBase(oldName, options, i)

    const err = validateBase(newBase)
    if (err) throw new Error(`「${oldName}」→「${newBase}」${err}`)

    plans.push({ from: p, dir: path.dirname(p), base: newBase, ext, index: i })
  }

  // ---- 执行 ----
  const results: RenameItemResult[] = []
  const taken = new Set<string>()

  for (const plan of plans) {
    const oldName = path.basename(plan.from)
    try {
      const target = uniqueTarget(plan.dir, plan.base, plan.ext, taken, plan.from)
      const newName = path.basename(target)

      // 大小写不敏感比较：Windows 下 A.TXT 与 a.txt 是同一个文件
      if (target.toLowerCase() === plan.from.toLowerCase()) {
        results.push({ path: plan.from, oldName, newName: oldName, ok: true, unchanged: true })
        continue
      }

      fs.renameSync(plan.from, target)
      results.push({ path: target, oldName, newName, ok: true, unchanged: false })
    } catch (err) {
      results.push({
        path: plan.from,
        oldName,
        newName: '',
        ok: false,
        unchanged: false,
        reason: err instanceof Error ? err.message : String(err),
      })
    }
  }

  const failed = results.filter((r) => !r.ok)
  return {
    ok: failed.length === 0,
    renamed: results.filter((r) => r.ok && !r.unchanged).length,
    results,
    failed: failed.map((r) => ({ path: r.path, reason: r.reason ?? '未知错误' })),
  }
}