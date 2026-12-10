import {
  Folder,
  FileText,
  FileImage,
  FileVideo,
  FileAudio,
  FileArchive,
  FileCode,
  FileSpreadsheet,
  FileType,
  File as FileIcon,
} from 'lucide-react'

/** 按扩展名挑选图标与配色，贴近 Win11 资源管理器观感 */
export function FileGlyph({ ext, isDirectory, size = 20 }: { ext: string; isDirectory: boolean; size?: number }) {
  if (isDirectory) {
    return <Folder size={size} className="text-[#dcb67a]" fill="#f5d9a8" strokeWidth={1.5} />
  }

  const common = { size, strokeWidth: 1.5 }

  switch (ext) {
    case 'jpg':
    case 'jpeg':
    case 'png':
    case 'gif':
    case 'webp':
    case 'bmp':
    case 'svg':
    case 'ico':
    case 'avif':
      return <FileImage {...common} className="text-[#4a9eff]" />
    case 'mp4':
    case 'mkv':
    case 'avi':
    case 'mov':
    case 'webm':
      return <FileVideo {...common} className="text-[#c96fd8]" />
    case 'mp3':
    case 'wav':
    case 'flac':
    case 'aac':
    case 'm4a':
      return <FileAudio {...common} className="text-[#e07b53]" />
    case 'zip':
    case 'rar':
    case '7z':
    case 'tar':
    case 'gz':
      return <FileArchive {...common} className="text-[#d9a94f]" />
    case 'xls':
    case 'xlsx':
    case 'csv':
      return <FileSpreadsheet {...common} className="text-[#3fa55c]" />
    case 'doc':
    case 'docx':
      return <FileText {...common} className="text-[#3b7dd8]" />
    case 'ppt':
    case 'pptx':
      return <FileType {...common} className="text-[#d0603f]" />
    case 'pdf':
      return <FileText {...common} className="text-[#d3453a]" />
    case 'js':
    case 'ts':
    case 'tsx':
    case 'jsx':
    case 'json':
    case 'html':
    case 'css':
    case 'py':
    case 'cs':
    case 'java':
      return <FileCode {...common} className="text-[#7a7ad1]" />
    case 'txt':
    case 'md':
    case 'log':
      return <FileText {...common} className="text-[#8a8a8a]" />
    default:
      return <FileIcon {...common} className="text-[#9a9a9a]" />
  }
}

export default FileGlyph