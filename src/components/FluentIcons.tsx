/**
 * 内置彩色 Fluent 风格图标（纯 SVG，零外部依赖、零图片请求）。
 *
 * 设计参照 Windows 11 资源管理器：
 *   - 文件夹：明黄双层立体（前层 #F8D775 → 后层 #E8B130），带柔和投影
 *   - 侧栏：桌面/下载/文档/图片/硬盘 各自专属配色
 *   - 文件：按类型区分（图片/Word/Excel/PPT/PDF/压缩包/PSD/文本/视频/音频/代码）
 *
 * 为什么不用 lucide：单色细线图标在 96~180px 的大图标视图下显得空洞，
 * 也无法表达"文件类型"，与 Win11 原生观感差距明显（BUG-021）。
 */

type IconProps = { size?: number; className?: string }

/** 明黄色双层立体文件夹（Win11 经典造型） */
export function FluentFolder({ size = 20, className }: IconProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" fill="none" className={className}>
      <defs>
        <linearGradient id="ffBack" x1="4" y1="7" x2="28" y2="27" gradientUnits="userSpaceOnUse">
          <stop stopColor="#F0C04A" />
          <stop offset="1" stopColor="#E8B130" />
        </linearGradient>
        <linearGradient id="ffFront" x1="4" y1="12" x2="28" y2="28" gradientUnits="userSpaceOnUse">
          <stop stopColor="#FFE59B" />
          <stop offset="1" stopColor="#F8D775" />
        </linearGradient>
      </defs>
      {/* 后层：文件夹背板 + 标签页 */}
      <path
        d="M3.2 9.6c0-1.2 1-2.2 2.2-2.2h6.1c.6 0 1.1.2 1.5.6l1.8 1.6h11.8c1.2 0 2.2 1 2.2 2.2v12.6c0 1.2-1 2.2-2.2 2.2H5.4c-1.2 0-2.2-1-2.2-2.2V9.6Z"
        fill="url(#ffBack)"
      />
      {/* 前层：主体面板（略低，形成层次） */}
      <path
        d="M3.2 13.4c0-1.2 1-2.2 2.2-2.2h21.2c1.2 0 2.2 1 2.2 2.2v9.3c0 1.2-1 2.2-2.2 2.2H5.4c-1.2 0-2.2-1-2.2-2.2v-9.3Z"
        fill="url(#ffFront)"
      />
      {/* 高光边 */}
      <path
        d="M3.2 13.4c0-1.2 1-2.2 2.2-2.2h21.2c1.2 0 2.2 1 2.2 2.2v1.1H3.2v-1.1Z"
        fill="#fff"
        fillOpacity=".5"
      />
    </svg>
  )
}

/** 打开状态的文件夹（用于当前目录高亮） */
export function FluentFolderOpen({ size = 20, className }: IconProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" fill="none" className={className}>
      <defs>
        <linearGradient id="foBack" x1="4" y1="8" x2="28" y2="24" gradientUnits="userSpaceOnUse">
          <stop stopColor="#F0C04A" />
          <stop offset="1" stopColor="#E8B130" />
        </linearGradient>
        <linearGradient id="foFront" x1="6" y1="16" x2="30" y2="28" gradientUnits="userSpaceOnUse">
          <stop stopColor="#FFF0BE" />
          <stop offset="1" stopColor="#F8D775" />
        </linearGradient>
      </defs>
      <path
        d="M3.2 9.6c0-1.2 1-2.2 2.2-2.2h6.1c.6 0 1.1.2 1.5.6l1.8 1.6h11.8c1.2 0 2.2 1 2.2 2.2v2.4H3.2V9.6Z"
        fill="url(#foBack)"
      />
      <path
        d="M5.6 14.2h23.1c1.2 0 2.1 1.1 1.9 2.3l-1.6 7.9c-.2.9-1 1.6-1.9 1.6H5.4c-1.2 0-2.2-1-2.2-2.2V16c0-1 .9-1.8 2.4-1.8Z"
        fill="url(#foFront)"
      />
    </svg>
  )
}

/** 侧栏：桌面 */
export function IconDesktop({ size = 18, className }: IconProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" className={className}>
      <rect x="2" y="4" width="20" height="13" rx="2" fill="#4E9BFF" />
      <rect x="3.4" y="5.4" width="17.2" height="10.2" rx="1.2" fill="#CFE6FF" />
      <path d="M8.5 19.5h7" stroke="#2C7BE5" strokeWidth="1.6" strokeLinecap="round" />
      <path d="M12 17.2v2.3" stroke="#2C7BE5" strokeWidth="1.6" strokeLinecap="round" />
    </svg>
  )
}

/** 侧栏：下载 */
export function IconDownload({ size = 18, className }: IconProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" className={className}>
      <circle cx="12" cy="12" r="9.4" fill="#39A96B" fillOpacity=".14" />
      <path
        d="M12 6.4v8.1m0 0 3-3m-3 3-3-3"
        stroke="#2E9E5B"
        strokeWidth="1.9"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path d="M7.4 17.2h9.2" stroke="#2E9E5B" strokeWidth="1.9" strokeLinecap="round" />
    </svg>
  )
}

/** 侧栏：文档 */
export function IconDocuments({ size = 18, className }: IconProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" className={className}>
      <path
        d="M6 3.2h7.2L18.8 8.8v12H6V3.2Z"
        fill="#EAF2FE"
        stroke="#3B82D6"
        strokeWidth="1.2"
        strokeLinejoin="round"
      />
      <path d="M13.2 3.2v5.6h5.6" fill="#C9DEFB" stroke="#3B82D6" strokeWidth="1.2" strokeLinejoin="round" />
      <path d="M8.6 12.4h6.6M8.6 15.4h6.6M8.6 18.4h4.2" stroke="#5B9BD5" strokeWidth="1.3" strokeLinecap="round" />
    </svg>
  )
}

/** 侧栏：图片 */
export function IconPictures({ size = 18, className }: IconProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" className={className}>
      <rect x="2.6" y="4.4" width="18.8" height="15.2" rx="2.2" fill="#FFF1DC" stroke="#E8912D" strokeWidth="1.3" />
      <circle cx="8.4" cy="9.6" r="1.9" fill="#F6B33C" />
      <path d="M4.4 17.4l4.6-5.2 3.3 3.5 2.9-2.6 4.4 4.3" stroke="#E8912D" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  )
}

/** 侧栏：此电脑 / 硬盘 */
export function IconDrive({ size = 18, className, letter }: IconProps & { letter?: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" className={className}>
      <defs>
        <linearGradient id={`drv${letter ?? 'x'}`} x1="3" y1="6" x2="21" y2="18" gradientUnits="userSpaceOnUse">
          <stop stopColor="#9FC3F0" />
          <stop offset="1" stopColor="#5C8FD1" />
        </linearGradient>
      </defs>
      <rect x="2.6" y="6.2" width="18.8" height="11.6" rx="2.4" fill={`url(#drv${letter ?? 'x'})`} />
      <rect x="4.4" y="8" width="15.2" height="4.2" rx="1.1" fill="#EAF4FF" fillOpacity=".85" />
      <circle cx="17.4" cy="14.8" r="1.1" fill="#EAF4FF" />
    </svg>
  )
}

/** 侧栏：此电脑（笔记本轮廓） */
export function IconThisPC({ size = 18, className }: IconProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" className={className}>
      <rect x="3.6" y="5" width="16.8" height="10.4" rx="1.8" fill="#DCE9FA" stroke="#5C8FD1" strokeWidth="1.3" />
      <rect x="5.4" y="6.8" width="13.2" height="6.8" rx="1" fill="#7FB2EA" />
      <path d="M2.4 17.2h19.2l-1.6 2.2H4L2.4 17.2Z" fill="#B9D3F2" stroke="#5C8FD1" strokeWidth="1.1" strokeLinejoin="round" />
    </svg>
  )
}

/* ---------------- 文件类型图标 ---------------- */

/** 通用"白纸"底 */
function Paper({ size, className, accent, label }: IconProps & { accent: string; label?: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" fill="none" className={className}>
      <path d="M7 3.6h12.6L26 10v18.4H7V3.6Z" fill="#fff" stroke="#D8DEE6" strokeWidth="1.3" strokeLinejoin="round" />
      <path d="M19.6 3.6V10H26" fill="#EEF2F7" stroke="#D8DEE6" strokeWidth="1.3" strokeLinejoin="round" />
      {label ? (
        <text
          x="16.5"
          y="22.5"
          textAnchor="middle"
          fontSize="7.4"
          fontWeight="700"
          fill={accent}
          fontFamily='"Segoe UI", sans-serif'
        >
          {label}
        </text>
      ) : (
        <rect x="10.6" y="16" width="12" height="7.4" rx="1.6" fill={accent} />
      )}
    </svg>
  )
}

/** 按扩展名返回彩色文件图标 */
export function FluentFileIcon({
  ext,
  isDirectory,
  size = 20,
  className,
}: IconProps & { ext: string; isDirectory: boolean }) {
  if (isDirectory) return <FluentFolder size={size} className={className} />

  const e = ext.toLowerCase()

  // 图片
  if (['jpg', 'jpeg', 'png', 'gif', 'webp', 'bmp', 'svg', 'ico', 'avif', 'psd', 'psb', 'ai'].includes(e)) {
    if (e === 'psd' || e === 'psb' || e === 'ai') {
      return (
        <svg width={size} height={size} viewBox="0 0 32 32" fill="none" className={className}>
          <rect x="4" y="3.6" width="24" height="24.8" rx="3" fill="#0B2A4A" />
          <text x="16" y="20.6" textAnchor="middle" fontSize="8.6" fontWeight="700" fill="#31C5F0" fontFamily='"Segoe UI", sans-serif'>
            {e === 'ai' ? 'Ai' : 'Ps'}
          </text>
        </svg>
      )
    }
    return (
      <svg width={size} height={size} viewBox="0 0 32 32" fill="none" className={className}>
        <rect x="4" y="5" width="24" height="22" rx="2.6" fill="#FFF3E0" stroke="#E8912D" strokeWidth="1.4" />
        <circle cx="10.6" cy="11.4" r="2.2" fill="#F6B33C" />
        <path d="M5.8 24.2l6.2-7 4.2 4.4 3.6-3.2 5.6 5.8" stroke="#E8912D" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    )
  }

  // Word
  if (['doc', 'docx', 'rtf', 'odt'].includes(e)) {
    return (
      <svg width={size} height={size} viewBox="0 0 32 32" fill="none" className={className}>
        <path d="M7 3.6h12.6L26 10v18.4H7V3.6Z" fill="#fff" stroke="#D8DEE6" strokeWidth="1.3" strokeLinejoin="round" />
        <path d="M19.6 3.6V10H26" fill="#EEF2F7" stroke="#D8DEE6" strokeWidth="1.3" strokeLinejoin="round" />
        <rect x="9.4" y="14.4" width="13.6" height="8.6" rx="1.6" fill="#2B579A" />
        <text x="16.2" y="21" textAnchor="middle" fontSize="6.6" fontWeight="700" fill="#fff" fontFamily='"Segoe UI", sans-serif'>
          W
        </text>
      </svg>
    )
  }

  // Excel
  if (['xls', 'xlsx', 'csv', 'ods'].includes(e)) {
    return (
      <svg width={size} height={size} viewBox="0 0 32 32" fill="none" className={className}>
        <path d="M7 3.6h12.6L26 10v18.4H7V3.6Z" fill="#fff" stroke="#D8DEE6" strokeWidth="1.3" strokeLinejoin="round" />
        <path d="M19.6 3.6V10H26" fill="#EEF2F7" stroke="#D8DEE6" strokeWidth="1.3" strokeLinejoin="round" />
        <rect x="9.4" y="14.4" width="13.6" height="8.6" rx="1.6" fill="#217346" />
        <text x="16.2" y="21" textAnchor="middle" fontSize="6.6" fontWeight="700" fill="#fff" fontFamily='"Segoe UI", sans-serif'>
          X
        </text>
      </svg>
    )
  }

  // PowerPoint
  if (['ppt', 'pptx', 'odp'].includes(e)) {
    return (
      <svg width={size} height={size} viewBox="0 0 32 32" fill="none" className={className}>
        <path d="M7 3.6h12.6L26 10v18.4H7V3.6Z" fill="#fff" stroke="#D8DEE6" strokeWidth="1.3" strokeLinejoin="round" />
        <path d="M19.6 3.6V10H26" fill="#EEF2F7" stroke="#D8DEE6" strokeWidth="1.3" strokeLinejoin="round" />
        <rect x="9.4" y="14.4" width="13.6" height="8.6" rx="1.6" fill="#C43E1C" />
        <text x="16.2" y="21" textAnchor="middle" fontSize="6.6" fontWeight="700" fill="#fff" fontFamily='"Segoe UI", sans-serif'>
          P
        </text>
      </svg>
    )
  }

  // PDF
  if (e === 'pdf') {
    return (
      <svg width={size} height={size} viewBox="0 0 32 32" fill="none" className={className}>
        <path d="M7 3.6h12.6L26 10v18.4H7V3.6Z" fill="#fff" stroke="#D8DEE6" strokeWidth="1.3" strokeLinejoin="round" />
        <path d="M19.6 3.6V10H26" fill="#EEF2F7" stroke="#D8DEE6" strokeWidth="1.3" strokeLinejoin="round" />
        <rect x="9.4" y="14.4" width="13.6" height="8.6" rx="1.6" fill="#D93025" />
        <text x="16.2" y="21" textAnchor="middle" fontSize="6.2" fontWeight="700" fill="#fff" fontFamily='"Segoe UI", sans-serif'>
          PDF
        </text>
      </svg>
    )
  }

  // 压缩包
  if (['zip', 'rar', '7z', 'tar', 'gz', 'bz2', 'xz', 'iso'].includes(e)) {
    return (
      <svg width={size} height={size} viewBox="0 0 32 32" fill="none" className={className}>
        <path d="M7 3.6h12.6L26 10v18.4H7V3.6Z" fill="#F7F0DC" stroke="#C9A227" strokeWidth="1.3" strokeLinejoin="round" />
        <path d="M19.6 3.6V10H26" fill="#EADFB8" stroke="#C9A227" strokeWidth="1.3" strokeLinejoin="round" />
        <rect x="14.2" y="11.6" width="3.4" height="2.4" rx=".6" fill="#C9A227" />
        <rect x="14.2" y="15.4" width="3.4" height="2.4" rx=".6" fill="#C9A227" />
        <rect x="14.2" y="19.2" width="3.4" height="3.6" rx=".8" fill="#8A6D14" />
        <rect x="15.1" y="20.4" width="1.6" height="1.6" rx=".4" fill="#F7F0DC" />
      </svg>
    )
  }

  // 文本 / 代码
  if (['txt', 'md', 'log', 'ini', 'json', 'xml', 'yml', 'yaml'].includes(e)) {
    return (
      <svg width={size} height={size} viewBox="0 0 32 32" fill="none" className={className}>
        <path d="M7 3.6h12.6L26 10v18.4H7V3.6Z" fill="#fff" stroke="#D8DEE6" strokeWidth="1.3" strokeLinejoin="round" />
        <path d="M19.6 3.6V10H26" fill="#EEF2F7" stroke="#D8DEE6" strokeWidth="1.3" strokeLinejoin="round" />
        <path d="M10.4 15h11M10.4 18.4h11M10.4 21.8h7" stroke="#9AA7B4" strokeWidth="1.4" strokeLinecap="round" />
      </svg>
    )
  }
  if (['js', 'ts', 'tsx', 'jsx', 'py', 'go', 'rs', 'java', 'c', 'cpp', 'cs', 'html', 'css', 'sh'].includes(e)) {
    return (
      <svg width={size} height={size} viewBox="0 0 32 32" fill="none" className={className}>
        <path d="M7 3.6h12.6L26 10v18.4H7V3.6Z" fill="#fff" stroke="#D8DEE6" strokeWidth="1.3" strokeLinejoin="round" />
        <path d="M19.6 3.6V10H26" fill="#EEF2F7" stroke="#D8DEE6" strokeWidth="1.3" strokeLinejoin="round" />
        <path d="M13.6 15.6 10.4 19l3.2 3.4M18.8 15.6 22 19l-3.2 3.4" stroke="#2C7BE5" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    )
  }

  // 视频 / 音频
  if (['mp4', 'mkv', 'avi', 'mov', 'wmv', 'flv', 'webm'].includes(e)) {
    return (
      <svg width={size} height={size} viewBox="0 0 32 32" fill="none" className={className}>
        <rect x="4" y="6" width="24" height="20" rx="3" fill="#EDE7FB" stroke="#7C5CC4" strokeWidth="1.4" />
        <path d="M14 12.4l6.4 3.6-6.4 3.6v-7.2Z" fill="#7C5CC4" />
      </svg>
    )
  }
  if (['mp3', 'wav', 'flac', 'aac', 'ogg', 'm4a'].includes(e)) {
    return (
      <svg width={size} height={size} viewBox="0 0 32 32" fill="none" className={className}>
        <circle cx="16" cy="16" r="11" fill="#E6F3FB" stroke="#2C8FB8" strokeWidth="1.4" />
        <path d="M19.4 11.6v8.6a2.6 2.6 0 1 1-2.6-2.6" stroke="#2C8FB8" strokeWidth="1.6" strokeLinecap="round" />
        <circle cx="14.2" cy="19.6" r="1.4" fill="#2C8FB8" />
      </svg>
    )
  }

  // 可执行
  if (e === 'exe' || e === 'msi' || e === 'bat' || e === 'cmd') {
    return (
      <svg width={size} height={size} viewBox="0 0 32 32" fill="none" className={className}>
        <rect x="4" y="5" width="24" height="22" rx="3" fill="#E8F0FA" stroke="#5C8FD1" strokeWidth="1.4" />
        <path d="M8.4 11.4h15.2M8.4 16h15.2M8.4 20.6h9.6" stroke="#5C8FD1" strokeWidth="1.5" strokeLinecap="round" />
        <circle cx="22.6" cy="20.6" r="3" fill="#2C7BE5" />
      </svg>
    )
  }

  // 印刷格式：给个明确标签，避免看起来像空白纸张
  if (e === 'eps') {
    return <Paper size={size} className={className} accent="#7C5CC4" label="EPS" />
  }
  if (e === 'indd' || e === 'idml') {
    return <Paper size={size} className={className} accent="#E2574C" label="ID" />
  }

  return <Paper size={size} className={className} accent="#B9C4D0" />
}

/** 系统 Logo（标题栏用），极光蓝渐变 + 文件夹 */
export function AppMark({ size = 22, className }: IconProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" fill="none" className={className}>
      <defs>
        <linearGradient id="appMark" x1="0" y1="0" x2="32" y2="32" gradientUnits="userSpaceOnUse">
          <stop stopColor="#5CB0FF" />
          <stop offset="1" stopColor="#0067C0" />
        </linearGradient>
      </defs>
      <rect width="32" height="32" rx="7" fill="url(#appMark)" />
      <path
        d="M8 12.2c0-.9.7-1.6 1.6-1.6h4.3c.4 0 .8.2 1.1.5l1.2 1.1h6.2c.9 0 1.6.7 1.6 1.6v8.4c0 .9-.7 1.6-1.6 1.6H9.6c-.9 0-1.6-.7-1.6-1.6v-10Z"
        fill="#fff"
        fillOpacity=".95"
      />
    </svg>
  )
}
