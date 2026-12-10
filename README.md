# AuraExplorer（极光资源管理器）

> 颜值与效率拉满的下一代桌面资源管理器

一款独立的 **Windows 11 Fluent Design** 现代风格桌面文件管理器。
**不修改、不替换 Windows 系统底层进程**，与系统资源管理器共存，确保系统绝对安全。

![status](https://img.shields.io/badge/version-0.1.0-blue) ![platform](https://img.shields.io/badge/platform-Windows%2011%20x64-lightgrey) ![license](https://img.shields.io/badge/license-MIT-green)

---

## 核心亮点

| 亮点 | 说明 | 状态 |
| --- | --- | --- |
| Win11 风格基础文件管理 | 多标签页、面包屑、前进/后退、列表/大图标、增删改查、搜索、回收站删除 | ✅ 已完成（M2） |
| **自定义常驻文件夹标签** | 任意文件夹存为常驻标签，自定义别名/排序，重启不丢失，一键直达 | 规划中（M3） |
| **一键文件夹图片拼图** | 扫描当前文件夹图片，Canvas 生成整齐网格大图，一键导出 PNG | 规划中（M4） |
| **内置效率工具箱** | 模块化工具开关架构，拼图为首个内置工具，预留扩展入口 | 规划中（M5） |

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

## 本地运行

```bash
# 1. 安装依赖
npm install

# 2. 启动开发模式（自动编译主进程 + 启动 Vite + 弹出 Electron 窗口）
npm run dev
```

启动后会自动弹出 1100×720 的浅色窗口，主内容区显示「AuraExplorer 初始化成功」。

> 若 Electron 二进制下载缓慢，可先设置镜像：
> ```bash
> set ELECTRON_MIRROR=https://npmmirror.com/mirrors/electron/
> npm install
> ```

### 受限环境启动

在**远程桌面 / 虚拟机 / 受限沙箱会话**中，Chromium 的 GPU 进程与渲染沙箱可能无法启动，表现为进程崩溃或页面 `ERR_FAILED`。此时加上兼容开关：

```bash
AURA_DISABLE_GPU=1 AURA_NO_SANDBOX=1 npm run dev
```

| 变量 | 作用 |
| --- | --- |
| `AURA_DISABLE_GPU=1` | 关闭硬件加速并把 GPU 内联到主进程 |
| `AURA_NO_SANDBOX=1` | 关闭渲染沙箱（仅受限环境使用，正常桌面勿开） |
| `AURA_OPEN_DEVTOOLS=1` | 开发模式自动打开 DevTools |
| `AURA_CAPTURE=D:\shot.png` | 页面就绪后截图并退出，用于自动化验证 |

> 正常 Windows 11 桌面**不需要**任何环境变量，默认保留硬件加速与沙箱，Canvas 拼图性能更佳。

---

## 常用脚本

| 命令 | 说明 |
| --- | --- |
| `npm run dev` | 开发模式（Vite HMR + Electron 热重载主进程） |
| `npm run typecheck` | 渲染进程与主进程双份类型检查 |
| `npm run build` | 生产构建（`dist/` + `dist-electron/`） |
| `npm run preview` | 构建后以生产模式启动 Electron |
| `npm run pack` | 打包为免安装目录 `release/win-unpacked/` |
| `npm run dist` | 打包为 NSIS 安装包 `release/AuraExplorer Setup 0.1.0.exe` |

---

## 已验证状态（v0.2.0）

| 项目 | 结果 |
| --- | --- |
| 7 个核心文档 | ✅ 建齐并同步至 v0.2.0 |
| 双份 TypeScript 类型检查 | ✅ 通过（渲染进程 + 主进程） |
| 生产构建 | ✅ 通过（`dist/` 203KB JS / 21.3KB CSS） |
| Win11 Fluent 界面 | ✅ 无边框自绘标题栏、多标签页、圆角菜单、动效 |
| 真实目录读取 | ✅ 实测读取桌面 109 个项目 / 1.2 GB |
| 面包屑深层路径 | ✅ 5 段全部可见（`C:\Users\Administrator\Documents`） |
| 列表 / 大图标视图 | ✅ 切换正常，四列数据完整 |
| 图片缩略图 | ✅ `aura-file://` 协议，3 张测试图全部解码（零 base64） |
| 多选与状态栏 | ✅ Ctrl 多选 + 项目数/大小实时联动 |
| 右键菜单 | ✅ 7 项齐全，删除项红色，点击外部关闭 |
| 删除到回收站 | ✅ `shell.trashItem` + 二次确认，无永久删除路径 |
| 控制台报错 | ✅ 零报错（`AURA_DIAG=1` 抓取 console + 失败请求） |
| Git 提交 | ✅ `4fc7240 feat: complete M2 Win11 UI and core file explorer` |
| GitHub 推送 | ✅ 远程 `refs/heads/main` 与本地 HEAD 一致 |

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

MVP 阶段以**手工验收**为主，验收清单直接对应 `PRD.md` 各模块的「验收标准」复选框。

```bash
# 类型检查即最低限度的静态测试
npm run typecheck

# 启动生产构建验证运行时无报错
npm run preview
```

后续里程碑将引入：
- 主进程服务层单元测试（`fs-service` 路径校验、同名冲突后缀、store 原子写入）
- 渲染进程关键交互的组件测试

---

## 打包发布

```bash
# 免安装目录（用于快速验证）
npm run pack

# NSIS 安装包
npm run dist
```

产物位于 `release/`。安装包支持自定义安装路径，不请求管理员权限，不写入系统目录。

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
│  ├─ features/       # 业务模块（file-browser / pinned-tags / collage / toolbox）
│  ├─ types/          # IPC 与业务模型类型
│  └─ lib/ hooks/     # 工具函数与自定义 Hook
├─ scripts/           # 开发编排与主进程构建脚本
└─ *.md               # 7 个核心文档
```

详见 [ARCHITECTURE.md](./ARCHITECTURE.md) §3。

---

## 安全说明

- 渲染进程 `contextIsolation: true`、`nodeIntegration: false`，无 Node 能力。
- 所有系统能力经 `preload` 的 `contextBridge` 白名单暴露。
- 删除操作一律走系统回收站（`shell.trashItem`），不做不可恢复删除。
- 不修改注册表、不注册 Shell 扩展、不注入系统进程。

---

## License

MIT © 2026 zhang5201412-lab
