# CHANGELOG.md — AuraExplorer 变更日志

本文件记录 AuraExplorer 的所有重要变更。
格式遵循 [Keep a Changelog](https://keepachangelog.com/zh-CN/1.1.0/)，版本号遵循 [语义化版本](https://semver.org/lang/zh-CN/)。

分类说明：`新增 Added` / `变更 Changed` / `修复 Fixed` / `移除 Removed` / `安全 Security` / `文档 Docs`

---

## [Unreleased]

### 计划中

- M3：自定义常驻文件夹标签（持久化、别名、排序、一键定位）。

---

## [0.2.0] - 2026-12-10

### 新增 Added

#### 界面（Win11 Fluent Design 浅色）
- **无边框自绘窗口**：`frame: false` + 自绘标题栏，Windows 11 DWM 自动圆角与阴影，尺寸 1180×760。
- **多标签页**：新建（`Ctrl+T`/`+` 按钮）、切换（点击）、关闭（`×` / 鼠标中键 / `Ctrl+W`），至少保留一页，标签标题随路径实时更新。顶部结构已为 M3 常驻标签预留独立区域。
- **自绘窗口控制按钮**：最小化 / 最大化（含还原态图标切换）/ 关闭（悬停变红 `#c42b1c`）。
- **导航栏**：后退 / 前进 / 返回上级 / 刷新 + 可点击面包屑 + 当前文件夹实时搜索。
- **可编辑地址栏**：点击面包屑空白处切换为输入框，回车跳转，`Esc` 取消，非法路径友好提示。
- **面包屑深层路径适配**：各分段 `shrink-0` 防止被挤成 0 宽，超长时横向滚动并自动滚到当前层。
- **快捷操作工具栏**：新建文件夹、重命名、复制、剪切、粘贴、删除（回收站）、排序菜单、视图切换。
- **排序**：名称 / 修改日期 / 类型 / 大小，点击同项切换升/降序（文件夹始终优先）。
- **左侧导航栏**：常用位置（桌面/下载/文档/图片，动态读取）+ 此电脑（动态盘符 + 已用/总容量进度条，>75% 琥珀色、>90% 红色告警）。
- **「此电脑」虚拟视图**：盘符卡片网格，展示可用/总容量。
- **底部状态栏**：项目总数、总大小、已选中项数与大小、当前视图模式。
- **Win11 圆角右键菜单**：图标 + 名称 + 快捷键提示 + 分隔线 + 危险项红色，边缘自动避让，点击外部/`Esc`/窗口失焦自动关闭。
- **模态确认框**：删除操作二次确认，危险操作红色主按钮，`Enter` 确认 / `Esc` 取消。
- **右下角轻提示（Toast）**：成功/错误/信息三态，3.2 秒自动消失，可手动关闭。
- **Win11 风格动效**：菜单缩放淡入、对话框弹入、Toast 侧滑入。

#### 文件管理能力
- **真实目录浏览**：盘符、常用位置、深层路径读取，文件夹优先自然排序。
- **双击/`Enter` 打开**：文件夹导航，文件调用系统默认程序（`shell.openPath`）。
- **多选**：单选、`Ctrl` 多选、`Ctrl+A` 全选、方向键移动选中、空白处点击清空。
- **列表视图**：名称 / 修改日期 / 类型 / 大小四列，按扩展名显示差异化图标与配色。
- **大图标视图**：网格卡片 + 图片缩略图（JPG/PNG/WebP/GIF/BMP/SVG 等）。
- **缩略图零卡顿方案**：新增自定义特权协议 `aura-file://thumb/?p=<encoded path>`，由主进程直接以文件流返回，Chromium 自行解码并缓存；`loading="lazy"` + `decoding="async"` 保证大目录滚动流畅。**不使用 base64 IPC**（避免内存泄漏与卡顿）。
- **新建文件夹**：创建后自动进入行内重命名态（默认选中「新建文件夹」全名）。
- **行内重命名**：`F2` 或右键触发，默认只选中主文件名（不含扩展名），`Enter` 提交 / `Esc` 取消 / 失焦提交。
- **复制 / 剪切 / 粘贴**：`Ctrl+C` / `Ctrl+X` / `Ctrl+V`，跨目录支持，同名自动追加 `(1)` 后缀。
- **删除到回收站**：`Delete` 或右键，二次确认后调用 `shell.trashItem`，**严禁永久删除**；失败时提示具体原因（如文件被占用）。
- **在资源管理器中显示**：`shell.showItemInFolder` 定位到系统资源管理器。
- 常用快捷键：`F2` `Delete` `F5` `Backspace` `Enter` `↑` `↓` `Ctrl+C/X/V/A/T/W` `Ctrl+Shift+N`。

#### 主进程能力
- 新增 IPC：`fs:listKnownFolders`、`fs:thumbUrl`。
- 新增 `electron/services/file-protocol.ts`：注册 `aura-file` 特权 scheme，仅允许图片扩展名，非法扩展名返回 403，防止探测系统文件。
- `fs:readDir` 增强错误分类：`EACCES/EPERM` → 「无访问权限：该文件夹受系统保护」；`ENOENT` → 「路径不存在或已被移动」。
- 新增 `fs:listKnownFolders`，`app.getPath` 读取桌面/下载/文档/图片，不存在的自动剔除。
- 开发自检钩子增强：`AURA_CAPTURE_DELAY`（延时截图）、`AURA_CAPTURE_SCRIPT`（注入交互脚本）、`AURA_DIAG=1`（抓取渲染进程 console 与失败请求）。

### 变更 Changed
- `index.html` CSP 放行 `aura-file:` 图片源与 `ws://127.0.0.1:5273` 开发连接。
- `vite.config.ts` 的 `server.host` 固定 `127.0.0.1`（见 BUG-004）。
- 移除 M1 占位组件 `CommandBar.tsx`、`WelcomePane.tsx`，由真实功能组件替代。

### 修复 Fixed
- BUG-007：缩略图协议路径解析失败（URL 把盘符当 hostname），改用 query 传参。
- BUG-008：面包屑中间层级被 Flex 挤成 0 宽度而"消失"。

### 安全 Security
- 删除操作 100% 经 `shell.trashItem`，未引入任何 `fs.unlink` / `fs.rm` 永久删除路径。
- `aura-file` 协议白名单仅图片扩展名，非图片请求一律 403。
- 渲染进程仍无 Node 能力，所有文件操作经 preload 白名单 IPC。
- 删除前必须经过模态二次确认，危险按钮为红色且文案明确「移至回收站」。

### 验证 Verified
- 双份 `tsc --noEmit` 通过（渲染进程 + 主进程）。
- 生产构建通过：`dist/assets/index-*.js` 202.9 KB（gzip 62.2 KB），CSS 21.3 KB。
- 真实环境验证：桌面读取 109 个项目 / 1.2 GB；5 段深层面包屑全部可见；3 张图片缩略图全部解码成功；Ctrl 多选状态栏正确联动；右键菜单 7 项齐全且删除项红色；控制台零报错。

---

## [0.1.0] - 2026-12-10

### 新增 Added

- **项目冷启动**：完成 AuraExplorer（极光资源管理器）工程初始化，确立 Electron + React + TypeScript + Vite + Tailwind CSS + lucide-react 技术栈。
- **7 个核心文档**：`AGENTS.md`、`PRD.md`、`ARCHITECTURE.md`、`TASKS.md`、`BUGS.md`、`CHANGELOG.md`、`README.md` 全部建齐。
- **Electron 主进程骨架**：`electron/main.ts` 创建 1100×720 无边框浅色窗口，`backgroundColor: #f3f3f3`，支持开发/生产双模式加载。
- **安全 preload 桥**：`electron/preload.ts` 通过 `contextBridge` 暴露 `window.aura`，启用 `contextIsolation`、关闭 `nodeIntegration`。
- **IPC 通道常量中心**：`electron/ipc-channels.ts` 统一定义 `app:*` / `fs:*` / `store:*` 通道名，避免硬编码散落。
- **基础服务层**：
  - `electron/services/fs-service.ts`：盘符枚举、目录读取、路径校验、回收站删除、系统默认程序打开、图片保存。
  - `electron/services/store-service.ts`：`userData/data/*.json` 原子读写（临时文件 + rename），非法 JSON 自动备份降级。
- **IPC handler 注册**：`app` / `fs` / `store` 三组 handler，统一 `IpcResult<T>` 响应包络，全部 try/catch 兜底。
- **渲染进程启动界面**：Win11 Fluent 浅色三栏布局——顶部占位标签栏（含窗口控制按钮占位）、左侧栏（快速访问/盘符占位）、主内容区显示「AuraExplorer 初始化成功」。
- **Tailwind 语义色 token**：`aura-bg / surface / card / border / accent / text-*` 等，统一 Fluent 浅色系。
- **开发编排脚本**：`scripts/dev.mjs` 组合 esbuild watch + Vite dev server + Electron 启动；`scripts/build-electron.mjs` 生产构建主进程。
- **工程配置**：双 `tsconfig`（渲染/主进程分离）、`vite.config.ts`（`base: './'`、别名 `@`）、`postcss.config.js`、`.gitignore`、`electron-builder` NSIS 配置。
- **Git 仓库初始化**：完成首次提交 `chore: init AuraExplorer project and 7 core docs`。
- **GitHub 远程仓库**：已在 `zhang5201412-lab/AuraExplorer` 创建仓库并推送 `main` 分支，本地分支已建立 upstream 跟踪。

### 技术决策 Changed

- **拼图引擎采用渲染进程 HTML5 Canvas 2D API**，明确禁止引入 `sharp`、`node-canvas` 等原生编译依赖，规避 Windows 编译环境风险。
- **本地持久化采用 JSON 文件**（`app.getPath('userData')/data/`），不使用 SQLite，避免 `better-sqlite3` 原生模块 ABI 问题。
- **产品定位为独立应用**，不修改/替换/Hook Windows `explorer.exe`，确保系统安全。

### 已知限制 Known Limitations

- 启动界面为占位骨架，顶部标签栏与左侧栏内容为静态占位，真实功能在 M2/M3 实装。
- 受限桌面/远程会话需显式设置 `AURA_DISABLE_GPU=1` 与 `AURA_NO_SANDBOX=1` 才能启动（见"环境适配"）。正常 Win11 桌面无需任何环境变量。

### 环境适配 Environment Compatibility

冷启动过程中定位并修复了 4 个与宿主环境强相关的问题（详见 `BUGS.md` BUG-001~006）：

| 环境变量 | 作用 | 何时需要 |
| --- | --- | --- |
| `AURA_DISABLE_GPU=1` | 关闭硬件加速 + `in-process-gpu` | GPU 进程崩溃（远程桌面 / 虚拟机 / 受限沙箱） |
| `AURA_NO_SANDBOX=1` | `no-sandbox` + `disable-gpu-sandbox` | 页面加载 `ERR_FAILED`，仅 `data:` URL 可用 |
| `AURA_OPEN_DEVTOOLS=1` | 开发模式自动打开 DevTools | 调试时按需开启 |
| `AURA_CAPTURE=<path>` | 页面就绪后截图并退出 | 自动化验证窗口渲染 |

`scripts/dev.mjs` 启动 Electron 时自动剔除 `ELECTRON_RUN_AS_NODE`，避免 electron 退化为纯 Node 运行。

### 安全 Security

- 渲染进程 `contextIsolation: true`、`nodeIntegration: false`、`sandbox` 保持默认开启。
- 所有主进程能力经 preload 白名单暴露，IPC 通道名集中管理。
- 删除操作统一走 `shell.trashItem`（系统回收站），禁止 `fs.unlink` 永久删除。

---

## 版本索引

| 版本 | 日期 | 里程碑 | 摘要 |
| --- | --- | --- | --- |
| 0.2.0 | 2026-12-10 | M2 | Win11 Fluent 界面 + 核心本地文件管理（多标签/面包屑/双视图/增删改查/回收站） |
| 0.1.0 | 2026-12-10 | M1 | 项目冷启动：7 文档 + 骨架 + 启动界面 + Git |
