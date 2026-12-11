import type { ReactNode } from 'react'

/**
 * 工具箱工具注册表。
 *
 * ★ 扩展方式：新增工具只需
 *   1) 在同目录新建 `my-tool.tsx`（导出配置）；
 *   2) 在下方 `TOOL_REGISTRY` 数组追加一项。
 *   无需改动工具箱主界面、App、Toolbar 任何代码。
 *
 * 注册项统一描述"这个工具是什么 + 在哪触发 + 开关关掉后隐藏什么"。
 */
export interface ToolDef {
  /** 唯一 id，用于持久化开关状态，禁止后续修改 */
  id: string
  /** 展示名 */
  name: string
  /** 一句话说明 */
  description: string
  /** 图标（统一 lucide-react 组件） */
  icon: ReactNode
  /** 分类标签，用于抽屉分组 */
  tag: '媒体' | '文件' | '视图' | '原生'
  /**
   * 主工具栏快捷入口的隐藏条件：
   *  true → 该工具在工具栏有快捷按钮，开关关闭时同步隐藏
   *  false → 仅在工具箱内出现
   */
  hasToolbarEntry: boolean
  /**
   * 执行动作。由 App 注入所需上下文（当前目录、选中项、打开弹窗等）。
   * 返回 false 表示未能执行（例如缺少前置条件），由调用方决定提示文案。
   */
  run: (ctx: ToolRunContext) => void
}

/** 工具执行时可用的上下文，由 App 组装 */
export interface ToolRunContext {
  /** 当前目录绝对路径，'' 表示「此电脑」 */
  currentDir: string
  /** 当前选中项 */
  selected: { path: string; name: string; isDirectory: boolean }[]
  /** 当前目录全部条目（用于判断是否有可拼图图片） */
  allEntries: { path: string; name: string; isDirectory: boolean; ext: string }[]
  /** 打开拼图弹窗 */
  openCollage: () => void
  /** 打开批量重命名弹窗 */
  openBatchRename: () => void
  /** 拉起内置原生工具「净图替换」（传入当前目录） */
  launchImageReplace: (folderPath: string) => Promise<{ ok: boolean; error?: string }>
  /** 设置隐藏文件显示 */
  setShowHidden: (v: boolean) => void
  /** 当前隐藏文件显示状态 */
  showHidden: boolean
  toast: (kind: 'error' | 'success' | 'info', message: string) => void
}

/** 注册表：新增工具只在这里加一行 */
export const TOOL_REGISTRY: ToolDef[] = [
  {
    id: 'collage',
    name: '一键图片拼图',
    description: '把当前文件夹的图片拼成一张整齐大图，支持实时预览与三种导出方式',
    icon: null, // 由 ToolboxPanel 按 id 映射图标，避免注册表依赖 React 图标细节
    tag: '媒体',
    hasToolbarEntry: true,
    run: (ctx) => {
      if (!ctx.currentDir) {
        ctx.toast('error', '请先打开一个文件夹')
        return
      }
      const count = ctx.allEntries.filter(
        (e) => !e.isDirectory && ['jpg', 'jpeg', 'png', 'webp', 'bmp'].includes(e.ext),
      ).length
      if (count === 0) {
        ctx.toast('info', '当前文件夹没有可拼接的图片')
        return
      }
      ctx.openCollage()
    },
  },
  {
    id: 'batchRename',
    name: '批量重命名',
    description: '为选中的多个文件加前缀/后缀、查找替换或按序号命名，带实时对比预览',
    icon: null,
    tag: '文件',
    hasToolbarEntry: true,
    run: (ctx) => {
      if (!ctx.currentDir) {
        ctx.toast('error', '请先打开一个文件夹')
        return
      }
      const files = ctx.selected.filter((s) => !s.isDirectory)
      if (files.length === 0) {
        ctx.toast('info', '请先在文件列表中选择要重命名的文件（可按住 Ctrl 多选）')
        return
      }
      ctx.openBatchRename()
    },
  },
  {
    id: 'showHidden',
    name: '显示隐藏文件',
    description: '显示以 . 开头或带隐藏属性的文件与文件夹，状态持久保存',
    icon: null,
    tag: '视图',
    hasToolbarEntry: true,
    run: (ctx) => {
      const next = !ctx.showHidden
      ctx.setShowHidden(next)
      ctx.toast('info', next ? '已显示隐藏文件' : '已隐藏系统文件')
    },
  },
  {
    id: 'imageReplace',
    name: '净图替换',
    description: '自动定位当前文件夹，批量查找白底图并按比例/厘米尺寸精准替换',
    icon: null,
    tag: '原生',
    hasToolbarEntry: true,
    run: (ctx) => {
      // 「此电脑」等无具体目录时：不传路径，直接以原生默认行为打开
      void ctx.launchImageReplace(ctx.currentDir).then((res) => {
        if (res.ok) ctx.toast('success', '正在启动「净图替换」…')
        else ctx.toast('error', res.error ?? '启动「净图替换」失败')
      })
    },
  },
]

/** 按 id 取工具定义 */
export function getTool(id: string): ToolDef | undefined {
  return TOOL_REGISTRY.find((t) => t.id === id)
}