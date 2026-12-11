# AuraExplorer（极光资源管理器）

> 颜值与效率拉满的下一代桌面资源管理器

一款独立的 **Windows 11 Fluent Design** 现代风格桌面文件管理器。
**不修改、不替换 Windows 系统底层进程**，与系统资源管理器共存，确保系统绝对安全。

![status](https://img.shields.io/badge/version-0.1.0-blue) ![platform](https://img.shields.io/badge/platform-Windows%2011%20x64-lightgrey) ![license](https://img.shields.io/badge/license-MIT-green)

---

## 核心亮点

| 亮点 | 说明 | 状态 |
| --- | --- | --- |
| Win11 风格基础文件管理 | 多标签页、面包屑、前进/后退、列表/大图标、增删改查、搜索、回收站删除 | ✅ M2 |
| **自定义常驻文件夹标签** | 双入口钉住、自定义别名与 6 色标记、拖拽排序、重启不丢、失效路径友好提示 | ✅ M3 |
| **一键文件夹图片拼图** | 扫描当前文件夹图片，Canvas 2D 生成整齐网格大图，实时预览 + 三种导出方式 | ✅ M4 |
| **内置效率工具箱** | 注册表架构，新增工具只加一个文件；内含批量重命名、隐藏文件开关 | ✅ M5 |

---

## 快速开始（两种方式）

### 方式一：直接双击运行成品（推荐）

| 产物 | 路径 | 说明 |
| --- | --- | --- |
| **便携版** | `release/AuraExplorer-1.0.0-portable.exe` | **双击即用，免安装**（80 MB） |
| 安装包 | `release/AuraExplorer-1.0.0-setup.exe` | NSIS 安装，可选目录、建桌面图标（81 MB） |
| 解包版 | `release/win-unpacked/AuraExplorer.exe` | 绿色目录版，可直接运行（181 MB） |

> 首次运行若被 SmartScreen 拦截：点「更多信息」→「仍要运行」（本版未做代码签名）。

### 方式二：从源码启动

```bash
npm install
npm run dev
```

远程桌面 / 虚拟机（GPU 或沙箱异常时）：

```bash
AURA_DISABLE_GPU=1 AURA_NO_SANDBOX=1 npm run dev
```

### 自己打包

```bash
npm run dist    # 产出 release/ 下的 portable + setup 两个 exe
```

---

## 技术栈

| 层 | 技术 |
| --- | --- |
| 桌面容器 | Electron 33 |
| UI | React 18 + TypeScript 5 |
| 构建 | Vite 5 + esbuild（主进程） |
| 样式 | Tailwind CSS 3 |
| 图标 | lucide-react |
| 拼图引擎 | 原生 HTML5 Canvas 2D（**零原生依赖**） |
| 持久化 | `app.getPath('userData')/data/*.json` |

> **技术红线**：不引入任何需要本地 C++/Python 编译的依赖（`sharp`、`node-canvas`、`better-sqlite3` 等一律禁止）。

---

## 环境要求

- **Node.js** ≥ 18（推荐 20 / 22）
- **npm** ≥ 9
- **Windows 11** x64（开发调试亦可在 Windows 10 上进行）
- 无需安装 Visual Studio / Python / node-gyp

---

## 环境变量速查

| 变量 | 作用 |
| --- | --- |
| `AURA_DISABLE_GPU=1` | 关闭硬件加速并把 GPU 内联到主进程（受限环境用） |
| `AURA_NO_SANDBOX=1` | 关闭渲染沙箱（仅远程桌面/虚拟机用，正常桌面勿开） |
| `AURA_OPEN_DEVTOOLS=1` | 开发模式自动打开 DevTools |
| `AURA_CAPTURE=D://shot.png` | 页面就绪后截图并退出，用于自动化验证 |
| `AURA_TRACE=D://boot.log` | 启动追踪，逐行记录启动阶段（打包版无控制台，排查用） |

> 正常 Windows 11 桌面**不需要**任何环境变量，默认保留硬件加速与沙箱，Canvas 拼图性能更佳。

---

## 常用脚本

| 命令 | 说明 |
| --- | --- |
| `npm run dev` | 开发模式（Vite HMR + Electron 热重载主进程） |
| `npm run typecheck` | 渲染进程与主进程双份类型检查 |
| `npm run build` | 生产构建（`dist/` + `dist-electron/`） |
| `npm run preview` | 构建后以生产模式启动 Electron |
| `npm run pack` | 只打包为免安装目录 `release/win-unpacked/`（快速验证） |
| `npm run dist` | 打包 Windows 成品：便携版 + NSIS 安装包 → `release/` |

---

## 已验证状态（v1.0.0 全量回归）

| 里程碑 | 验收项 | 结果 |
| --- | --- | --- |
| — | 7 个核心文档 | ✅ 建齐并同步至 v1.0.0 |
| — | 双份 TypeScript 类型检查 | ✅ 通过（渲染进程 + 主进程） |
| — | 生产构建 | ✅ `dist/` JS 251.9 KB / CSS 26.2 KB |
| — | 原生编译依赖 | ✅ **零**（15 个依赖全纯 JS） |
| M2 | 面包屑 / 真实目录 | ✅ `此电脑/H:/桌面`，61 个项目 1.2 GB |
| M2 | 列表 / 大图标切换 | ✅ 正常 |
| M2 | **回收站删除** | ✅ 确认框 →「已移至回收站（2 项）」，不永久删除 |
| M3 | 钉住当前目录 | ✅ 按钮变「已固定」，落盘 `回归-桌面:purple` |
| M3 | 顶部标签渲染 | ✅ 标题栏显示常驻标签 |
| M3 | **点击标签跳转** | ✅ 从 Documents 秒跳回 `H://桌面` |
| M3 | 重启持久化 | ✅ 别名 / 颜色 / 顺序 100% 保留 |
| M3 | 失效路径容错 | ✅ 置灰 + 友好提示 + 一键移除 |
| M4 | 拼图实时预览 | ✅ 列数/缩放/间距/文件名切换即刻重绘 |
| M4 | PNG 导出 | ✅ 1324×494，19.1 KB，文件头有效 |
| M4 | JPG 导出 | ✅ 888×972，24.9 KB，JPEG 头尾正确 |
| M4 | 剪贴板 | ✅ `clipboard.writeImage` 成功 |
| M4 | 防爆内存 | ✅ 45 张自动取 36；2 列 804×7792、5 列 2196×3840 均未破限 |
| M5 | 工具箱抽屉 | ✅ 3 个工具 + 扩展占位卡片 |
| M5 | **开关持久化** | ✅ 关闭拼图 → 入口消失；重启仍隐藏；重开恢复 |
| M5 | **批量重命名** | ✅ 前缀/序号模式磁盘真实改名，扩展名全保留 |
| M5 | 冲突避让 | ✅ `b.txt → a (1).txt`，预览与执行完全一致 |
| M5 | 显示隐藏文件 | ✅ 61 项 → 108 项，含真实 Hidden 属性文件 |
| M5 | **打包 exe 启动** | ✅ `version=1.0.0`，窗口创建、渲染完整 |
| 全局 | 控制台报错 | ✅ **零报错** |

---

## 常驻标签怎么用

**钉住一个文件夹（两种入口）**

1. 打开目标文件夹 → 点导航栏右侧的 **「固定」** 图钉按钮 → 改别名 + 选颜色 → 保存
2. 或在文件列表里 **右键任意文件夹** → **「钉为常驻标签」**

**打开与切换**

| 操作 | 效果 |
| --- | --- |
| 左键点常驻标签 | 在当前标签页打开该文件夹 |
| 中键点 / `Ctrl`+左键点 | **在新标签页**打开 |
| 右键点常驻标签 | 管理菜单：重命名换色 / 左移 / 右移 / 取消固定 |
| 按住拖拽 | 调整标签顺序 |

**数据位置**：`%APPDATA%\auraexplorer\pinned-tabs.json`
- 原子写入，断电不会写坏
- 文件损坏会自动备份为 `pinned-tabs.bak` 并降级为空，软件照常启动
- 移除标签**只删记录，不删你的文件夹**

---

## 图片拼图怎么用

**打开**：进入有图片的文件夹 → 点工具栏最左侧 **「一键拼图」**（按钮上会显示图片数量）

支持的格式：JPG / JPEG / PNG / WebP / BMP。文件夹里没有图片时只会弹一句提示，不会打开空窗口。

**调参（左侧，改完立即刷新右侧预览）**

| 选项 | 可选项 |
| --- | --- |
| 选择图片 | 勾选 / 全选 / 取消全选，实时显示「已选 N / M 张」 |
| 每行列数 | 2 / 3 / 4 / 5（按图片数自动推荐） |
| 缩放方式 | 完整显示（不裁切）/ 整齐铺满（居中裁切） |
| 间距风格 | 紧凑 / 适中 / 宽松 |
| 显示文件名 | 开关，默认开 |
| 导出格式 | PNG（无损）/ JPG（体积小） |

**导出（右下三个按钮）**

| 按钮 | 效果 |
| --- | --- |
| 保存到当前文件夹 | 自动命名 `Aura拼图_20261211_090631.png`，保存后自动刷新列表 |
| 另存为… | 系统原生保存对话框，自选路径 |
| 复制到剪贴板 | 直接去微信 / Word 里 `Ctrl+V` 粘贴 |

**保护机制**
- 单次最多 **36 张**，超出的自动只选前 36 张，可手动勾选调整
- 画布像素自动限制在 **40MP / 单边 8192px** 内，超限会等比缩小单格尺寸，不会导出空白图
- 某张图损坏只在该格显示「加载失败」，不影响其他图片导出

---

## 效率工具箱怎么用

**打开**：工具栏右侧「工具箱」按钮，或侧栏底部「效率工具箱」。

工具箱按「媒体 / 文件 / 视图」分组列出所有已注册工具，每个工具卡片右侧有独立开关。

| 工具 | 能力 |
| --- | --- |
| 一键图片拼图 | 复用 M4 能力；**关掉开关后主工具栏的快捷入口同步消失** |
| 批量重命名 | 前缀后缀 / 查找替换 / 按序号命名，带实时新旧对比预览 |
| 显示隐藏文件 | 一键切换，状态持久保存 |

**批量重命名三种模式**

| 模式 | 说明 | 示例 |
| --- | --- | --- |
| 添加前缀 / 后缀 | 前后加文字 | `草稿.docx` → `终稿_草稿.docx` |
| 查找并替换 | 替换主文件名中的文字 | `旧版_报告.docx` → `新版_报告.docx` |
| 按序号重命名 | 基础名_序号 | `a.png` → `照片_01.png` |

**安全保障**：扩展名永不被修改 · 重名自动追加 `(1)(2)` 绝不覆盖 · 任一条非法则整批不执行 ·
预览显示的是**执行后的真实文件名**。

**开关持久化**：`%APPDATA%\auraexplorer\toolbox-settings.json`，只记录已关闭的工具，
重启后保持；新增工具默认开启。

### 新增一个工具（扩展方式）

1. 在 `src/features/toolbox/` 新建你的工具模块；
2. 在 `tool-registry.ts` 的 `TOOL_REGISTRY` 数组追加一项；
3. 完成 —— 工具箱界面、工具栏、App 全部零改动，自动出现在列表里。

---

## 常用快捷键

| 快捷键 | 功能 |
| --- | --- |
| `F2` | 重命名选中项 |
| `Delete` | 移至回收站（弹出确认） |
| `F5` | 刷新当前目录 |
| `Backspace` | 返回上级目录 |
| `Enter` | 打开选中项 |
| `↑` / `↓` | 上下移动选中 |
| `Ctrl+C` / `Ctrl+X` / `Ctrl+V` | 复制 / 剪切 / 粘贴 |
| `Ctrl+A` | 全选 |
| `Ctrl+T` / `Ctrl+W` | 新建 / 关闭标签页 |
| `Ctrl+Shift+N` | 新建文件夹 |
| `Alt+←` / `Alt+→` | 后退 / 前进 |

---

## 测试说明

v1.0.0 采用**端到端自动化验证**为主：通过 `AURA_CAPTURE_SCRIPT` 向真实运行窗口注入脚本，
模拟点击、输入、拖拽等真实交互，再由 DOM 探测断言结果 + 截图留档。

```bash
# 类型检查（最低限度静态测试）
npm run typecheck

# 启动生产构建验证运行时无报错
npm run preview

# 页面就绪后自动截图（配合 AURA_CAPTURE_SCRIPT 可注入验证脚本）
AURA_CAPTURE=D:\shot.png AURA_CAPTURE_DELAY=4000 npm run dev
```

---

## 打包发布

```bash
# 只打免安装目录（快速验证，约 40 秒）
npm run pack

# 打完整产物：便携版 + NSIS 安装包
npm run dist
```

| 产物 | 路径 | 大小 |
| --- | --- | --- |
| 便携版（双击即用） | `release/AuraExplorer-1.0.0-portable.exe` | 80 MB |
| NSIS 安装包 | `release/AuraExplorer-1.0.0-setup.exe` | 81 MB |
| 解包目录 | `release/win-unpacked/AuraExplorer.exe` | 181 MB |

安装包支持自定义安装路径，**不请求管理员权限**，不写入系统目录。
产物目录 `release/` 已加入 `.gitignore`，需自行 `npm run dist` 生成。

---

## 项目文档

文档驱动开发，**代码是文档的实现**。开工前请按顺序阅读：

| 文档 | 作用 |
| --- | --- |
| [AGENTS.md](./AGENTS.md) | AI / 人类研发行为规范（技术红线、收工纪律） |
| [PRD.md](./PRD.md) | 产品需求文档（功能细则 + 验收标准） |
| [ARCHITECTURE.md](./ARCHITECTURE.md) | 技术架构、目录结构、IPC 接口、数据结构 |
| [TASKS.md](./TASKS.md) | 里程碑任务清单与当前进度 |
| [BUGS.md](./BUGS.md) | 缺陷追踪表 |
| [CHANGELOG.md](./CHANGELOG.md) | 版本变更日志 |

---

## 目录结构（简版）

```
AuraExplorer/
├─ electron/          # 主进程 + preload + IPC + 服务层
├─ src/               # React 渲染进程
│  ├─ components/     # 布局与通用组件
│  ├─ features/       # 业务模块（collage 拼图 / toolbox 工具箱）
│  ├─ types/          # IPC 与业务模型类型
│  └─ lib/ hooks/     # 工具函数与自定义 Hook
├─ build/             # 打包资源（icon.ico / icon.png）
├─ scripts/           # 开发编排与主进程构建脚本
├─ release/           # 打包产物（git 忽略，需 npm run dist 生成）
└─ *.md               # 7 个核心文档
```

详见 [ARCHITECTURE.md](./ARCHITECTURE.md) §3。

---

## 安全说明

- 渲染进程 `contextIsolation: true`、`nodeIntegration: false`，无 Node 能力。
- 所有系统能力经 `preload` 的 `contextBridge` 白名单暴露，IPC 通道名集中定义。
- 删除操作一律走系统回收站（`shell.trashItem`），不做不可恢复删除。
- 批量重命名只做 `fs.renameSync`，扩展名永不修改、重名绝不覆盖、非法名整批拒绝。
- 自定义 `aura-file://` 协议只服务图片扩展名，非图片请求一律 403。
- 配置文件（常驻标签 / 工具箱开关）均原子写入 + 损坏自动备份降级，坏文件不会导致应用打不开。
- 不修改注册表、不注册 Shell 扩展、不注入系统进程。
- **零原生编译依赖**：无任何需要 C++/Python 工具链的包。

---

## License

MIT © 2026 zhang5201412-lab
