# CHANGELOG.md — AuraExplorer 变更日志

本文件记录 AuraExplorer 的所有重要变更。
格式遵循 [Keep a Changelog](https://keepachangelog.com/zh-CN/1.1.0/)，版本号遵循 [语义化版本](https://semver.org/lang/zh-CN/)。

分类说明：`新增 Added` / `变更 Changed` / `修复 Fixed` / `移除 Removed` / `安全 Security` / `文档 Docs`

---

## [Unreleased]

### 计划中

- M2：Win11 自绘标题栏、盘符列表、目录浏览、面包屑、前进/后退、右键菜单、搜索。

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
| 0.1.0 | 2026-12-10 | M1 | 项目冷启动：7 文档 + 骨架 + 启动界面 + Git |
