import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { AlertCircle, Check, Download, ImageDown, Loader2, Save, X, Copy } from 'lucide-react'
import type { FileEntry } from '../../types/ipc'
import {
  COLLAGE_IMAGE_EXTS,
  COLLAGE_MAX_IMAGES,
  DEFAULT_COLLAGE_OPTIONS,
  type CollageFitMode,
  type CollageFormat,
  type CollageOptions,
  type CollageSpacing,
} from '../../types/models'
import {
  drawCollage,
  exportDataUrl,
  loadImages,
  type LayoutMetrics,
} from './collage-renderer'

const IMAGE_EXT_SET = new Set<string>(COLLAGE_IMAGE_EXTS)

/** 从目录条目中筛出可拼图的图片 */
export function pickCollageImages(entries: FileEntry[]): FileEntry[] {
  return entries.filter((e) => !e.isDirectory && IMAGE_EXT_SET.has(e.ext))
}

/** 根据图片数推荐列数 */
function recommendColumns(count: number): number {
  if (count <= 2) return 2
  if (count <= 4) return 2
  if (count <= 9) return 3
  if (count <= 16) return 4
  return 5
}

interface Props {
  /** 当前文件夹路径，用于"保存到当前文件夹" */
  dir: string
  /** 当前文件夹全部条目 */
  entries: FileEntry[]
  onClose: () => void
  onSaved: (filePath: string) => void
  toast: (kind: 'error' | 'success' | 'info', message: string) => void
}

/**
 * 一键图片拼图弹窗。
 * 左侧控制区 / 右侧实时预览，任何选项变更即刻重绘 Canvas。
 */
export function CollageDialog({ dir, entries, onClose, onSaved, toast }: Props) {
  const allImages = useMemo(() => pickCollageImages(entries), [entries])
  // 超过上限时默认只选前 36 张
  const [selected, setSelected] = useState<Set<string>>(
    () => new Set(allImages.slice(0, COLLAGE_MAX_IMAGES).map((e) => e.path)),
  )
  const [options, setOptions] = useState<CollageOptions>(() => ({
    ...DEFAULT_COLLAGE_OPTIONS,
    columns: recommendColumns(Math.min(allImages.length, COLLAGE_MAX_IMAGES)),
  }))
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState<'save' | 'saveAs' | 'copy' | null>(null)
  const [metrics, setMetrics] = useState<LayoutMetrics | null>(null)
  const [error, setError] = useState<string | null>(null)

  const canvasRef = useRef<HTMLCanvasElement>(null)
  /** 缓存已加载的图片，避免每次改选项都重新解码 */
  const cacheRef = useRef<Map<string, HTMLImageElement>>(new Map())

  const selectedEntries = useMemo(
    () => allImages.filter((e) => selected.has(e.path)),
    [allImages, selected],
  )

  // 预加载选中图片
  useEffect(() => {
    let alive = true
    setLoading(true)
    setError(null)

    const toLoad = selectedEntries.filter((e) => !cacheRef.current.has(e.path))
    void loadImages(toLoad, 4)
      .then((loaded) => {
        if (!alive) return
        for (const item of loaded) {
          if (item.img) cacheRef.current.set(item.entry.path, item.img)
        }
        setLoading(false)
      })
      .catch((err) => {
        if (!alive) return
        setError(err instanceof Error ? err.message : String(err))
        setLoading(false)
      })

    return () => {
      alive = false
    }
  }, [selectedEntries])

  // 重绘（选项或选中项变化时）
  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas || loading) return

    const items = selectedEntries.map((entry) => ({
      entry,
      img: cacheRef.current.get(entry.path) ?? (null as unknown as HTMLImageElement),
    }))

    if (items.length === 0) {
      setMetrics(null)
      return
    }

    try {
      const m = drawCollage(canvas, items, options)
      setMetrics(m)
      setError(null)
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
    }
  }, [selectedEntries, options, loading])

  const toggle = useCallback((path: string) => {
    setSelected((prev) => {
      const next = new Set(prev)
      if (next.has(path)) next.delete(path)
      else next.add(path)
      return next
    })
  }, [])

  const selectAll = useCallback(() => {
    setSelected(new Set(allImages.slice(0, COLLAGE_MAX_IMAGES).map((e) => e.path)))
  }, [allImages])

  const selectNone = useCallback(() => setSelected(new Set()), [])

  const buildDataUrl = useCallback((): string | null => {
    const canvas = canvasRef.current
    if (!canvas || !metrics) {
      toast('error', '没有可导出的内容')
      return null
    }
    return exportDataUrl(canvas, options)
  }, [metrics, options, toast])

  /** 保存到当前文件夹 */
  const handleSaveToDir = useCallback(async () => {
    const dataUrl = buildDataUrl()
    if (!dataUrl) return
    setBusy('save')
    const res = await window.aura.collage.saveToDir({ dir, dataUrl, format: options.format })
    setBusy(null)

    if (!res.ok) {
      toast('error', `保存失败：${res.error}`)
      return
    }
    if (!res.data.ok || !res.data.path) {
      toast('error', '保存失败')
      return
    }
    toast('success', `已保存：${res.data.path.split('\\').pop()}`)
    onSaved(res.data.path)
    onClose()
  }, [buildDataUrl, dir, options.format, toast, onSaved, onClose])

  /** 另存为 */
  const handleSaveAs = useCallback(async () => {
    const dataUrl = buildDataUrl()
    if (!dataUrl) return
    setBusy('saveAs')
    const res = await window.aura.collage.saveAs({ dataUrl, format: options.format, defaultDir: dir })
    setBusy(null)

    if (!res.ok) {
      // 用户取消不算错误
      if (!res.error.includes('取消')) toast('error', `保存失败：${res.error}`)
      return
    }
    if (!res.data.ok || !res.data.path) {
      toast('error', '保存失败')
      return
    }
    toast('success', `已导出：${res.data.path.split('\\').pop()}`)
    onSaved(res.data.path)
    onClose()
  }, [buildDataUrl, options.format, dir, toast, onSaved, onClose])

  /** 复制到剪贴板 */
  const handleCopy = useCallback(async () => {
    const dataUrl = buildDataUrl()
    if (!dataUrl) return
    setBusy('copy')
    const res = await window.aura.collage.copyToClipboard({ dataUrl, format: options.format })
    setBusy(null)

    if (!res.ok) {
      toast('error', `复制失败：${res.error}`)
      return
    }
    toast('success', '拼图已复制到剪贴板，可直接粘贴到微信 / 文档')
  }, [buildDataUrl, options.format, toast])

  // Esc 关闭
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

  const overLimit = allImages.length > COLLAGE_MAX_IMAGES
  const canExport = selectedEntries.length > 0 && !loading

  return (
    <div className="fixed inset-0 z-[68] flex items-center justify-center bg-black/30 backdrop-blur-[2px] animate-fade-in">
      <div
        role="dialog"
        aria-modal="true"
        aria-label="一键图片拼图"
        className="flex h-[min(86vh,780px)] w-[min(94vw,1180px)] flex-col overflow-hidden rounded-fluent-lg border border-aura-border bg-white shadow-fluent-pop animate-dialog-in"
      >
        {/* 标题栏 */}
        <div className="flex h-12 shrink-0 items-center gap-2.5 border-b border-aura-border px-4">
          <div className="flex h-7 w-7 items-center justify-center rounded-md bg-aura-accent text-white">
            <ImageDown size={15} strokeWidth={2.2} />
          </div>
          <h2 className="text-[13.5px] font-semibold text-aura-text">一键图片拼图</h2>
          <span className="text-[11.5px] text-aura-text-3">
            已选 {selectedEntries.length} / {allImages.length} 张
          </span>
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
          {/* 左侧控制区 */}
          <div className="flex w-[300px] shrink-0 flex-col overflow-y-auto border-r border-aura-border bg-aura-bg p-3">
            {overLimit && (
              <div className="mb-3 flex items-start gap-2 rounded-fluent border border-amber-200 bg-amber-50 px-2.5 py-2 text-[11.5px] leading-snug text-amber-800">
                <AlertCircle size={13} className="mt-0.5 shrink-0" />
                <span>
                  共 {allImages.length} 张，已默认选中前 {COLLAGE_MAX_IMAGES} 张。可手动勾选调整，最高支持{' '}
                  {COLLAGE_MAX_IMAGES} 张。
                </span>
              </div>
            )}

            {/* 图片选择 */}
            <Section title="选择图片">
              <div className="mb-1.5 flex gap-1.5">
                <button
                  type="button"
                  onClick={selectAll}
                  className="h-6 flex-1 rounded-fluent border border-aura-border bg-white text-[11.5px] text-aura-text-2 fluent-transition hover:bg-aura-hover"
                >
                  全选
                </button>
                <button
                  type="button"
                  onClick={selectNone}
                  className="h-6 flex-1 rounded-fluent border border-aura-border bg-white text-[11.5px] text-aura-text-2 fluent-transition hover:bg-aura-hover"
                >
                  取消全选
                </button>
              </div>

              <div className="max-h-[190px] overflow-y-auto rounded-fluent border border-aura-border bg-white p-1">
                {allImages.map((entry) => {
                  const checked = selected.has(entry.path)
                  return (
                    <button
                      key={entry.path}
                      type="button"
                      onClick={() => toggle(entry.path)}
                      title={entry.path}
                      className="flex w-full items-center gap-2 rounded-[4px] px-1.5 py-1 text-left fluent-transition hover:bg-aura-hover"
                    >
                      <span
                        className={[
                          'flex h-3.5 w-3.5 shrink-0 items-center justify-center rounded-[3px] border fluent-transition',
                          checked
                            ? 'border-aura-accent bg-aura-accent text-white'
                            : 'border-aura-border bg-white',
                        ].join(' ')}
                      >
                        {checked && <Check size={9} strokeWidth={3} />}
                      </span>
                      <span className="truncate text-[11.5px] text-aura-text">{entry.name}</span>
                    </button>
                  )
                })}
              </div>
            </Section>

            {/* 每行列数 */}
            <Section title="每行列数">
              <div className="flex gap-1.5">
                {[2, 3, 4, 5].map((n) => (
                  <button
                    key={n}
                    type="button"
                    onClick={() => setOptions((o) => ({ ...o, columns: n }))}
                    aria-pressed={options.columns === n}
                    className={[
                      'h-7 flex-1 rounded-fluent border text-[12px] fluent-transition',
                      options.columns === n
                        ? 'border-aura-accent/40 bg-aura-active font-medium text-aura-accent'
                        : 'border-aura-border bg-white text-aura-text-2 hover:bg-aura-hover',
                    ].join(' ')}
                  >
                    {n}
                  </button>
                ))}
              </div>
            </Section>

            {/* 缩放方式 */}
            <Section title="缩放方式">
              <Segmented
                items={[
                  { key: 'contain', label: '完整显示' },
                  { key: 'cover', label: '整齐铺满' },
                ]}
                value={options.fitMode}
                onChange={(v) => setOptions((o) => ({ ...o, fitMode: v as CollageFitMode }))}
              />
              <p className="mt-1 text-[10.5px] leading-snug text-aura-text-3">
                {options.fitMode === 'contain'
                  ? '不裁切，保留图片完整内容，边缘留白'
                  : '居中裁切填满格子，排列更整齐但会切掉边缘'}
              </p>
            </Section>

            {/* 间距风格 */}
            <Section title="间距风格">
              <Segmented
                items={[
                  { key: 'compact', label: '紧凑' },
                  { key: 'medium', label: '适中' },
                  { key: 'loose', label: '宽松' },
                ]}
                value={options.spacing}
                onChange={(v) => setOptions((o) => ({ ...o, spacing: v as CollageSpacing }))}
              />
            </Section>

            {/* 显示文件名 */}
            <Section title="显示文件名">
              <button
                type="button"
                onClick={() => setOptions((o) => ({ ...o, showFileName: !o.showFileName }))}
                aria-pressed={options.showFileName}
                className="flex w-full items-center justify-between rounded-fluent border border-aura-border bg-white px-2.5 py-1.5 fluent-transition hover:bg-aura-hover"
              >
                <span className="text-[12px] text-aura-text">在每张图下方标注文件名</span>
                <span
                  className={[
                    'relative h-4 w-7 rounded-full fluent-transition',
                    options.showFileName ? 'bg-aura-accent' : 'bg-black/20',
                  ].join(' ')}
                >
                  <span
                    className={[
                      'absolute top-0.5 h-3 w-3 rounded-full bg-white transition-all',
                      options.showFileName ? 'left-3.5' : 'left-0.5',
                    ].join(' ')}
                  />
                </span>
              </button>
            </Section>

            {/* 导出格式 */}
            <Section title="导出格式">
              <Segmented
                items={[
                  { key: 'png', label: 'PNG（无损）' },
                  { key: 'jpg', label: 'JPG（体积小）' },
                ]}
                value={options.format}
                onChange={(v) => setOptions((o) => ({ ...o, format: v as CollageFormat }))}
              />
            </Section>
          </div>

          {/* 右侧预览区 */}
          <div className="flex min-w-0 flex-1 flex-col bg-[#fafafa]">
            <div className="flex h-9 shrink-0 items-center gap-3 border-b border-aura-border px-3 text-[11.5px] text-aura-text-3">
              <span>实时预览</span>
              {metrics && (
                <span className="font-mono text-aura-text-2">
                  {metrics.width} × {metrics.height}px · {metrics.columns} 列 × {metrics.rows} 行
                </span>
              )}
            </div>

            <div className="min-h-0 flex-1 overflow-auto p-4">
              {loading ? (
                <div className="flex h-full items-center justify-center gap-2 text-[12.5px] text-aura-text-3">
                  <Loader2 size={16} className="animate-spin" />
                  正在加载图片…
                </div>
              ) : selectedEntries.length === 0 ? (
                <div className="flex h-full flex-col items-center justify-center gap-2 text-[12.5px] text-aura-text-3">
                  <ImageDown size={26} />
                  请在左侧勾选要拼接的图片
                </div>
              ) : error ? (
                <div className="flex h-full items-center justify-center gap-2 text-[12.5px] text-red-600">
                  <AlertCircle size={16} />
                  {error}
                </div>
              ) : (
                // 外层用 flex 居中，canvas 通过 max-w/max-h 等比缩放到容器内，
                // 保证整张拼图始终完整可见（实际像素仍是 metrics 尺寸，导出不受影响）
                <div className="flex h-full items-center justify-center">
                  <canvas
                    ref={canvasRef}
                    className="max-h-full max-w-full rounded border border-aura-border bg-white object-contain shadow-sm"
                  />
                </div>
              )}
            </div>
          </div>
        </div>

        {/* 底部操作栏 */}
        <div className="flex h-14 shrink-0 items-center gap-2 border-t border-aura-border bg-white px-4">
          <span className="text-[11.5px] text-aura-text-3">
            {metrics ? (
              <>
                输出 {metrics.width}×{metrics.height} · {options.format.toUpperCase()}
              </>
            ) : (
              '—'
            )}
          </span>
          <div className="flex-1" />

          <button
            type="button"
            disabled={!canExport || busy !== null}
            onClick={() => void handleCopy()}
            className="flex h-8 items-center gap-1.5 rounded-fluent border border-aura-border bg-white px-3 text-[12.5px] text-aura-text fluent-transition hover:bg-aura-hover disabled:cursor-default disabled:opacity-40"
          >
            {busy === 'copy' ? <Loader2 size={13} className="animate-spin" /> : <Copy size={13} />}
            复制到剪贴板
          </button>

          <button
            type="button"
            disabled={!canExport || busy !== null}
            onClick={() => void handleSaveAs()}
            className="flex h-8 items-center gap-1.5 rounded-fluent border border-aura-border bg-white px-3 text-[12.5px] text-aura-text fluent-transition hover:bg-aura-hover disabled:cursor-default disabled:opacity-40"
          >
            {busy === 'saveAs' ? <Loader2 size={13} className="animate-spin" /> : <Download size={13} />}
            另存为…
          </button>

          <button
            type="button"
            disabled={!canExport || busy !== null}
            onClick={() => void handleSaveToDir()}
            className="flex h-8 items-center gap-1.5 rounded-fluent bg-aura-accent px-3.5 text-[12.5px] font-medium text-white fluent-transition hover:bg-aura-accent-hover disabled:cursor-default disabled:opacity-40"
          >
            {busy === 'save' ? <Loader2 size={13} className="animate-spin" /> : <Save size={13} />}
            保存到当前文件夹
          </button>
        </div>
      </div>
    </div>
  )
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="mb-3">
      <div className="mb-1.5 text-[11.5px] font-medium text-aura-text-2">{title}</div>
      {children}
    </div>
  )
}

function Segmented({
  items,
  value,
  onChange,
}: {
  items: { key: string; label: string }[]
  value: string
  onChange: (v: string) => void
}) {
  return (
    <div className="flex gap-1.5">
      {items.map((it) => (
        <button
          key={it.key}
          type="button"
          onClick={() => onChange(it.key)}
          aria-pressed={value === it.key}
          className={[
            'h-7 flex-1 truncate rounded-fluent border text-[11.5px] fluent-transition',
            value === it.key
              ? 'border-aura-accent/40 bg-aura-active font-medium text-aura-accent'
              : 'border-aura-border bg-white text-aura-text-2 hover:bg-aura-hover',
          ].join(' ')}
        >
          {it.label}
        </button>
      ))}
    </div>
  )
}

export default CollageDialog