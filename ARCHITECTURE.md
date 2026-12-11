# ARCHITECTURE.md — AuraExplorer 技术架构说明

| 项目 | 内容 |
| --- | --- |
| 文档版本 | v1.4.1 |
| 最后更新 | 2026-12-11 |
| 架构形态 | Electron 主进程 + Preload 桥 + React 渲染进程 |

---

## 1. 技术选型与理由

| 层 | 选型 | 版本 | 选型理由 |
| --- | --- | --- | --- |
| 桌面容器 | Electron | ^33 | 成熟的跨平台桌面方案；Windows x64 提供预编译二进制，**无需本地 C++ 编译**；Chromium 内核自带完整 Canvas / File API 能力 |
| UI 框架 | React | ^18 | 组件化、生态成熟；并发特性适配大列表渲染 |
| 语言 | TypeScript | ^5.6 | 严格类型约束，降低 IPC 接口错配风险 |
| 构建 | Vite | ^5.4 | 秒级 HMR；`base: './'` 适配 Electron `file://` 加载 |
| 样式 | Tailwind CSS | ^3.4 | 原子类 + 语义 token，快速还原 Fluent Design；无运行时开销 |
| 图标 | lucide-react | ^0.46 | 纯 SVG 组件，**零原生依赖**，风格与 Fluent 接近 |
| 主进程构建 | esbuild | ^0.24 | 极快，直接把 `electron/*.ts` 编译为 CommonJS，避免 tsc 多配置复杂度 |
| 打包 | electron-builder | ^25 | Windows NSIS 安装包，配置成熟 |

### 1.1 为什么不用原生图像库

- `sharp` / `node-canvas` / `canvas` 均需 node-gyp 或预编译二进制匹配 Electron ABI，在 Windows 上极易出现 `NODE_MODULE_VERSION` 不匹配、缺少 MSVC 构建工具等编译错误。
- 本项目的拼图需求（网格裁切、文字绘制、PNG 导出）**HTML5 Canvas 2D API 完全覆盖**，且运行在渲染进程，零安装成本、零编译风险。
- 结论：**拼图引擎 100% 使用渲染进程 Canvas，禁止引入任何原生图像依赖。**

### 1.2 为什么不用 SQLite

- MVP 数据量极小（标签几十条），JSON 文件足够。
- `better-sqlite3` 属原生编译依赖，触碰技术红线。
- JSON 便于用户手动排查与迁移。

---

## 2. 进程架构

```
┌─────────────────────────────────────────────────────────────┐
│                     Main Process (Node.js)                  │
│  electron/main.ts                                           │
│   ├─ BrowserWindow 创建（Win11 无边框/圆角/标题栏定制）      │
│   ├─ IPC Handler 注册（ipc-main/*）                          │
│   ├─ 文件系统服务 fs-service.ts（读目录/删除到回收站/打开）  │
│   └─ 存储服务 store-service.ts（读写 userData JSON）         │
└──────────────────────────┬──────────────────────────────────┘
                           │ ipcMain.handle / ipcRenderer.invoke
┌──────────────────────────┴──────────────────────────────────┐
│                  Preload (contextBridge)                    │
│  electron/preload.ts                                        │
│   └─ window.aura = { fs: {...}, store: {...}, app: {...} }   │
│      白名单暴露，contextIsolation=true, nodeIntegration=false │
└──────────────────────────┬──────────────────────────────────┘
                           │ window.aura.*
┌──────────────────────────┴──────────────────────────────────┐
│                  Renderer (React + Vite)                    │
│  src/                                                       │
│   ├─ App.tsx / 布局壳                                       │
│   ├─ features/file-browser  文件浏览                        │
│   ├─ features/pinned-tags   常驻标签                        │
│   ├─ features/collage       Canvas 拼图引擎                 │
│   └─ features/toolbox       工具注册表                      │
└─────────────────────────────────────────────────────────────┘
```

**安全边界**

- 渲染进程无 Node 能力，只能调用 `window.aura` 白名单方法。
- 主进程对所有路径参数做 `fs.existsSync` / `stat` 校验后才执行操作。
- 禁止 `nodeIntegration: true`、禁止 `enableRemoteModule`、禁止 `webSecurity: false`。

---

## 3. 目录结构

```
AuraExplorer/
├─ AGENTS.md                  # AI 研发行为规范
├─ PRD.md                     # 产品需求文档
├─ ARCHITECTURE.md            # 本文件
├─ TASKS.md                   # 任务清单与进度
├─ BUGS.md                    # 缺陷追踪
├─ CHANGELOG.md               # 变更日志
├─ README.md                  # 项目说明
├─ package.json
├─ tsconfig.json              # 渲染进程 TS 配置
├─ tsconfig.electron.json     # 主进程 TS 配置
├─ vite.config.ts
├─ tailwind.config.js
├─ postcss.config.js
├─ index.html
├─ scripts/
│  ├─ dev.mjs                 # 开发模式编排（vite + esbuild watch + electron）
│  └─ build-electron.mjs      # 主进程/preload 构建脚本
├─ electron/
│  ├─ main.ts                 # 主进程入口
│  ├─ preload.ts              # contextBridge 白名单
│  ├─ ipc-channels.ts         # IPC 通道常量（唯一来源）
│  ├─ ipc-main/
│  │  ├─ fs-handlers.ts
│  │  ├─ store-handlers.ts
│  │  ├─ pinned-handlers.ts   # 常驻标签 IPC
│  │  ├─ collage-handlers.ts  # 拼图导出 IPC
│  │  ├─ toolbox-handlers.ts  # 工具箱开关 + 批量重命名
│  │  └─ app-handlers.ts
│  └─ services/
│     ├─ fs-service.ts
│     ├─ store-service.ts
│     ├─ pinned-tabs-service.ts  # 原子写入 + 损坏降级
│     ├─ collage-service.ts      # dataURL → 落盘/剪贴板
│     ├─ toolbox-service.ts      # 工具箱开关持久化
│     ├─ batch-rename-service.ts # 批量重命名（扩展名保护 + 冲突避让）
│     └─ file-protocol.ts     # aura-file:// 缩略图协议
├─ src/
│  ├─ main.tsx                # React 挂载
│  ├─ App.tsx                 # 应用壳 + 快捷键编排 + 常驻标签交互
│  ├─ index.css               # Tailwind 入口 + Fluent 基础样式
│  ├─ types/
│  │  ├─ ipc.ts               # IPC 请求/响应类型 + AuraApi
│  │  ├─ models.ts            # 业务模型（PinnedTab/PIN_COLORS/ViewMode/SortField）
│  │  └─ global.d.ts          # window.aura 类型声明
│  ├─ lib/
│  │  └─ format.ts            # 纯函数：大小/日期/类型/路径分割/父级/盘符
│  ├─ hooks/
│  │  ├─ useBrowser.ts        # 标签页 + 历史栈 + 排序 + 选择 + 加载目录
│  │  ├─ usePinnedTabs.ts     # 常驻标签状态 + 乐观更新 + 失效校验
│  │  └─ useFileActions.ts    # 剪贴板 + 增删改 + Toast
│  ├─ components/
│  │  ├─ TitleBar.tsx         # 常驻标签区 | 临时标签页 + 窗口控制
│  │  ├─ PinnedTabBar.tsx     # 常驻标签渲染（色点/失效/拖拽）
│  │  ├─ PinDialog.tsx        # 钉住/编辑浮窗（别名 + 6 色）
│  │  ├─ NavigationBar.tsx    # 前进后退 + 可编辑面包屑 + 固定按钮 + 搜索
│  │  ├─ Toolbar.tsx          # 快捷操作 + 排序菜单 + 视图切换
│  │  ├─ Sidebar.tsx          # 常用位置 + 盘符容量条
│  │  ├─ FileList.tsx         # 列表/大图标视图 + 多选 + 右键
│  │  ├─ ThisPCView.tsx       # 「此电脑」盘符卡片网格
│  │  ├─ StatusBar.tsx        # 项目/选中/大小统计
│  │  ├─ ContextMenu.tsx      # Win11 圆角右键菜单
│  │  ├─ ConfirmDialog.tsx    # 危险操作二次确认
│  │  ├─ ToastStack.tsx       # 右下角轻提示
│  │  ├─ RenameInput.tsx      # 行内重命名输入框
│  │  ├─ FileGlyph.tsx        # 扩展名 → 图标与配色
│  │  └─ Thumbnail.tsx        # aura-file 缩略图
│  ├─ components/
│  │  ├─ FluentIcons.tsx      # 彩色 SVG 图标体系（v1.1.0）
│  │  ├─ QuickTagsBar.tsx     # 独立快捷标签栏 + » 溢出搜索
│  │  └─ SidebarResizer.tsx   # 侧栏 4px 拖拽热区
│  └─ features/
│     ├─ collage/             # M4 一键图片拼图
│     │  ├─ collage-renderer.ts   # 布局 + Canvas 绘制（纯函数）
│     │  └─ CollageDialog.tsx     # 拼图弹窗
│     └─ toolbox/             # M5 效率工具箱
│        ├─ tool-registry.ts      # ★ 工具注册表（新增工具只改这里）
│        ├─ useToolbox.ts         # 开关状态 + 持久化
│        ├─ ToolboxPanel.tsx      # 抽屉主界面（注册表驱动）
│        └─ BatchRenameDialog.tsx # 批量重命名（实时对比预览）
├─ tools/image-replace/       # 内置原生 C# 工具「净图替换」（v1.2.0）
├─ build/                     # 打包资源（icon.ico / icon.png）
└─ release/                   # 打包产物（git 忽略）
├─ scripts/
│  ├─ dev.mjs                 # 开发模式编排（vite + esbuild watch + electron）
│  └─ build-electron.mjs      # 主进程/preload 构建脚本
```

---

## 4. IPC 接口设计

通道名统一在 `electron/ipc-channels.ts` 定义，命名规范 `<域>:<动作>`。

### 4.1 文件系统域 `fs:*`

| 通道 | 入参 | 出参 | 说明 |
| --- | --- | --- | --- |
| `fs:listDrives` | — | `DriveInfo[]` | 列出可用盘符（含容量） |
| `fs:listKnownFolders` | — | `KnownFolder[]` | 常用位置（桌面/下载/文档/图片） |
| `fs:readDir` | `{ path: string }` | `{ entries: FileEntry[] }` | 读取目录条目，权限错误已分类 |
| `fs:getPathInfo` | `{ path: string }` | `PathInfo` | 路径是否存在/是否目录 |
| `fs:openPath` | `{ path: string }` | `{ ok: boolean }` | 用系统默认程序打开 |
| `fs:showInExplorer` | `{ path: string }` | `{ ok: boolean }` | 在系统资源管理器中定位 |
| `fs:createFolder` | `{ parent: string, name: string }` | `{ ok, path }` | 新建文件夹 |
| `fs:createFile` | `{ parent: string, name: string, content?: string }` | `{ ok, path }` | 新建文本文件 |
| `fs:rename` | `{ path: string, newName: string }` | `{ ok, path }` | 重命名 |
| `fs:copy` | `{ sources: string[], targetDir: string }` | `{ ok, results }` | 复制 |
| `fs:move` | `{ sources: string[], targetDir: string }` | `{ ok, results }` | 移动/剪切粘贴 |
| `fs:trash` | `{ paths: string[] }` | `{ ok, failed }` | **移至系统回收站** |
| `fs:saveImage` | `{ defaultName: string, dataUrl: string }` | `{ ok, path? }` | 保存拼图 PNG（弹系统保存框） |
| `fs:thumbUrl` | `{ path: string }` | `string` | 本地路径 → `aura-file://` 缩略图 URL |

### 4.1.1 自定义协议 `aura-file://`（M2 新增）

**用途**：大图标视图加载本地图片缩略图，避免 base64 走 IPC 造成的内存占用与滚动卡顿。

**URL 格式**

```
aura-file://thumb/?p=<encodeURIComponent(绝对路径)>
例：aura-file://thumb/?p=D%3A%5C%E9%A1%B9%E7%9B%AE%5Ca.png
```

**为什么用 query 传参（重要设计决策）**

- 直觉写法 `aura-file://D:/a.png` 会被 WHATWG URL 解析器把 `D:` 当成 **hostname**，小写化为 `d` 并丢弃冒号，路径退化为 `\\d\a.png` → `stat` 失败（见 `BUGS.md` BUG-007）。
- `file://` 前缀替换方案同样不可靠，`net.fetch(file://)` 在 `protocol.handle` 内会报 `ERR_FILE_NOT_FOUND`。
- 把绝对路径整体 `encodeURIComponent` 后放入 query，配合 `?` 前固定的虚拟 host `thumb`，彻底消除路径/主机解析歧义。

**安全约束**

- 仅白名单扩展名（`jpg/jpeg/png/webp/gif/bmp/ico/avif/svg`）可读取，其他一律 `403`，防止借该协议探测系统文件内容。
- 只读，不允许写入。
- 文件流由 `fs.createReadStream` 直接返回，不经网络栈。

**注册时机**：`protocol.registerSchemesAsPrivileged` 必须在 `app.whenReady` **之前**调用；`protocol.handle` 在 ready 之后注册。

**统一响应包络**

```ts
type IpcResult<T> = { ok: true; data: T } | { ok: false; error: string; code?: string }
```

所有 handler 必须 try/catch，禁止把异常直接抛到渲染进程（会导致 `Error invoking remote method` 噪音）。

### 4.2 存储域 `store:*`

| 通道 | 入参 | 出参 | 说明 |
| --- | --- | --- | --- |
| `store:read` | `{ key: string }` | `IpcResult<unknown>` | 读取 `userData/data/<key>.json` |
| `store:write` | `{ key: string, value: unknown }` | `IpcResult<{ ok: true }>` | 原子写入（临时文件 + rename） |
| `store:getUserDataPath` | — | `IpcResult<string>` | 返回 userData 目录，便于"打开数据目录" |

**key 白名单**：`tags`、`settings`、`toolbox`。非法 key 直接拒绝，防止路径穿越。

### 4.3 应用域 `app:*`

| 通道 | 入参 | 出参 | 说明 |
| --- | --- | --- | --- |
| `app:getInfo` | — | `IpcResult<AppInfo>` | 版本、平台、userData 路径 |
| `app:minimize` | — | `IpcResult<null>` | 窗口最小化（自绘标题栏用） |
| `app:maximizeToggle` | — | `IpcResult<boolean>` | 最大化/还原切换 |
| `app:close` | — | `IpcResult<null>` | 关闭窗口 |

### 4.4 常驻标签域 `pinned:*`（M3 新增）

存储路径：`<userData>/pinned-tabs.json`（独立于 `data/` 目录，便于用户定位）

| 通道 | 入参 | 出参 | 说明 |
| --- | --- | --- | --- |
| `pinned:list` | — | `IpcResult<PinnedTabsFile>` | 读取全部标签（自动去重、重排 order） |
| `pinned:add` | `{ path, alias?, color? }` | `IpcResult<PinnedAddResult>` | 新增；校验路径存在且为目录；重复时返回 `duplicated: true` |
| `pinned:update` | `{ id, alias?, color? }` | `IpcResult<PinnedTabsFile>` | 更新别名 / 颜色 |
| `pinned:remove` | `id: string` | `IpcResult<PinnedTabsFile>` | 移除记录（**不动磁盘文件夹**） |
| `pinned:reorder` | `ids: string[]` | `IpcResult<PinnedTabsFile>` | 按 id 顺序重排；未列出的追加末尾（防误删） |
| `pinned:validate` | `ids: string[]` | `IpcResult<Record<string, boolean>>` | 批量校验路径有效性 |

**写入闭环设计**

所有写操作都在主进程完成「`readPinnedTabs()` → 修改数组 → `writePinnedTabs()` 原子写回」的完整流程，
渲染进程只传「增量意图」（新增哪个路径、把哪个 id 移到哪），不传完整数组。
这样避免并发写时用旧数据覆盖新数据。

**可靠性四层防护**

| 层 | 机制 | 触发场景 |
| --- | --- | --- |
| 1. 原子写入 | 先写 `<file>.tmp` 再 `fs.renameSync` 覆盖 | 断电、进程被杀 |
| 2. 结构校验 | `sanitizeTab` 逐条校验必需字段，非法条目丢弃 | 用户手工改坏、旧版本字段变更 |
| 3. 损坏降级 | JSON 非法 → 备份为 `pinned-tabs.bak` → 返回空列表 | 文件截断、编码错误 |
| 4. 运行时兜底 | 启动静默 `pinned:validate` + 点击前再校验一次 | U 盘拔出、文件夹被删/移动 |

**路径唯一性**：`normPath()` 统一分隔符 + 去末尾分隔符 + 转小写，符合 Windows 大小写不敏感语义。

**色板**：`PIN_COLORS` 定义 6 种 Win11 柔和色（蓝/紫/青/绿/橙/粉），存储只存 `key` 不存色值，
未来调整配色无需迁移历史数据。

### 4.5 拼图导出域 `collage:*`（M4 新增）

渲染进程用 Canvas 2D 生成 dataURL，主进程只负责「落盘 / 剪贴板」。
**渲染进程不接触文件系统，主进程不碰像素**，职责边界清晰，且完全规避原生图像库。

| 通道 | 入参 | 出参 | 说明 |
| --- | --- | --- | --- |
| `collage:saveToDir` | `{ dir, dataUrl, format }` | `IpcResult<OperationResult>` | 保存到当前文件夹，同名自动追加 `(1)(2)` |
| `collage:saveAs` | `{ dataUrl, format, defaultDir? }` | `IpcResult<OperationResult>` | 系统另存为对话框；取消返回 `ok:false` |
| `collage:copyToClipboard` | `{ dataUrl, format }` | `IpcResult<OperationResult>` | `nativeImage.createFromDataURL` + `clipboard.writeImage` |

**dataURL 契约**

- 只接受 `data:image/png;base64,` 与 `data:image/jpeg;base64,` 前缀，其余抛「格式非法」。
- `decodeDataUrl()` 统一解析 MIME 与 Buffer，三处复用。

**命名规则**：`Aura拼图_YYYYMMDD_HHmmss.<ext>`，如 `Aura拼图_20261211_090631.png`。

**落盘可靠性**：先写 `<target>.tmp` 再 `fs.renameSync`，避免生成半截图片。

**剪贴板**：`nativeImage.createFromDataURL` 后校验 `isEmpty()`，为空则抛出可读原因
（JPG 在部分平台解析异常时不会静默失败）。

---

## 4.7 拼图渲染引擎（渲染进程）

文件：`src/features/collage/collage-renderer.ts`（纯函数，无 React 依赖）

**布局模型**

```
┌────────────────────────────────────┐
│  padding ( = gap )                 │
│  ┌──────┐ gap ┌──────┐             │  cellW
│  │ 图 1 │     │ 图 2 │             │
│  └──────┘     └──────┘             │
│  pic1.png     pic2.png             │  labelH（可选）
└────────────────────────────────────┘
```

- 列数 `columns` ∈ {2,3,4,5}，行数 `rows = ceil(count / columns)`
- 间距由 `COLLAGE_SPACING_PX` 映射：compact 8 / medium 16 / loose 28
- `padding = gap`，保证四周留白与格间距一致

**防爆内存三层防护**

| 层 | 措施 | 阈值 |
| --- | --- | --- |
| 1 | 图片数上限，超限默认选中前 36 张并提示可调整 | `COLLAGE_MAX_IMAGES = 36` |
| 2 | 总像素上限，超出则单格尺寸按 0.9 逐级缩小（最多 40 次） | `COLLAGE_MAX_PIXELS = 40e6` |
| 3 | 单边上限，同样触发降级 | `COLLAGE_MAX_SIDE = 8192` |

> 为什么是 40MP 而不是 Chromium 的 ~268MP 崩溃线：
> 40MP RGBA 位图约占 160MB 显存/内存，已接近低配机器的安全边界；
> 再大容易出现「导出空白」或整窗卡死。

**缩放模式**

- `contain`（完整显示）：`scale = min(boxW/iw, boxH/ih)`，居中绘制，边缘留白，**不裁切**
- `cover`（整齐铺满）：`scale = max(boxW/iw, boxH/ih)`，配合 `ctx.rect + ctx.clip` 居中裁切

**文件名省略**：二分查找裁切点，保留扩展名，中间插 `…`，避免长文件名溢出格子。

**性能设计**

| 机制 | 作用 |
| --- | --- |
| `Map<path, HTMLImageElement>` 缓存 | 切换列数/间距/文件名等选项时不重新解码，只重绘 |
| 并发限 4 预加载 | 避免几十张大图同时解码造成内存尖峰 |
| 单图失败隔离 | 该格渲染灰底 +「加载失败」，不阻塞整体导出 |
| 图片加载走 `aura-file://` | Chromium 自行解码与缓存，零 base64 IPC 开销 |

**跨源污染（关键）**

Canvas 调用 `toDataURL()` 时若包含跨源图片会抛 `SecurityError`。
本项目 `aura-file:` 已注册为 `standard: true, secure: true` 特权 scheme，
与渲染进程同源，实测 `toDataURL()` 正常（详见 `BUGS.md` BUG-007 的协议演进）。

### 4.7 工具箱与批量重命名域 `toolbox:*` / `batchRename:*`（M5 新增）

存储路径：`<userData>/toolbox-settings.json`

| 通道 | 入参 | 出参 | 说明 |
| --- | --- | --- | --- |
| `toolbox:read` | — | `IpcResult<ToolboxFile>` | 读取工具箱开关 |
| `toolbox:setEnabled` | `{ id, enabled }` | `IpcResult<ToolboxFile>` | 开关某工具，返回最新状态 |
| `batchRename:execute` | `{ paths, options }` | `IpcResult<BatchRenameResult>` | 批量重命名 |

**配置只存关闭项（关键设计）**

```json
{ "version": 1, "updatedAt": "...", "disabled": ["collage"] }
```

只记录 `disabled[]` 意味着 **新增工具默认开启**，后续加工具无需修改或迁移配置文件；
也不会出现"配置里没有这个 id 所以要当作关闭"的歧义。

**批量重命名执行流程（主进程）**

```
校验入参
  → 预检每一条：存在性 / 是否目录 / 生成新主名 / 非法字符 / 保留名
      ↳ 任一条失败 → 整批 throw，不产生半成品
  → 逐条执行 renameSync：
       uniqueTarget(dir, base, ext, taken, selfPath)
         ├─ 目标 === 自己原名        → 直接放行（不追加序号）
         ├─ taken 已占用             → 追加 (1)(2)…
         └─ fs.existsSync 命中       → 追加 (1)(2)…
  → 汇总 results + failed 返回
```

**`uniqueTarget` 的 `selfPath` 是必需参数**（BUG-011）：不传会把文件自己的路径判为冲突，
导致未变更的文件被误加 `(1)`。

**扩展名保护**：`splitName()` 用 `lastIndexOf('.')` 且 `dot > 0` 判断，
`.env` / `.gitignore` 这类以点开头的文件视为**无扩展名**，不会被误拆。

**渲染进程预览必须与主进程同算法**（BUG-012）：
`BatchRenameDialog` 引入 `existingNames`（目录全部文件名）并在本地复用同一套
`uniqueTarget` 规则算出**最终文件名**直接展示，保证「预览即结果」。

### 4.8 工具箱注册表架构（M5 核心）

文件：`src/features/toolbox/tool-registry.ts`

```ts
export interface ToolDef {
  id: string                 // 持久化开关的键，禁止修改
  name: string
  description: string
  icon: ReactNode
  tag: '媒体' | '文件' | '视图'
  hasToolbarEntry: boolean   // 关闭开关时是否同步隐藏工具栏快捷入口
  run: (ctx: ToolRunContext) => void
}
export const TOOL_REGISTRY: ToolDef[] = [ /* 新增工具只在这里加一行 */ ]
```

**扩展方式**（PRD D-1 / D-4 验收）

1. 新建 `src/features/toolbox/my-tool.tsx`（如需弹窗）；
2. 在 `TOOL_REGISTRY` 追加一项；
3. **工具箱主界面 `ToolboxPanel`、`App`、`Toolbar` 零改动**。

`ToolRunContext` 由 `App` 通过 `useMemo` 组装，注入当前目录、选中项、全部条目、
打开各弹窗的回调与 `toast`。工具实现只依赖该上下文，不直接访问组件状态。

**内置工具**

| id | tag | 工具栏入口 | 实现 |
| --- | --- | --- | --- |
| `collage` | 媒体 | 是 | 复用 M4 `CollageDialog` |
| `batchRename` | 文件 | 是 | `BatchRenameDialog` |
| `showHidden` | 视图 | 是 | 切换 `useBrowser(showHidden)` |

**隐藏文件判定（主进程 `fs:readDir`）**

```ts
isHidden = dirent.name.startsWith('.')            // Unix 习惯，零成本
        || hiddenAttrSet.has(dirent.name)         // Windows 真实隐藏属性，来自缓存
```

**性能红线（BUG-014 教训）**

> 主进程热路径里**只允许 O(1) 次子进程调用**，且必须缓存。
> v1.0.0 曾对每个条目调一次 `execFileSync('attrib')`，61 条目 = 2080 ms，
> 用户点常驻标签直接卡 2 秒。

现在的实现：

| 环节 | 做法 | 实测 |
| --- | --- | --- |
| 目录枚举 | `fs.promises.readdir({ withFileTypes: true })` 拿到类型，省掉一半 stat | — |
| 条目属性 | 其余 `stat` 走 `Promise.all` 并发 | 109 条目 ≈ 6 ms |
| 隐藏属性 | **每目录单次** `attrib "<dir>\*" /d`，一次覆盖文件与目录 | 45 ms |
| 编码 | `TextDecoder('gbk')` 解码 ANSI 输出，中文名不乱码 | — |
| 缓存 | 60s TTL + 并发请求合并 + 最多 120 目录；写操作后按目录失效 | 命中 ≈ 1.7 ms |
| 兜底 | 300ms 超时直接放弃（只影响 isHidden 精度，不阻塞列表） | — |

隐藏属性扫描与目录列表**并行**：拿不到就先用「点开头」渲染，绝不阻塞首屏。

**渲染进程 SWR 缓存**

`useBrowser` 内部维护 `Map<dirLower, FileEntry[]>`（LRU 15 个目录）：

- 命中缓存 → **立即渲染，不进入 loading 态**（不闪「正在读取…」），同时后台静默刷新；
- 未命中 → 正常 loading；
- `refresh()`（文件增删改后）→ 先删缓存再读，避免显示旧数据；
- 有缓存时即使读取失败也保留旧内容，不白屏。

---

## 4.9 自绘标题栏拖拽区域（BUG-015）

`frame: false` 窗口能否拖动**完全由 `app-region` 决定**：Chromium 命中测试后
把该区域交给系统当 `HTCAPTION`，JS 事件无法替代。

**规则**

| 元素 | 标记 |
| --- | --- |
| 标题栏主容器、应用名区、标签栏容器（含 `+` 右侧全部空白） | `app-drag` |
| 常驻标签项、临时标签项、`+`、最小化/最大化/关闭 | `app-no-drag` |

**反例（v1.0.0 的 bug）**：给 `flex-1` 的标签栏容器加 `app-no-drag`，
它占满剩余宽度，等于把整片空白从拖拽区挖掉，窗口几乎拖不动。

CSS 同时输出 `-webkit-app-region` 与 `app-region`，并加 `!important`，
避免被 Tailwind 工具类层叠覆盖（`src/index.css` 的 `.app-drag` / `.app-no-drag`）。

双击行为：标题栏空白处 `onDoubleClick` → 最大化/还原；按钮与标签内已 `stopPropagation`。


---

## 5. 打包与发布

| 项 | 配置 |
| --- | --- |
| 构建工具 | `electron-builder` 25.1.8 |
| appId / productName | `com.auraexplorer.app` / `AuraExplorer` |
| 可执行名 | `build.win.executableName = "AuraExplorer"`（纯英文，NSIS 进程检测的匹配基准） |
| 应用图标 | `build/icon.ico`（7 尺寸）+ `build/icon.png` |
| targets | `nsis`（安装包）+ `portable`（免安装） |
| 产物目录 | `release/` |
| 自定义 NSIS | `build.nsis.include = "installer.nsh"` |

| 产物 | 路径 |
| --- | --- |
| 便携版 | `release/AuraExplorer-1.4.1-portable.exe` |
| 安装包 | `release/Setup-AuraExplorer-1.4.1.exe` |
| 解包目录 | `release/win-unpacked/AuraExplorer.exe` |

**零原生依赖**：electron-builder 直接复用 Electron 官方预编译产物，无 node-gyp 环节；
全项目 15 个依赖均为纯 JS。

### 5.1 NSIS 进程检测覆盖机制（v1.4.1 / BUG-033）

`build/installer.nsh` 被 electron-builder 注入到**共享脚本头部**（早于 `common.nsh`），
因此其中只能使用字面量映像名，不能引用 `${APP_EXECUTABLE_FILENAME}` 等后续才定义的宏。

覆盖入口是 `customCheckAppRunning` —— `CHECK_APP_RUNNING` 宏会优先展开它：

```
installSection.nsh / uninstaller.nsh
        ↓ !insertmacro CHECK_APP_RUNNING
allowOnlyOneInstallerInstance.nsh
        ↓ !ifmacrodef customCheckAppRunning
build/installer.nsh → auraEnsureAppClosed
```

判定流程（有界、永不死循环）：

| 步骤 | 行为 |
| --- | --- |
| 1 | `tasklist /FI "IMAGENAME eq AuraExplorer.exe"` + `find /I`，只看退出码，不解析本地化文本 |
| 2 | 命中 → `taskkill /F /T /IM AuraExplorer.exe`（连带渲染/GPU/utility 子进程） |
| 3 | 复查：已消失 → 继续安装 |
| 4 | 仍存在 → 判定为「`taskkill` 都认不出的内核残留记录」，**直接放行**，最多重试 3 轮 |
| 5 | 无论结果如何，**绝不弹「无法关闭」、绝不 `Quit` 中止安装** |

> **为什么不加 `STATUS eq RUNNING`**：实测本机 `tasklist` 对真实运行进程也常报
> `STATUS=Unknown`，该过滤会漏判真实占用。因此改用「先杀后复查」的双重策略，
> 对「真实占用」与「残留记录」都给出正确结果。

安装包产物命名 `Setup-AuraExplorer-${version}.exe`，与主程序 `AuraExplorer.exe`
前缀彻底区分，避免映像名混淆带来的排查与匹配歧义。

### 5.2 退出路径加固（v1.4.1）

关闭主窗口后的退出顺序（`app.on('before-quit')`）：

1. `event.preventDefault()` + `shuttingDown` 幂等标记，避免重入；
2. `clearThumbnailQueue()` —— 作废排队中的缩略图任务，不再触碰 Windows Shell；
3. `cancelAllTransfers()` —— 置共享取消标志并 `worker.terminate()`，**单项 800ms 上限**；
4. `app.exit(0)` 强制退出，跳过可能残留的 `will-quit` 异步等待；
5. 1500ms 看门狗 `setTimeout` 兜底：任何后台任务卡住都强制 `app.exit(0)`。

配套约束：`thumb-service.withTimeout` 的超时定时器、`fs-service` 的 `attrib` 兜底定时器
全部 `unref()`，不让定时器成为事件循环的保活句柄。

**启动诊断 `AURA_TRACE`**

打包版是 GUI 子系统进程，无控制台输出，启动异常时完全静默（见 BUG-013）。
主进程提供 `AURA_TRACE=<file>` 环境变量，逐行追加：

```
boot start dev=false version=1.4.1 exe=...
scheme registered
singleInstanceLock=true
app ready
handlers registered
window created
```

用于验证打包产物是否真的跑起来了，生产运行不受影响。

---

## 6. 数据结构

### 5.1 文件条目 `FileEntry`

```ts
interface FileEntry {
  name: string          // 文件名（含扩展名）
  path: string          // 绝对路径（Windows 反斜杠）
  isDirectory: boolean
  size: number          // 字节；目录为 0
  modifiedAt: number    // 毫秒时间戳
  ext: string           // 小写扩展名，不含点；目录为空串
  isHidden: boolean     // 是否隐藏/系统文件
}
```

### 5.2 常驻标签 `PinnedTab`

存储路径：`<userData>/pinned-tabs.json`

```json
{
  "version": 1,
  "updatedAt": "2026-12-10T12:09:52.971Z",
  "tabs": [
    {
      "id": "pin_1796904583904_x8wxot",
      "path": "H:\\桌面",
      "alias": "我的桌面",
      "color": "teal",
      "order": 0,
      "createdAt": "2026-12-10T12:09:43.904Z"
    }
  ]
}
```

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| `version` | number | 数据结构版本，用于未来迁移 |
| `tabs[].id` | string | 唯一 ID，`pin_<时间戳>_<随机6位>`，不可变 |
| `tabs[].path` | string | 文件夹绝对路径；唯一键，比较时经 `normPath` 归一 |
| `tabs[].alias` | string | 用户自定义别名，1~32 字符，默认取文件夹名 |
| `tabs[].color` | string | 色点 key，取 `PIN_COLORS` 的 `key`（blue/purple/teal/green/orange/pink） |
| `tabs[].order` | number | 排序权重，升序 0..n-1；写入时统一重排 |
| `tabs[].createdAt` | string | ISO 时间串 |

**容错策略**

- 读取失败或 JSON 非法 → 备份为 `pinned-tabs.bak`（同名已存在则追加时间戳），返回空列表，不崩溃。
- 逐条 `sanitizeTab` 校验：`path` 为空的条目直接丢弃；`alias` 超长截断；`order` 非数字按数组下标补。
- 重复路径自动去重，保留 `order` 最小的一条。
- 写入使用「写 `.tmp` → `fs.renameSync`」原子替换，避免断电产生半截文件。

### 5.3 工具箱注册项 `ToolDef`

```ts
interface ToolDef {
  id: string
  name: string
  description: string
  icon: LucideIcon        // 渲染进程内使用
  enabled: boolean
  component: React.ComponentType
}
```

开关状态存储于 `<userData>/data/toolbox.json`：

```json
{ "version": 1, "disabled": ["collage"] }
```

### 5.4 拼图配置 `CollageOptions`

```ts
interface CollageOptions {
  columns: number        // 1~10
  cellSize: number       // 160~640，单元格边长
  showFileName: boolean
  backgroundColor: string
  gap: number            // 单元格间距，默认 8
}
```

---

## 7. 关键实现要点

### 6.1 窗口外观（Win11 Fluent）

- `frame: false` + 自绘标题栏，`backgroundColor: '#f3f3f3'`。
- `titleBarStyle: 'hidden'` 与 `titleBarOverlay` 组合可保留系统控制按钮（M2 实装）。
- 圆角：Windows 11 由 DWM 自动处理（`roundedCorners` 默认开启）。
- 字体：`Segoe UI Variable Display`，回退 `Segoe UI` / `Microsoft YaHei UI`。

### 6.2 大目录性能

- M2 引入虚拟滚动（自研 `useVirtualList`，不引入额外库）。
- 目录读取在主进程异步完成，渲染进程只处理已排序数组切片。

### 6.3 拼图引擎（Canvas）

1. 计算行数 `rows = ceil(n / columns)`。
2. 画布尺寸：`W = columns*cell + (columns+1)*gap`，`H = rows*(cell + labelH) + (rows+1)*gap`。
3. 逐格 `drawImage` 使用 cover 裁切算法（按比例取中心区域）。
4. `devicePixelRatio` 缩放保证导出清晰度（导出时使用 1x 逻辑尺寸，避免超大内存）。
5. 导出：`canvas.toDataURL('image/png')` → IPC `fs:saveImage` → 主进程写文件。

### 6.4 开发模式编排

`scripts/dev.mjs` 流程：

1. `esbuild` 以 watch 模式编译 `electron/main.ts` + `electron/preload.ts` → `dist-electron/`。
2. 启动 `vite` dev server（端口 5273，`strictPort`）。
3. 等待端口就绪 → 启动 `electron .`，注入 `AURA_DEV_SERVER_URL`。
4. 主进程检测到该环境变量时 `loadURL`，否则 `loadFile('dist/index.html')`。
5. 退出时清理子进程。

---

## 8. 构建与产物

| 命令 | 产物 | 说明 |
| --- | --- | --- |
| `npm run dev` | — | 开发模式（HMR） |
| `npm run build` | `dist/` + `dist-electron/` | 生产构建 |
| `npm run pack` | `release/win-unpacked/` | 免安装目录 |
| `npm run dist` | `release/Setup-AuraExplorer-x.y.z.exe` | NSIS 安装包 |

---

## 9. 运行环境适配（环境变量）

主进程与开发脚本支持以下环境变量，用于适配受限桌面环境（远程桌面 / 虚拟机 / CI 沙箱）。
**正常 Win11 桌面无需设置任何变量**，默认即开启硬件加速与完整沙箱。

| 变量 | 处理位置 | 行为 |
| --- | --- | --- |
| `AURA_DISABLE_GPU=1` | `electron/main.ts` | `app.disableHardwareAcceleration()` + `in-process-gpu`，规避 GPU 进程崩溃 FATAL |
| —（RDP 自动） | `electron/main.ts` | 检测 `SESSIONNAME` 以 `RDP` 开头时自动等同 `AURA_DISABLE_GPU=1` |
| `AURA_NO_SANDBOX=1` | `electron/main.ts` | `no-sandbox` + `disable-gpu-sandbox`，解决页面加载 `ERR_FAILED(-2)` |
| `AURA_OPEN_DEVTOOLS=1` | `electron/main.ts` | 开发模式自动打开 DevTools（默认关闭） |
| `AURA_CAPTURE=<png>` | `electron/main.ts` | 页面就绪后截图并退出，用于自动化验证渲染 |
| `ELECTRON_RUN_AS_NODE` | `scripts/dev.mjs` | **启动前强制剔除**。若被宿主注入，electron 会退化为纯 Node，`require('electron')` 只返回路径字符串 |

**Vite 绑定约定**：`server.host` 固定为 `127.0.0.1`。Windows 下 Vite 默认可能只监听 `::1`，导致 Electron 走 `localhost → 127.0.0.1` 时 `ERR_CONNECTION_REFUSED`。

---

## 10. 风险与对策

| 风险 | 影响 | 对策 |
| --- | --- | --- |
| Electron 下载慢/失败 | 无法启动 | 使用 `ELECTRON_MIRROR` 指向国内镜像 |
| 无边框窗口拖拽区失效 | 无法移动窗口 | 标题栏区域加 `-webkit-app-region: drag`，按钮区 `no-drag` |
| 超长路径读写失败 | 深层目录不可用 | 主进程统一加 `\\?\` 前缀兜底（M2 实装） |
| 大图拼图内存溢出 | 崩溃 | 限制单元格 ≤ 640、图片数 > 200 时提示分批 |
| 回收站 API 在部分盘符不可用 | 删除失败 | 捕获异常并提示，不降级为永久删除 |

---

## 11. 缩略图与渲染性能（v1.1.0）

### 9.1 主进程原生缩略图

`electron/services/thumb-service.ts`

```
aura-file://thumb/?p=<path>&s=256
        │
        ├─ LRU 命中（200 张，键 = path@size）  → 直接返回 PNG（~0.1ms）
        └─ 未命中
             ├─ nativeImage.createThumbnailFromPath(path,{w,h})   ← Windows Shell 缩略图缓存
             ├─ 失败 → nativeImage.createFromPath(path).resize()
             └─ 再失败 → 原文件流（保证至少能显示）
```

- 2500ms 超时兜底：系统缩略图提供程序偶发卡死时不让请求悬挂。
- 同 key 并发合并（`inflight` Map），避免同一张图被解码多次。
- `Cache-Control: private, max-age=300`，渲染进程侧也少发请求。
- 渲染进程按显示尺寸向上取档（128/256/384），不做「96px 显示解码 512px」的浪费。

**为什么不用 sharp**：AGENTS 技术红线禁止原生编译依赖；`nativeImage` 是 Electron 内置能力，零额外产物。

### 9.2 渲染性能隔离

| 手段 | 位置 |
| --- | --- |
| `React.memo` 行/卡片 | `FileList.tsx` 的 `FileRow` / `FileCard` |
| props 只传标量 + 稳定回调 | 选中变化只重绘变化项 |
| `useMemo` 缓存格式化结果 | `describeType` / `formatDate` / `formatSize` |
| `loading="lazy"` + `decoding="async"` | `Thumbnail.tsx` |
| 盘符扫描只在初始化一次 | `App.tsx` 挂载时 `Promise.all([listKnownFolders, listDrives])` |

---

## 12. 视图模式与设置持久化（v1.1.0）

`ViewMode = extraLarge | large | medium | small | details`（`VIEW_MODES` 定义尺寸/列宽/行数）。

设置文件：`<userData>/data/settings.json`

```json
{ "version": 1, "viewMode": "large", "sidebarWidth": 240,
  "sidebarVisible": true, "tagsBarVisible": true }
```

- `useSettings` 读取时与 `DEFAULT_SETTINGS` 合并 → 旧版本配置自动升级。
- 写盘节流 200ms（拖拽调宽不会每像素一次 IPC）。
- **StrictMode 陷阱**（BUG-022）：卸载清理必须用 `loadedRef` 守卫，
  否则「挂载→卸载→再挂载」会用默认值覆盖用户配置。

---

## 13. 独立快捷标签栏（v1.1.0）

常驻标签从标题栏迁出，置于地址栏下方（`QuickTagsBar.tsx`）。

**溢出算法**

```
ResizeObserver 监听容器宽度
  ↓
逐个累加 itemRefs[i].offsetWidth + gap
  ↓
超出 (容器宽 - 44px 溢出按钮) 的进入 hiddenTabs
  ↓
hiddenTabs → » N 面板（搜索框覆盖全部标签）
```

- 所有标签都渲染（供测量），溢出的加 `opacity-0 absolute pointer-events-none`，
  既保证测量准确又不产生视觉抖动。
- 搜索范围是**全部标签**（不是只有溢出的），否则用户搜不到已经可见的标签。
- 兼容既有 `pinned-tabs.json`，字段未变，旧数据零迁移。

---

## 14. 侧栏拖拽调宽（v1.1.0）

`SidebarResizer.tsx`：4px 热区 + `pointerdown/move/up`（Pointer Events 比 mouse 更稳），
拖拽中 `body` 禁用文本选中并强制 `col-resize` 光标，松手才落盘。
范围 150~420px，双击恢复 216px。`Ctrl+B` 一键显隐。

---

---

## 15. 内置原生工具：净图替换（v1.2.0）

### 15.1 为什么要内嵌原生进程

`ImageReplace`（净图替换，C# WinForms + GDI+）依赖**精确的 DPI / 厘米换算**
与 Windows 系统绘图 API。任何 JS/Canvas 重写都会引入尺寸误差，
因此**严禁重写业务逻辑**，采用「源码入库 + 独立编译 + 内嵌打包 + 主进程拉起」。

### 15.2 目录与产物

```
tools/image-replace/            ← 上游源码（自带 AGENTS/PRD/ARCHITECTURE/BUGS/TASKS）
├─ Program.cs                   ← 仅微调 Main(args) 与 MainWindow 构造
├─ Batch.cs / PrintResolution.cs / SearchQuery.cs
├─ ThumbnailView.cs / ResultListView.cs
├─ Verify.cs                    ← 自带的回归测试（10 组用例）
├─ build.ps1                    ← 调用 .NET Framework 4.x 编译器
└─ dist/ImageReplace.exe        ← 构建产物（随仓库提交，保证可直接打包）
```

**打包后**：`<安装目录>/resources/tools/ImageReplace.exe`

### 15.3 源码改动（仅两处）

| 位置 | 改动 |
| --- | --- |
| `Program.Main` | 改签名 `Main(string[] args)`；新增 `StartupFolder(args)`：`args[0]` 经 `Path.GetFullPath` 规范化且 `Directory.Exists` 为真才采用，否则返回 `null` |
| `MainWindow` | 新增 `MainWindow(string startupFolder)` 重载（原无参构造委托为 `this(null)`）；构造函数末尾 `Shown += async (…) => await ScanFolder(folder)` |

要点：扫描挂在 `Shown` 事件上，**不阻塞窗口构造**；`initialFolder` 为 null 时
完全走原逻辑，行为与原版零差异。

### 15.4 主进程启动（`image-replace-service.ts`）

```
resolveImageReplacePath()
  ├─ app.isPackaged → process.resourcesPath/tools/ImageReplace.exe
  └─ 开发模式       → app.getAppPath()/tools/image-replace/dist/ImageReplace.exe
        ↓
校验存在 + 是文件 + size > 0（否则抛出可读错误，UI 直接提示）
        ↓
folderPath 非空 && 存在 && 是目录 → args=[folderPath]；否则 args=[]
        ↓
spawn(exe, args, { detached: true, stdio: 'ignore' }) → child.unref()
        ↓
返回 { exePath, withFolder, pid }（便于排查打包路径问题）
```

`detached` 的意义：AuraExplorer 关闭后原生工具**独立存活**，互不牵连。

IPC：`toolbox:launchImageReplace(folderPath)`，统一 `IpcResult` 包络。

### 15.5 打包集成

```json
"extraResources": [
  { "from": "tools/image-replace/dist/ImageReplace.exe", "to": "tools/ImageReplace.exe" }
]
```

即安装后位于 `resources/tools/ImageReplace.exe`，与 `resolveImageReplacePath()` 的生产分支一致。

### 15.6 工具注册

`TOOL_REGISTRY` 第 4 项：`id: 'imageReplace'`，`tag: '原生'`，`hasToolbarEntry: true`。
`ToolRunContext.launchImageReplace(currentDir)` 由 App 注入，`currentDir === ''`（此电脑）
时传空串 → 服务层判定不传参数。

---

## 16. 连续图标缩放与长文件名布局（v1.2.1）

### 16.1 为什么用连续 iconSize 而不是枚举

枚举（`small/medium/large`）无法表达"无级"体验，也无法让菜单与真实尺寸保持一致。
v1.2.1 引入 `iconSize: 32~256` 作为唯一事实来源，`ViewMode` 退化为「区间标签」：

```
presetForSize(size):  <55 → small | 55~94 → medium | 95~159 → large | ≥160 → extraLarge
sizeForPreset(key):   small 40 | medium 68 | large 116 | extraLarge 200
```

- 菜单高亮 = `presetForSize(iconSize)`，点菜单 = `sizeForPreset(key)` 回写 `iconSize`。
- `details` 不参与尺寸体系，切换时不改 `iconSize`（保留上次图标尺寸，方便切回）。

### 16.2 Ctrl+滚轮链路

```
<main ref={attachMain}>            ← 回调 ref：加载态/空态换节点也能重新绑定
   └─ wheel (passive:false)
        if (!ctrlKey) return
        preventDefault()            ← 阻止 Chromium 整页视觉缩放
        direction = deltaY < 0 ? +1 : -1
        ctrlWheelRef.current(dir)   ← 总是调用最新处理函数，避免重绑
             ↓
        zoomRef.current.size += dir * 14   ← 立即写回，同帧多事件可累积
        clamp(32..256)
        setIconSize(size)  (300ms 防抖落盘)
        setViewMode(presetForSize(size))
```

**两个坑（已修）**：

1. 监听最初挂在 `FileList` 的滚动容器上 —— 加载态返回的是 `StateBox`（另一个节点），
   `useEffect([onCtrlWheel])` 不会因节点替换而重跑，监听永久失效。改用回调 ref。
2. 同一帧内连发多个 `wheel`，若从闭包读 `iconSize` 会全部基于旧值计算（等于只缩放一次）。
   改 `zoomRef` 立即写回。

**双保险**：主进程 `webContents.setVisualZoomLevelLimits(1, 1)`，
即使渲染进程漏拦也不会把工具栏一起放大。

### 16.3 60fps：缩放期间不动主进程

- `Thumbnail` 新增 `bucket` 属性；图标视图固定传 `256`。
  若沿用「按显示尺寸取档（128/256/384）」，每跨一档就会触发一次 `aura-file://` 请求 + 主进程解码，
  缩放必然掉帧。
- 缩放只改 CSS：图标容器 `width/height`、网格 `minmax`。
- `iconSize` 落盘 300ms 防抖，滚动过程最多一次 IPC。

### 16.4 长文件名布局（BUG-024）

| iconSize | 卡片最小宽度 | 未选中行数 | 选中 |
| --- | --- | --- | --- |
| ≤48（小） | size+32 | 1（紧凑行内省略） | 单行省略 |
| 55~94（中） | size+32 | 2 | **不截断** |
| 95~159（大） | size+32 | 3 | **不截断** |
| ≥160（超大） | size+32 | **5** | **不截断** |

- `break-words` + `text-center` 保证中英文混排整齐换行、不撑破卡片。
- 选中态 `-webkit-line-clamp: none` + `overflow: visible`，卡片自然向下伸展。
- 悬停 `title` 始终提供完整名称。

---

## 17. 拖拽体系（v1.3.0）

### 17.1 三种拖拽互不干扰

| 类型 | 触发 | 机制 |
| --- | --- | --- |
| 内部移动/复制 | 拖动视图项 | HTML5 DnD + `dragSession` 载荷 |
| 拖入（外部→本应用） | 从资源管理器/微信拖入 | `webUtils.getPathForFile` → `fs:copy` |
| 拖出（本应用→外部） | 指针越过窗口边界 | `webContents.startDrag` |

**边界判定**：`useDragOut` 监听 `dragleave`（`relatedTarget` 为空）与 `mousemove`，
坐标落在窗口外 2px 内才触发 `startDrag`；一旦触发即 `dragSession.end()`，
内部投放自然失效。未越界时内部 DnD 不受影响。

### 17.2 载荷与投放（事件委托）

`src/lib/drag-session.ts`（模块级单例）：

```ts
interface DragPayload { paths: string[]; sourceDir: string; allDirectories: boolean; allFiles: boolean }
dragSession.start / get / end
registerDragResolver((entryPath, isSelected) => DragPayload)   // 由 FileList 注册
```

为什么单例：`dataTransfer.getData()` 在 `dragover` 阶段读不到，只能靠 `types.includes()`，
拿不到「拖了哪些文件」。单例让任意目标在 dragover 时即可读到完整载荷。

**为什么用 `registerDragResolver` 而不是把 `selected` 数组传给每张卡片**：
卡片是 `React.memo`，透传新数组会让上百张卡片全部重渲染，破坏选择性能。

`src/hooks/useDirDropZone.ts`：容器级 `dragenter/over/leave/drop`，
用 `(e.target).closest('[data-drop-dir]')` 找目标目录。
每个可投放元素只标一个 `data-drop-dir` 属性，不单独绑定事件。

投放锚点分布：

| 位置 | 锚点 |
| --- | --- |
| 文件夹卡片 / 行 | `data-drop-dir={entry.path}` |
| 列表滚动容器与 `<main>` | `data-drop-dir={currentDir}`（空白处投放 → 同目录提示） |
| 侧栏常用位置 / 盘符 | `data-drop-dir={folder.path}` / `X:\` |
| 面包屑每一段 | `data-drop-dir={crumb.path}` |
| 快捷标签 | `data-tag-dir={tab.path}`（多带一个属性以区分「固定」与「移入」） |

### 17.3 目录归一化（踩过的坑）

`'D:\'.replace(/[\\/]+$/,'')` → `'D:'`，而 Node 把 `'D:'` 解析为「该盘的当前工作目录」，
导致拖到盘符根时文件被移进进程 CWD。统一用：

```ts
export function normalizeDir(p: string): string {
  const t = p.replace(/\//g, '\\').replace(/[\\/]+$/, '')
  if (/^[A-Za-z]:$/.test(t)) return `${t}\\`
  return t
}
```

### 17.4 跨盘移动

`fs.renameSync` 跨卷抛 `EXDEV`，`transfer()` 捕获后降级为
`fs.cpSync(递归) → fs.rmSync(源)`，语义等同文件管理器的「移动」。

### 17.5 失败语义

`transfer()` 返回 `OperationResult { ok, failed[] }`，而 IPC 信封也是 `IpcResult { ok }`。
**两层都要判**：只判信封会把「全部条目被拦截」误判为成功（v1.3.0 修复）。

---

## 18. 缩略图与系统图标（v1.3.0）

### 18.1 两条协议

```
aura-file://thumb/?p=<path>&s=256   缩略图（Windows Shell，全格式）
aura-file://icon/?p=<path>          真实关联图标（app.getFileIcon）
```

`thumb` 失败时协议层**自动回退 icon** 并直接返回 PNG，
所以前端只写一条 `<img>` 即可，不需要感知"有没有缩略图"。

### 18.2 全格式不再走白名单

v1.1 只允许 9 种图片扩展名，PSD/AI/PDF/INDD/CDR 一律 403（BUG-027）。
现在安全边界改为：**路径存在 + 是普通文件 + 体积 ≤ 512MB**，不再按扩展名拦截。
`SVG` 单独处理（矢量，直接回原文件，`nativeImage` 解不了）。

### 18.3 并发与缓存（性能红线）

| 项 | 值 |
| --- | --- |
| 并发上限 | **4**（超出排队，`acquireSlot/releaseSlot`） |
| 缩略图 LRU | **300** |
| 图标缓存 | 按扩展名 512 条 + 按路径 1024 条 |
| 超时 | 2.5s（系统缩略图提供程序卡住时回退） |
| 同 key 合并 | `thumbInflight` |

`getFileIcon` 失败也缓存 `null`，避免大量无图标文件反复打系统 API。

### 18.4 前端渲染

| 视图 | 实现 |
| --- | --- |
| 大/超大图标 | `Thumbnail`（thumb → icon 自动回退） |
| 小图标 | `FileTypeIcon`（只取系统图标，省解码） |
| 详细信息 | `FileTypeIcon`（17px） |
| 文件夹 | `FluentFolder`（Win11 明黄渐变立体） |

系统图标在 Windows 上只有 32px，`Thumbnail` 记录来源，图标模式下限制为 ≤64px 居中，
不拉伸到 200px，避免糊成一片。

---

### 17.6 投放效果协商（v1.3.1 踩坑）

HTML5 DnD 有一条容易忽略的规范约束：**`dropEffect` 必须是 `effectAllowed` 的子集**，
否则浏览器判定投放非法，**连 `drop` 事件都不派发**（表现就是"气泡出现了但松手没反应"）。

v1.3.0 的错配：

| 阶段 | 值 | 结果 |
| --- | --- | --- |
| dragstart | `effectAllowed = 'copyMove'` | — |
| dragover（固定标签） | `dropEffect = 'link'` | ❌ link ∉ copyMove → drop 被吞 |

修正：`effectAllowed = 'all'`，固定标签用 `dropEffect = 'copy'`。
另在 `dragstart` 双写 `application/x-aura-paths` 与 `application/x-aura-drag`，
`drop` 阶段若模块会话被清空，可用 `dataTransfer.getData()` 兜底恢复路径。

> 自动化测试容易漏掉这类问题：手工 `dispatchEvent(new DragEvent('drop'))`
> 绕过了浏览器 Effects 协商，只有真实拖拽才会暴露。

### 18.5 图标分辨率策略（v1.3.1）

```
真缩略图（≥128px）        → 铺满容器
位图图标（≤64px）         → 原尺寸 ×1.5，且 ≤72px，居中
常见文档/压缩格式         → 内置 SVG（完全不请求位图）
.lnk                     → shell.readShortcutLink → target/icon → 256 缩略图 → 回退 getFileIcon
```

- `aura-file://thumb/` 支持 `f=0` 关闭协议级图标回退，
  否则前端会把 32px 图标误判成缩略图并铺满容器（这就是马赛克的根因）。
- `.lnk` 的图标缓存必须**按具体路径**，不能按扩展名 —— 否则所有快捷方式共用一张图标。
- 前端用 `naturalWidth` 兜底判断，即使后端行为变化也不会拉伸。

## 19. 右键菜单体系（v1.3.2）

### 19.1 三套菜单，同一组件

`ContextMenu` 只负责**渲染**，菜单内容由 `App.openFileMenu` 按对象构造：

| 右键对象 | 菜单形态 |
| --- | --- |
| 文件 | 快捷栏 + 打开 / 打开方式… / 复制地址 / 压缩 / 资源管理器 / 属性 |
| 文件夹 | 快捷栏 + 打开 / 新标签页 / 钉标签 / 复制地址 / 压缩 / 资源管理器 / 属性 |
| 空白 | 查看 ▸ / 排序方式 ▸ / 粘贴 / 新建 ▸ / 刷新 / 固定标签 / 工具 / 资源管理器 |

`MenuItem.children` 触发一级子菜单；`ContextMenuState.quickActions` 渲染顶部横向图标栏。

### 19.2 定位与边缘防溢出（踩坑）

```ts
const w = el.offsetWidth   // ✅ 布局盒，不受 transform 影响
const h = el.offsetHeight
const left = state.x + w > maxX ? state.x - w : state.x   // 越界翻转
```

**不能用 `getBoundingClientRect()`**：菜单进场动画 `animate-menu-in` 带 `scale`，
首次测量只有 0.96 倍宽，clamp 完动画结束宽度又涨回去 → 仍然溢出 1~5px（实测）。
另外动画期间布局不变，`ResizeObserver` 不触发，必须额外监听 `animationend` 再修一次。
最后再加 CSS `max-width/max-height: calc(100vw/100vh - 16px)` 兜底。

### 19.3 零依赖 ZIP

`archive-service.ts`：

- 写：本地文件头 → DEFLATE(`zlib.deflateRawSync`) → 中央目录 → EOCD；
  文件名带 UTF-8 标志位 `0x0800`；压缩后不比原文件小则存原始数据。
- 读：从尾部找 `0x06054b50` → 读中央目录 → 按 offset 定位本地头 → `inflateRawSync`。
- **Zip-Slip 防护**：解出的每个路径必须 `resolve` 后仍在目标目录内，否则跳过。
- 上限：不支持 ZIP64（超 4GB 的包直接报错，不静默出错）。

### 19.4 系统「打开方式」

主进程用 `spawn` 调 `shell32.dll,OpenAs_RunDLL <path>`（`detached` + `unref`）。
只有系统弹窗才能枚举完整的已注册应用（PS / AI / 浏览器），绝不能自己造一个列表。

### 19.5 剪贴板

渲染进程 `navigator.clipboard` 在窗口失焦时抛 `Document is not focused`（实测），
统一走 `app:writeClipboard` → 主进程 `clipboard.writeText`。

---

## 20. 后台传输引擎（v1.4.0 / BUG-030）

### 20.1 进程边界

```text
Renderer ──fs:copy/fs:move──▶ Main(transfer-service) ──workerData──▶ worker_threads
    ▲                              │                                   │
    └──fs:transferProgress/Done◀───┘◀───progress/done(postMessage)──────┘
```

- 主进程**只**创建 worker、广播进度、汇总结果；不再出现 `cpSync` / `renameSync` / `rmSync` 处理用户文件。
- 工作线程脚本 `electron/workers/transfer-worker.ts` 独立构建为 `dist-electron/transfer-worker.js`，
  随 `dist-electron/**/*` 一同进入 asar，不引入任何原生编译依赖。

### 20.2 分块流式与跨盘语义

- 固定 4MB `Buffer.allocUnsafe`，`fs.promises.open/read/write` 按 offset 顺序写，写满后 `handle.sync()`。
- 同盘移动先走 `fs.promises.rename`（零字节搬运）；`EXDEV` 或权限异常自动降级。
- 跨盘移动：复制时算源 SHA-256，写完读回目标再算一次，一致后才 `fs.promises.rm(源)`。
  任一项失败只清理该项目标，其他项继续执行。

### 20.3 取消与进度

- 每个任务分配一段 `SharedArrayBuffer(Int32)`，worker 在每个分块边界 `Atomics.load`；
  主进程 `fs:cancelTransfer` 只置 1，不强杀线程，由 worker 自行清理残缺目标后回报 `cancelled=true`。
- worker 内 150ms 节流 `postMessage`，主进程用 `webContents.send` 广播给所有窗口。
- 渲染进程 `useTransferProgress` 按「耗时 >300ms 或总量 >5MB」决定是否显示 `TransferProgressCard`；
  小文件操作零打扰。浮窗固定在右下角，`pointer-events` 仅卡片本身，不阻挡列表点击。

---

## 21. 视口虚拟滚动与目录读取（v1.4.0 / BUG-031）

### 21.1 列表 / 网格统一虚拟窗口

- 滚动容器挂 `ResizeObserver` 测真实视口，`onScroll` 记录 `scrollTop`。
- 详细信息行高固定 30px；网格按实测宽度反推列数 `floor((W+gap)/(cardMinWidth+gap))`，
  再按连续 `iconSize` 推导行高，支持 32~256px 无级缩放。
- 只渲染 `[可见起行-2, 可见末行+2]`，外层 spacer 撑出总高度，节点绝对定位。
  1200 项目录实测 DOM 可拖拽项 20~40 个。
- 切换目录 / 视图 / 图标尺寸时重置滚动位置，避免复用旧偏移。

### 21.2 目录请求版本化

- `useBrowser.loadPath` 为每次扫描分配递增 `seq`，先 `fs:cancelReadDir(prevSeq)` 再 `fs:readDir(path, seq)`。
- 主进程 `beginReadDir` 用 `normalizePath(p)`（必须规范化，兼容用户输入的 `/`）登记版本；
  `readDir` 在每次 await 后校验版本，失效立即抛 `StaleReadError`，handler 静默返回空数组，渲染层按 seq 丢弃。
- `stat` 每批 64 个，批间 `setImmediate` 让出事件循环；**绝不递归统计子文件夹大小**
  （递归统计只保留在属性弹窗 `fs:stat`）。

### 21.3 缩略图防卡死

- 切换目录调 `fs:clearThumbnailQueue`：队列代次 +1，唤醒所有 waiter 并返回 null，不积压到新目录。
- 单图超时 1500ms；超过 64MB 的 PSD/PSB/视频直接跳过缩略图回退真实图标。
- 并发上限 3，避免同时占用 Windows Shell 缩略图提供程序。
- 删除前 `invalidateThumbnailsForPath` 清理该路径的 LRU / inflight / 图标缓存，降低 `EBUSY` 概率。

---

## 22. 回收站与永久删除兜底（v1.4.0 / BUG-032）

```text
fs:trash ──▶ 路径净化 + 清缓存 ──▶ shell.trashItem
                                      │
                          成功 ───────┴─────── 失败
                            │                  │
                       succeeded++      分类：占用/权限/不存在/不支持
                                               │
                                        unsupported ──▶ UI 中文二次确认
                                                          │
                                                   fs:deletePermanently
                                                   fs.promises.rm(force)
```

- 路径净化统一 `path.win32.resolve(path.win32.normalize(p))`，盘符根保留尾部 `\`。
- 多选逐项处理，成功数 / 失败原因分别汇总；`OperationResult` 新增 `succeeded` / `trashUnsupported`。
- 常规删除 100% 优先回收站；永久删除只能由独立 IPC 在用户明确确认后触发。
- `AURA_TEST_TRASH_UNSUPPORTED=1` 为自动化验证钩子，默认关闭，不影响生产行为。

---

---

_文档结束_
