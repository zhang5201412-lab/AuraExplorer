import { useEffect, useState } from 'react'
import { X, FileText, Loader2 } from 'lucide-react'
import type { FileStatDetail } from '../types/ipc'
import { FluentFileIcon, FluentFolder } from './FluentIcons'

/**
 * Win11 风格「属性」弹窗（v1.3.2）。
 *
 * 对齐系统属性面板的信息密度：文件名 / 类型 / 位置 / 大小 / 包含 / 创建时间 / 修改时间 / 属性。
 */
export function PropertiesDialog({
  path,
  onClose,
}: {
  path: string
  onClose: () => void
}) {
  const [detail, setDetail] = useState<FileStatDetail | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    let alive = true
    void window.aura.fs.stat(path).then((res) => {
      if (!alive) return
      if (res.ok) setDetail(res.data)
      else setError(res.error || '无法读取属性')
    })
    return () => {
      alive = false
    }
  }, [path])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [onClose])

  const rows: { label: string; value: string }[] = detail
    ? [
        { label: '文件名', value: detail.name },
        {
          label: '类型',
          value: detail.isDirectory ? '文件夹' : typeLabel(detail.ext),
        },
        { label: '位置', value: dirOf(detail.path) },
        {
          label: detail.isDirectory ? '大小' : '大小',
          value: `${formatSize(detail.isDirectory ? detail.totalSize : detail.size)}（${(
            detail.isDirectory ? detail.totalSize : detail.size
          ).toLocaleString('zh-CN')} 字节）`,
        },
        ...(detail.isDirectory
          ? [{ label: '包含', value: `${detail.itemCount.toLocaleString('zh-CN')} 个项目` }]
          : []),
        { label: '创建时间', value: formatTime(detail.birthtime) },
        { label: '修改时间', value: formatTime(detail.modifiedAt) },
        {
          label: '属性',
          value: [detail.readonly ? '只读' : '', detail.hidden ? '隐藏' : ''].filter(Boolean).join('、') || '常规',
        },
      ]
    : []

  return (
    <div
      role="dialog"
      aria-label="属性"
      aria-modal="true"
      className="fixed inset-0 z-[80] flex items-center justify-center bg-black/25 backdrop-blur-[2px]"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose()
      }}
    >
      <div className="w-[440px] max-w-[92vw] overflow-hidden rounded-fluent-lg border border-aura-border bg-white shadow-fluent-pop animate-menu-in">
        <div className="flex h-11 items-center justify-between border-b border-aura-divider px-4">
          <span className="flex items-center gap-2 text-[13px] font-medium text-aura-text">
            {detail?.isDirectory ? <FluentFolder size={16} /> : <FileText size={15} />}
            属性
          </span>
          <button
            type="button"
            aria-label="关闭"
            onClick={onClose}
            className="rounded p-1 text-aura-text-3 fluent-transition hover:bg-aura-hover hover:text-aura-text"
          >
            <X size={14} />
          </button>
        </div>

        <div className="px-4 py-3.5">
          {error && <p className="text-[12.5px] text-red-600">{error}</p>}
          {!error && !detail && (
            <div className="flex items-center gap-2 text-[12.5px] text-aura-text-3">
              <Loader2 size={14} className="animate-spin" /> 正在读取属性…
            </div>
          )}

          {detail && (
            <div className="flex gap-3">
              <div className="flex h-11 w-11 shrink-0 items-center justify-center">
                {detail.isDirectory ? (
                  <FluentFolder size={40} />
                ) : (
                  <FluentFileIcon ext={detail.ext} isDirectory={false} size={36} />
                )}
              </div>
              <div className="min-w-0 flex-1">
                <table className="w-full text-[12px]">
                  <tbody>
                    {rows.map((row) => (
                      <tr key={row.label} className="align-top">
                        <td className="w-[64px] shrink-0 py-[3px] pr-2 text-aura-text-3">{row.label}</td>
                        <td className="py-[3px] text-aura-text">
                          <span className="break-all leading-relaxed">{row.value}</span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>

        <div className="flex justify-end gap-2 border-t border-aura-divider px-4 py-2.5">
          <button
            type="button"
            onClick={onClose}
            className="h-7 rounded-fluent border border-aura-border bg-white px-3 text-[12px] text-aura-text fluent-transition hover:bg-aura-hover"
          >
            确定
          </button>
        </div>
      </div>
    </div>
  )
}

/** 绝对路径的父目录 */
function dirOf(p: string): string {
  const norm = p.replace(/[\\/]+$/, '')
  const i = Math.max(norm.lastIndexOf('\\'), norm.lastIndexOf('/'))
  return i > 0 ? norm.slice(0, i) : norm
}

function typeLabel(ext: string): string {
  if (!ext) return '文件'
  const map: Record<string, string> = {
    txt: '文本文档',
    md: 'Markdown 文档',
    doc: 'Word 文档',
    docx: 'Word 文档',
    xls: 'Excel 工作表',
    xlsx: 'Excel 工作表',
    ppt: 'PowerPoint 演示文稿',
    pptx: 'PowerPoint 演示文稿',
    pdf: 'PDF 文档',
    zip: '压缩文件夹',
    rar: '压缩文件',
    '7z': '压缩文件',
    png: 'PNG 图片',
    jpg: 'JPEG 图片',
    jpeg: 'JPEG 图片',
    gif: 'GIF 图片',
    psd: 'Photoshop 文档',
    ai: 'Illustrator 文档',
    cdr: 'CorelDRAW 文档',
    lnk: '快捷方式',
    exe: '应用程序',
  }
  return map[ext] ?? `${ext.toUpperCase()} 文件`
}

function formatSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`
  const units = ['KB', 'MB', 'GB', 'TB']
  let v = bytes / 1024
  let i = 0
  while (v >= 1024 && i < units.length - 1) {
    v /= 1024
    i += 1
  }
  return `${v.toFixed(v >= 100 ? 0 : 1)} ${units[i]}`
}

function formatTime(ms: number): string {
  if (!ms) return '—'
  const d = new Date(ms)
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}/${pad(d.getMonth() + 1)}/${pad(d.getDate())} ${pad(d.getHours())}:${pad(
    d.getMinutes(),
  )}:${pad(d.getSeconds())}`
}

export default PropertiesDialog
