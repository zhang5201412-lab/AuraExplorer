import { useCallback, useEffect, useMemo, useState } from 'react'
import { AlertCircle, ArrowRight, Check, Loader2, Palette, X } from 'lucide-react'
import type { FileEntry } from '../../types/ipc'
import {
  DEFAULT_RENAME_OPTIONS,
  type RenameMode,
  type RenameOptions,
  type RenamePreviewItem,
} from '../../types/models'

/** 与主进程一致的扩展名拆分逻辑（.env 视为无扩展名） */
function splitName(name: string): { base: string; ext: string } {
  const dot = name.lastIndexOf('.')
  if (dot <= 0) return { base: name, ext: '' }
  return { base: name.slice(0, dot), ext: name.slice(dot) }
}

const ILLEGAL = /[<>:"/\\|?*\u0000-\u001f]/

/** 预览用的主名生成（与主进程 buildNewBase 同逻辑） */
function buildNewBase(oldName: string, o: RenameOptions, index: number): string {
  const { base } = splitName(oldName)
  switch (o.mode) {
    case 'affix':
      return `${o.prefix}${base}${o.suffix}`
    case 'replace':
      if (!o.find) return base
      return base.split(o.find).join(o.replaceWith)
    case 'sequence':
      return `${o.baseName}_${String(o.startAt + index).padStart(Math.max(1, o.padding), '0')}`
    default:
      return base
  }
}

interface Props {
  /** 待重命名的文件（已过滤掉目录） */
  files: FileEntry[]
  /** 当前目录全部文件名（用于精确模拟冲突避让后的最终名） */
  existingNames: string[]
  onClose: () => void
  onDone: () => void
  toast: (kind: 'error' | 'success' | 'info', message: string) => void
}

/**
 * 批量重命名弹窗。
 * 核心：实时新旧对比预览（含冲突避让后的**真实最终名**）+ 非法名提示 + 扩展名严格保留。
 */
export function BatchRenameDialog({ files, existingNames, onClose, onDone, toast }: Props) {
  const [options, setOptions] = useState<RenameOptions>(DEFAULT_RENAME_OPTIONS)
  const [busy, setBusy] = useState(false)

  /**
   * 生成预览（每次选项变化实时重算）。
   * 用与主进程 uniqueTarget 完全一致的算法模拟最终文件名，
   * 保证「预览看到什么，执行结果就是什么」。
   */
  const preview: RenamePreviewItem[] = useMemo(() => {
    const selectedKeys = new Set(files.map((f) => f.name.toLowerCase()))
    // 目录内其它文件（本批次不参与的）视为已占用
    const occupied = new Set(existingNames.map((n) => n.toLowerCase()).filter((n) => !selectedKeys.has(n)))
    const taken = new Set<string>()
    const items: RenamePreviewItem[] = []

    files.forEach((file, i) => {
      const { ext } = splitName(file.name)
      const newBase = buildNewBase(file.name, options, i)
      const invalid = !newBase.trim() || ILLEGAL.test(newBase)
      const selfKey = file.name.toLowerCase()

      // 模拟 uniqueTarget：同一套规则
      let finalName = `${newBase}${ext}`
      let index = 1
      let avoided = false
      while (true) {
        const key = finalName.toLowerCase()
        if (key === selfKey) break // 就是自己原来的名字，可直接用
        if (!taken.has(key) && !occupied.has(key)) break
        avoided = true
        finalName = `${newBase} (${index})${ext}`
        index += 1
        if (index > 9999) break
      }
      taken.add(finalName.toLowerCase())

      const unchanged = finalName === file.name
      items.push({
        path: file.path,
        oldName: file.name,
        newName: finalName,
        unchanged,
        conflict: avoided && !unchanged,
        conflictReason: avoided ? '目标名已存在，已自动追加序号' : undefined,
        invalid,
      })
    })

    return items
  }, [files, options, existingNames])

  const changedCount = preview.filter((p) => !p.unchanged && !p.invalid).length
  const invalidCount = preview.filter((p) => p.invalid).length
  const conflictCount = preview.filter((p) => p.conflict).length

  const canRun = changedCount > 0 && invalidCount === 0 && !busy

  const execute = useCallback(async () => {
    if (!canRun) return
    setBusy(true)
    const res = await window.aura.batchRename.execute({
      paths: files.map((f) => f.path),
      options,
    })
    setBusy(false)

    if (!res.ok) {
      toast('error', `批量重命名失败：${res.error}`)
      return
    }
    if (!res.data.ok) {
      toast('error', `部分失败：${res.data.failed[0]?.reason ?? '未知错误'}`)
      onDone()
      return
    }
    toast('success', `已重命名 ${res.data.renamed} 个文件`)
    onDone()
    onClose()
  }, [canRun, files, options, toast, onDone, onClose])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !busy) {
        e.preventDefault()
        onClose()
      }
    }
    document.addEventListener('keydown', onKey, true)
    return () => document.removeEventListener('keydown', onKey, true)
  }, [onClose, busy])

  const set = <K extends keyof RenameOptions>(key: K, value: RenameOptions[K]) =>
    setOptions((o) => ({ ...o, [key]: value }))

  return (
    <div className="fixed inset-0 z-[68] flex items-center justify-center bg-black/30 backdrop-blur-[2px] animate-fade-in">
      <div
        role="dialog"
        aria-modal="true"
        aria-label="批量重命名"
        className="flex h-[min(84vh,720px)] w-[min(92vw,920px)] flex-col overflow-hidden rounded-fluent-lg border border-aura-border bg-white shadow-fluent-pop animate-dialog-in"
      >
        {/* 头部 */}
        <div className="flex h-12 shrink-0 items-center gap-2.5 border-b border-aura-border px-4">
          <div className="flex h-7 w-7 items-center justify-center rounded-md bg-aura-accent text-white">
            <Palette size={15} strokeWidth={2.2} />
          </div>
          <h2 className="text-[13.5px] font-semibold text-aura-text">批量重命名</h2>
          <span className="text-[11.5px] text-aura-text-3">共 {files.length} 个文件</span>
          <div className="flex-1" />
          <button
            type="button"
            onClick={onClose}
            aria-label="关闭"
            className="rounded p-1.5 text-aura-text-3 fluent-transition hover:bg-aura-hover hover:text-aura-text"
          >
            <X size={15} />
          </button>
        </div>

        <div className="flex min-h-0 flex-1">
          {/* 左侧配置 */}
          <div className="flex w-[320px] shrink-0 flex-col overflow-y-auto border-r border-aura-border bg-aura-bg p-3">
            {/* 模式选择 */}
            <div className="mb-3">
              <div className="mb-1.5 text-[11.5px] font-medium text-aura-text-2">重命名方式</div>
              <div className="flex flex-col gap-1.5">
                {[
                  { key: 'affix' as RenameMode, label: '添加前缀 / 后缀' },
                  { key: 'replace' as RenameMode, label: '查找并替换' },
                  { key: 'sequence' as RenameMode, label: '按序号重命名' },
                ].map((m) => (
                  <button
                    key={m.key}
                    type="button"
                    onClick={() => set('mode', m.key)}
                    aria-pressed={options.mode === m.key}
                    className={[
                      'h-8 rounded-fluent border px-2.5 text-left text-[12px] fluent-transition',
                      options.mode === m.key
                        ? 'border-aura-accent/40 bg-aura-active font-medium text-aura-accent'
                        : 'border-aura-border bg-white text-aura-text-2 hover:bg-aura-hover',
                    ].join(' ')}
                  >
                    {m.label}
                  </button>
                ))}
              </div>
            </div>

            {/* 分模式参数 */}
            {options.mode === 'affix' && (
              <div className="mb-3 flex flex-col gap-2">
                <Field label="前缀">
                  <input
                    value={options.prefix}
                    onChange={(e) => set('prefix', e.target.value)}
                    placeholder="如：2026_"
                    className="h-8 w-full rounded-fluent border border-aura-border bg-white px-2 text-[12px] text-aura-text outline-none focus:border-aura-accent focus:ring-2 focus:ring-aura-accent/20"
                  />
                </Field>
                <Field label="后缀">
                  <input
                    value={options.suffix}
                    onChange={(e) => set('suffix', e.target.value)}
                    placeholder="如：_终稿"
                    className="h-8 w-full rounded-fluent border border-aura-border bg-white px-2 text-[12px] text-aura-text outline-none focus:border-aura-accent focus:ring-2 focus:ring-aura-accent/20"
                  />
                </Field>
              </div>
            )}

            {options.mode === 'replace' && (
              <div className="mb-3 flex flex-col gap-2">
                <Field label="查找">
                  <input
                    value={options.find}
                    onChange={(e) => set('find', e.target.value)}
                    placeholder="要被替换的文字"
                    className="h-8 w-full rounded-fluent border border-aura-border bg-white px-2 text-[12px] text-aura-text outline-none focus:border-aura-accent focus:ring-2 focus:ring-aura-accent/20"
                  />
                </Field>
                <Field label="替换为">
                  <input
                    value={options.replaceWith}
                    onChange={(e) => set('replaceWith', e.target.value)}
                    placeholder="留空表示删除"
                    className="h-8 w-full rounded-fluent border border-aura-border bg-white px-2 text-[12px] text-aura-text outline-none focus:border-aura-accent focus:ring-2 focus:ring-aura-accent/20"
                  />
                </Field>
                {!options.find && (
                  <p className="text-[10.5px] leading-snug text-amber-700">请输入查找内容，否则名称不变</p>
                )}
              </div>
            )}

            {options.mode === 'sequence' && (
              <div className="mb-3 flex flex-col gap-2">
                <Field label="基础名称">
                  <input
                    value={options.baseName}
                    onChange={(e) => set('baseName', e.target.value)}
                    placeholder="如：照片"
                    className="h-8 w-full rounded-fluent border border-aura-border bg-white px-2 text-[12px] text-aura-text outline-none focus:border-aura-accent focus:ring-2 focus:ring-aura-accent/20"
                  />
                </Field>
                <div className="flex gap-2">
                  <Field label="起始序号">
                    <input
                      type="number"
                      min={0}
                      value={options.startAt}
                      onChange={(e) => set('startAt', Number(e.target.value) || 0)}
                      className="h-8 w-full rounded-fluent border border-aura-border bg-white px-2 text-[12px] text-aura-text outline-none focus:border-aura-accent focus:ring-2 focus:ring-aura-accent/20"
                    />
                  </Field>
                  <Field label="位数">
                    <input
                      type="number"
                      min={1}
                      max={6}
                      value={options.padding}
                      onChange={(e) => set('padding', Math.min(6, Math.max(1, Number(e.target.value) || 1)))}
                      className="h-8 w-full rounded-fluent border border-aura-border bg-white px-2 text-[12px] text-aura-text outline-none focus:border-aura-accent focus:ring-2 focus:ring-aura-accent/20"
                    />
                  </Field>
                </div>
                <p className="text-[10.5px] leading-snug text-aura-text-3">
                  示例：{options.baseName}_{String(options.startAt).padStart(Math.max(1, options.padding), '0')}
                </p>
              </div>
            )}

            {/* 保护提示 */}
            <div className="rounded-fluent border border-aura-border bg-white px-2.5 py-2 text-[10.5px] leading-relaxed text-aura-text-3">
              <p className="mb-1 font-medium text-aura-text-2">安全保障</p>
              <p>· 扩展名永远不会被修改</p>
              <p>· 重名自动追加 (1)(2)，绝不覆盖</p>
              <p>· 任一条非法则整批不执行</p>
            </div>
          </div>

          {/* 右侧实时对比预览 */}
          <div className="flex min-w-0 flex-1 flex-col">
            <div className="flex h-9 shrink-0 items-center gap-3 border-b border-aura-border bg-[#fafafa] px-3 text-[11.5px]">
              <span className="text-aura-text-3">实时对比预览</span>
              <span className="text-aura-accent">将改名 {changedCount} 个</span>
              {conflictCount > 0 && <span className="text-amber-700">{conflictCount} 个已避让重名</span>}
              {invalidCount > 0 && <span className="text-red-600">{invalidCount} 个非法名</span>}
            </div>

            <div className="min-h-0 flex-1 overflow-y-auto p-2">
              <table className="w-full text-[11.5px]">
                <thead>
                  <tr className="text-aura-text-3">
                    <th className="w-8 px-1.5 py-1 text-left font-normal">#</th>
                    <th className="px-1.5 py-1 text-left font-normal">原名称</th>
                    <th className="w-6 px-0 py-1" />
                    <th className="px-1.5 py-1 text-left font-normal">新名称</th>
                    <th className="w-24 px-1.5 py-1 text-left font-normal">状态</th>
                  </tr>
                </thead>
                <tbody>
                  {preview.map((item, i) => (
                    <tr key={item.path} className="border-t border-aura-border/60">
                      <td className="px-1.5 py-1.5 text-aura-text-3/60">{i + 1}</td>
                      <td
                        className={[
                          'max-w-0 truncate px-1.5 py-1.5',
                          item.unchanged ? 'text-aura-text-3' : 'text-aura-text-2',
                        ].join(' ')}
                        title={item.oldName}
                      >
                        {item.oldName}
                      </td>
                      <td className="px-0 py-1.5 text-center text-aura-text-3/50">
                        <ArrowRight size={10} />
                      </td>
                      <td
                        className={[
                          'max-w-0 truncate px-1.5 py-1.5 font-medium',
                          item.invalid ? 'text-red-600' : item.unchanged ? 'text-aura-text-3' : 'text-aura-accent',
                        ].join(' ')}
                        title={item.newName}
                      >
                        {item.newName}
                      </td>
                      <td className="px-1.5 py-1.5">
                        {item.invalid ? (
                          <span className="flex items-center gap-1 text-[10.5px] text-red-600">
                            <AlertCircle size={10} />
                            非法名
                          </span>
                        ) : item.unchanged ? (
                          <span className="text-[10.5px] text-aura-text-3">不变</span>
                        ) : item.conflict ? (
                          <span className="text-[10.5px] text-amber-700" title={item.conflictReason}>
                            已避让
                          </span>
                        ) : (
                          <span className="flex items-center gap-1 text-[10.5px] text-emerald-600">
                            <Check size={10} />
                            待改名
                          </span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>

        {/* 底部 */}
        <div className="flex h-14 shrink-0 items-center gap-2 border-t border-aura-border bg-white px-4">
          <span className="text-[11.5px] text-aura-text-3">
            {invalidCount > 0 ? '存在非法名，请调整配置' : `将重命名 ${changedCount} 个文件`}
          </span>
          <div className="flex-1" />
          <button
            type="button"
            onClick={onClose}
            className="h-8 rounded-fluent border border-aura-border bg-white px-3.5 text-[12.5px] text-aura-text fluent-transition hover:bg-aura-hover"
          >
            取消
          </button>
          <button
            type="button"
            disabled={!canRun}
            onClick={() => void execute()}
            className="flex h-8 items-center gap-1.5 rounded-fluent bg-aura-accent px-4 text-[12.5px] font-medium text-white fluent-transition hover:bg-aura-accent-hover disabled:cursor-default disabled:opacity-40"
          >
            {busy && <Loader2 size={13} className="animate-spin" />}
            确认重命名
          </button>
        </div>
      </div>
    </div>
  )
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="flex flex-col gap-1">
      <span className="text-[11px] text-aura-text-2">{label}</span>
      {children}
    </label>
  )
}

export default BatchRenameDialog