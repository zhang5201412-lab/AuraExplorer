# CHANGELOG.md — AuraExplorer 变更日志

本文件记录 AuraExplorer 的所有重要变更。
格式遵循 [Keep a Changelog](https://keepachangelog.com/zh-CN/1.1.0/)，版本号遵循 [语义化版本](https://semver.org/lang/zh-CN/)。

分类说明：`新增 Added` / `变更 Changed` / `修复 Fixed` / `移除 Removed` / `安全 Security` / `文档 Docs`

---

## [Unreleased]

### 计划中

- 无待办里程碑。后续演进方向见 `TASKS.md`「下一步行动」。

---

## [1.4.1] - 2026-12-11

**修复 v1.4.0 安装包在真实机器上无法安装的致命缺陷**，并加固主进程退出路径。零新增依赖，数据与功能完全兼容。

### 修复 Fixed

- **BUG-033 安装包误判「AuraExplorer 无法关闭」**：v1.4.0 安装时弹出「AuraExplorer 无法关闭。请手动关闭它，然后单击重试以继续。」并永久阻塞，但任务管理器中并无 `AuraExplorer.exe` 进程。
  - 根因：electron-builder 默认 `CHECK_APP_RUNNING` 用 `tasklist /FI "IMAGENAME eq AuraExplorer.exe" | find.exe` 判断，**只看 find 退出码、不看进程状态**。Windows 上「已退出但内核对象未回收」的残留记录（`ThreadCount=0`、`STATUS=UNKNOWN`，任务管理器不可见，`taskkill` 报「拒绝访问」）同样会被列出 → 误判为运行中 → `taskkill` 反复失败 → 弹窗 + `Quit` 中止安装。
  - 修复：新增 `build/installer.nsh` 注入 `customCheckAppRunning` 覆盖默认实现。查询与结束进程均严格限定精确映像名 `AuraExplorer.exe`（用字面量，避免与 `Setup-AuraExplorer-*.exe`、卸载器混淆）；查到即 `taskkill /F /T` 关闭，**关闭后复查**：已消失则继续安装，仍存在则判定为 `taskkill` 都认不出的残留记录并**直接放行**；最多 3 轮有界重试，**任何情况都不再弹「无法关闭」、不再 `Quit`**。
  - 安装包产物改名 `Setup-AuraExplorer-${version}.exe`，与主程序 `AuraExplorer.exe` 前缀彻底区分。
- **退出加固**：关闭主窗口时 `before-quit` 先 `preventDefault`，依次清空缩略图队列 → 终止全部 `worker_threads`（单项 800ms 上限）→ `app.exit(0)`；并设 1500ms 看门狗强制退出。`thumb-service` 超时定时器与 `fs-service` 的 `attrib` 兜底定时器全部补 `unref()`，不再拖住进程退出。

### 变更 Changed

- `package.json`：`version` → `1.4.1`；`build.win.executableName` 显式设为纯英文 `AuraExplorer`；`build.nsis.include` 指向 `installer.nsh`；`build.nsis.artifactName` 改为 `Setup-AuraExplorer-${version}.${ext}`。

### 验证 Verified

- **A/B 对照**：剥离自定义脚本的对照包 `/S` 安装**稳定 `exit=2`**（连跑 3 次全部复现阻塞）；修复包**稳定 `exit=0`**（连跑 3 次全部成功，全程无弹窗）。
- 测试机天然存在两条 `ThreadCount=0`、`taskkill` 报「拒绝访问」的 `AuraExplorer.exe` 残留记录，与用户报告现象同构。
- 全新安装 4.2s、1.4.1 覆盖 1.4.1 5.6s、主程序运行中覆盖安装 6.1s，均 `exit=0` 且版本正确。
- 关窗退出：空闲态 **332ms**、跨盘 220MB 复制进行中 **627ms** 彻底消失，目标目录无残缺文件。
- 注入 `!error` 自检确认 `installer.nsh` 被编入脚本头部（makensis 报错定位 `<stdin>` 第 75 行）。

---

## [1.4.0] - 2026-12-11

**架构级根治三项重度使用缺陷**：后台传输引擎、视口虚拟滚动、回收站兜底。零原生 C++ 编译依赖、旧数据与功能完全兼容。

### 修复 Fixed

- **BUG-030 跨盘复制/移动不再“未响应”**：删除主进程所有 `*Sync` 拷贝/移动路径，新增 `worker_threads` 后台传输引擎（4MB 分块流式读写）。跨盘移动降级为「流式复制 → 源/目标 SHA-256 校验 → 删源」。共享内存取消标志可在任意分块边界安全中止，并自动清理残缺目标文件。
- **BUG-031 大目录卡顿**：详细信息列表与 32~256px 连续尺寸网格统一实现视口虚拟滚动（可见区 + 上下 2 行缓冲），1200 条目目录 DOM 节点保持 20~40 个。`readDir` 改为每批 64 个 `stat` + `setImmediate` 让出，带请求版本号作废机制；切换目录立即清空缩略图排队任务，单图 1500ms 超时/64MB 以上跳过，并发上限从 4 降到 3。
- **BUG-032 删除英文裸报错**：`shell.trashItem` 前统一 `path.win32.resolve(path.win32.normalize(p))` 并清理缩略图缓存；按占用/权限/不存在/不支持回收站分类翻译中文提示。分区不支持回收站时弹中文二次确认，仅用户点击「永久删除」后通过独立 IPC `fs:deletePermanently` 执行；多选逐项处理并汇总。

### 新增 Added

| 能力 | 说明 |
| --- | --- |
| 实时传输进度浮窗 | 主进程 150ms 节流推送任务类型/文件名/文件数/字节数/百分比/MB/s；耗时 >300ms 或总量 >5MB 才在右下角弹出，带「取消」按钮 |
| IPC 通道 | `fs:cancelTransfer` / `fs:transferProgress` / `fs:transferDone` / `fs:deletePermanently` / `fs:cancelReadDir` / `fs:clearThumbnailQueue` |
| 后台工作线程产物 | `dist-electron/transfer-worker.js`，随 electron-builder 一起打包 |
| 验证钩子 | `AURA_TEST_TRASH_UNSUPPORTED=1` 模拟回收站不可用（默认关闭） |

### 验证 Verified

| 场景 | 结果 |
| --- | --- |
| 230MB 同盘复制 | ✅ 502ms，主进程 IPC P50 4ms / 最大 5ms，SHA-256 一致 |
| 跨盘 D:→H: 复制 / H:→D: 移动 | ✅ 2115ms / 723ms，哈希一致，移动源已删除 |
| 取消传输 | ✅ `cancelled=true`，目标目录无残缺文件 |
| 进度浮窗 | ✅ 可见、含速率/百分比/取消按钮 |
| 1200 文件目录 | ✅ DOM 20~40 项，切目录最终列表正确 |
| 删除兜底 | ✅ 尾部反斜杠路径进回收站成功；中文二次确认 + 受控永久删除；零英文裸报错 |
| 类型检查 / 构建 / 打包 | ✅ `npm run typecheck`、`npm run build`、`npm run dist` 全通过 |

---

## [1.3.2] - 2026-12-11

**右键菜单全面对齐 Win11**：顶部横向快捷图标栏 + 三套智能菜单 + 7 项高频能力。

### 新增 Added

#### 1. Win11 风格菜单布局
- 菜单最顶部新增**横向快捷图标栏**：剪切 / 复制 / 粘贴 / 重命名 / 删除（移入回收站），
  图标 + 悬停 `title` 提示，大幅压缩纵向高度。
- **智能区分对象**：右键文件隐藏「钉为常驻标签」「在新标签页中打开」，
  右键文件夹隐藏「打开方式…」，不再堆砌灰按钮。
- 支持一级子菜单（查看 ▸ / 排序方式 ▸ / 新建 ▸），点击展开不关闭主菜单。
- **边缘防溢出**：靠右/靠下弹出时整体翻向内测（含 8px 安全边距）。

#### 2. 文件 / 文件夹高频能力
| 功能 | 说明 |
| --- | --- |
| 打开 | `Enter`，原有能力 |
| 在新标签页中打开 | 仅文件夹 |
| 打开方式… | 仅文件，主进程 `rundll32.exe shell32.dll,OpenAs_RunDLL "<path>"` 呼出系统原生选择应用弹窗 |
| 复制文件地址 | `Ctrl+Shift+C`，走主进程剪贴板（渲染进程失焦会抛错），Toast「已复制路径」 |
| 压缩为 ZIP 文件 | 零依赖纯 JS ZIP 写入（Node 内置 `zlib.deflateRawSync`），自动避开重名 |
| 解压到当前文件夹 | 仅 `.zip`，解压到同名子文件夹，含 Zip-Slip 防护 |
| 钉为常驻标签 | 仅文件夹 |
| 在系统资源管理器中显示 | 第三方 Shell 扩展（如 7-Zip）兜底 |
| 属性 | `Alt+Enter`，Win11 风格弹窗：文件名/类型/位置/大小/含项目数/创建时间/修改时间/只读·隐藏 |

#### 3. 空白处右键菜单
查看 ▸（5 种视图，带勾选）· 排序方式 ▸（名称/修改日期/类型/大小 + 升序/降序）·
粘贴（剪贴板为空时置灰）· 新建 ▸（文件夹 / 文本文档）· 刷新 `F5` ·
把当前文件夹固定到快捷标签栏 · 一键图片拼图 · 在此处打开净图替换 · 在系统资源管理器中打开。

### 新增模块
- `electron/services/archive-service.ts`：纯 JS ZIP 读写（CRC32 + DEFLATE + 中央目录解析）。
- `electron/services/shell-actions.ts`：`openWith` 调用系统弹窗。
- `src/components/PropertiesDialog.tsx`：属性弹窗。
- IPC 新增 `fs:zip` / `fs:unzip` / `fs:stat` / `fs:openWith` / `app:writeClipboard`。

### 修复 Fixed
- **菜单边缘溢出**：`getBoundingClientRect()` 会被 `animate-menu-in` 的 scale 动画影响，
  首次只有 0.96 倍宽，clamp 完动画结束又涨回去（实测 1181 > 1180）。
  改用 `offsetWidth/offsetHeight`（布局盒，不受 transform 影响）+ `animationend` 复测。
- **复制路径在无焦点时失败**：`navigator.clipboard` 抛
  `Document is not focused`，统一走主进程 `clipboard.writeText`。
- ZIP 命名带原扩展名（`sample.pdf.zip`）→ 改为去扩展名（`sample.zip`）。

### 验证 Verified

| 场景 | 结果 |
| --- | --- |
| 右键文件 | ✅ 快捷栏 5 键；菜单 6 项，含「打开方式…」，无「钉为常驻标签」 |
| 右键文件夹 | ✅ 含「在新标签页中打开」「钉为常驻标签」，无「打开方式…」 |
| 复制文件地址 | ✅ Toast「已复制路径」 |
| 压缩为 ZIP | ✅ 生成 `sample.zip`，Toast「已压缩为 sample.zip」 |
| 解压 ZIP | ✅ 菜单出现「解压到当前文件夹」，Toast「已解压 1 个文件到「sample」」 |
| 打开方式… | ✅ 系统弹窗进程 `rundll32` 实际创建（外部取证 count=1） |
| 属性弹窗 | ✅ 文件名/类型/位置/大小/时间全部正确 |
| 空白处 新建文件夹 | ✅ 目录创建成功 |
| 空白处 新建文本文档 | ✅ `.txt` 创建成功 |
| 排序方式 ▸ | ✅ 子菜单 名称/修改日期/类型/大小/升序/降序，切换后顺序变化 |
| 查看 ▸ | ✅ 5 档全部列出 |
| 边缘防溢出 | ✅ 右下角弹出 `inside: true`（right 1172 ≤ 1172，bottom 752 ≤ 752） |
| 打包版启动 | ✅ `version=1.3.2`，5 个新桥接齐全 |

---

## [1.3.1] - 2026-12-11

修复 v1.3.0 拖拽固定标签失效与两类图标异常。

### 修复 Fixed

#### 1. 拖文件夹到快捷标签栏后不生成标签（BUG-028）
- **根因**：`dragstart` 里 `effectAllowed = 'copyMove'`，而 `dragover` 里为「固定标签」设了
  `dropEffect = 'link'`。按 HTML5 DnD 规范 dropEffect 必须是 effectAllowed 的子集，
  `link ∉ copyMove` → 浏览器判定投放非法，**根本不派发 drop 事件**。
  规则没错、气泡也出现了，只是松手后什么都收不到。
- 固定标签改用 `dropEffect = 'copy'`，`effectAllowed = 'all'`（覆盖 move/copy/link）。
- `dragstart` 同时写入 `application/x-aura-paths` 与 `application/x-aura-drag`
  以及模块级 `dragSession`；`drop` 阶段若会话被清空，用 `dataTransfer.getData` 兜底恢复。
- `onBarDrop` 强制 `preventDefault() + stopPropagation()`，并按结果给出明确反馈：
  单个成功 → **「已固定快捷标签：XXX」**，重复 → 「该文件夹已经是快捷标签了」，
  失败 → 「固定失败：<原因>」，不再静默吞错。
- 气泡保持 `pointer-events-none`（已确认 `getComputedStyle().pointerEvents === 'none'`），不拦截 drop。

#### 2. 小图标被拉成马赛克 + `.lnk` 显示空白纸张（BUG-029）
- **不再把 32px 位图当缩略图**：`aura-file://thumb/` 新增 `f=0` 参数，可关闭「协议级图标回退」，
  避免前端把 32px 图标误判成真缩略图后铺满容器。
- **按真实分辨率分流**：`<img>` 加载后读 `naturalWidth`，
  ≥128 → 真缩略图铺满；≤64 → 位图图标按「原尺寸 ×1.5 且 ≤72px」居中，绝不放大。
- **常见格式改用高清矢量**：`.doc/.docx/.xls/.xlsx/.ppt/.pptx/.txt/.md/.ini/.zip/.rar/.7z/.tar/.eps`
  无真缩略图时直接渲染内置 SVG（不发请求、任意尺寸锐利）。
- **`.lnk` 解析**：主进程用 `shell.readShortcutLink()` 取 `target` / `icon`，
  再 `createThumbnailFromPath(256)` → 失败回退 `getFileIcon(target, 'large')`；
  快捷方式图标按「具体路径」缓存（不能按扩展名，否则所有 .lnk 会共用一张图）。
- 快捷方式左下角叠加 **Win11 蓝色箭头角标**（白底小圆），保留辨识度。
- 顺手补了 `.eps`（EPS 标签）与 `.indd/.idml`（ID 标签）矢量图标，不再像空白纸。

### 变更 Changed
- `Thumbnail` 新增 `ext` 属性；新增 `src/lib/crisp-icons.ts`（矢量优先集合与位图上限）。
- `fs:thumbUrl` 支持第三个参数 `iconFallback`（默认 true）。
- 版本号 `1.3.0` → **`1.3.1`**。

### 验证 Verified

| 验收项 | 实测 |
| --- | --- |
| 拖文件夹到标签栏松手 | ✅ 标签立即出现（0→1），Toast「已固定快捷标签：设计资源」 |
| 写入 `pinned-tabs.json` | ✅ 文件内出现该标签 |
| 重启后保留 | ✅ 重启后 `pinned` 列表与标签栏均显示「设计资源」 |
| 气泡不拦截 drop | ✅ `pointer-events: none` |
| 拖拽双 MIME | ✅ `x-aura-paths` + `x-aura-drag` + `text/plain` |
| `.xlsx/.xls/.docx/.txt/.ini/.7z/.rar/.eps` | ✅ 全部走 SVG（DOM 中 `img=0, svg=1`），200px 下锐利无马赛克 |
| `.lnk`（记事本 / AuraExplorer） | ✅ 解析出真实程序图标（48px），渲染限幅 **72px** + 箭头角标 |
| PSD/PDF/AI/CDR 真实缩略图 | ✅ 逻辑未触碰（不在矢量集合内，仍优先取真缩略图） |
| 打包版启动 | ✅ `version=1.3.1`，四个桥接齐全，32 个投放锚点 |

---

## [1.3.0] - 2026-12-11

**完整拖拽体系 + 拖拽固定标签 + Windows 原生全格式缩略图与真实图标**。

### 新增 Added

#### 1. 完整文件拖拽体系（BUG-025）
- **软件内移动 / 复制**：视图项可拖（已选中则整批拖动），投放目标覆盖
  ①当前视图的子文件夹卡片/行 ②左侧导航栏的常用位置与盘符 ③顶部面包屑任意上级 ④快捷标签栏的标签；
  `Ctrl` 拖动 = 复制，悬停目标高亮蓝框 + 气泡提示「移入 XXX」。
- **安全拦截**：源与目标相同、父文件夹拖进自己的子文件夹 → 静默拦截 + 友好提示，
  主进程 `transfer()` 也会二次校验并回传 `failed[]`。
- **跨盘移动**：`renameSync` 抛 `EXDEV` 时自动降级为「复制 + 删源」（D: → H: 实测通过）。
- **外部拖入**：`webUtils.getPathForFile(file)`（Electron 32+ 必须）取真实路径 → `fs:copy` 到当前目录并刷新。
- **拖出到外部**：`webContents.startDrag({ file, files, icon })`，
  以「指针越出窗口边界」为触发点，与内部 HTML5 DnD 互斥不打架；
  预览图按「缩略图 → 系统图标 → 1×1 透明占位」三级兜底（`Item.icon` 为必填）。

#### 2. 拖到快捷标签栏直接固定（BUG-026）
- 拖文件夹经过标签栏：整条显示虚线蓝框 + 气泡「松手固定为快捷标签」；
- 松手即 `pinned.add` 并写 `pinned-tabs.json`，重名提示并高亮原标签；
- 拖**文件**（非文件夹）到标签栏：红色禁止框 + 气泡「只有文件夹才能固定为快捷标签」，不创建标签；
- 拖到**已有标签**上 = 移入该文件夹（与拖到空白处固定明确区分）。
- 空态标签栏同样可接收拖拽（此前空态是独立 DOM 分支，导致首次使用无法拖入固定）。

#### 3. Windows 原生全格式缩略图 + 真实系统图标（BUG-027）
- **取消 9 种图片扩展名白名单**：`aura-file://thumb/` 改为「已存在普通文件 + 体积上限」校验，
  PSD / PSB / AI / PDF / INDD / CDR / EPS / 视频等只要 Windows 能出图就能预览。
- **新增 `aura-file://icon/?p=`**：`app.getFileIcon(path, { size: 'large' })` 取 Windows 真实关联图标，
  按扩展名 + 按路径双层缓存，失败也缓存 null（避免反复打系统 API）。
- 缩略图无结果时协议层**自动回退关联图标**，彻底消除灰白方块与错图标。
- **并发限流 4**（队列）+ **LRU 300**（原 200）+ 同 key 请求合并 + 2.5s 超时兜底。
- 详细信息 / 小图标模式改为 `FileTypeIcon`（真实关联图标），文件夹保留 Win11 明黄渐变立体图标。
- 大图标视图里系统图标只有 32px，渲染时限制为 ≤64px 居中，不再被拉伸糊掉。

### 变更 Changed
- 新增 `src/lib/drag-session.ts`（拖拽载荷 + 目录归一化 `normalizeDir`）。
- 新增 `src/hooks/useDirDropZone.ts`（事件委托式投放区）、`src/hooks/useDragOut.ts`（拖出边界判定）。
- 新增 `src/components/FileTypeIcon.tsx`。
- `Thumbnail` 新增 `isDirectory` / `allowThumb`，并记录来源以区分缩略图与 32px 系统图标。
- `FileList` / `Sidebar` / `NavigationBar` / `QuickTagsBar` 全部接入 `data-drop-dir` 投放锚点。
- 版本号 `1.2.1` → **`1.3.0`**。

### 修复 Fixed
- 拖到盘符根 `D:\` 时文件被移进进程工作目录：`'D:\'.replace(/[\\/]+$/,'')` 会退化成 `'D:'`，
  Node 把 `D:` 解析为「该盘当前目录」。改用 `normalizeDir()` 保留盘符根。
- `moveOrCopy` 只看 IPC 信封 `ok`，忽略了 `transfer()` 内部 `failed[]`，导致拦截失败仍提示成功。
- 快捷标签栏空态与有标签状态是两套 DOM，空态缺拖拽 handler（已合并为统一容器）。

### 验证 Verified

双份 `tsc --noEmit` 通过；生产构建通过（JS 275.8 KB / CSS 26.0 KB）。

| 验收项 | 实测 |
| --- | --- |
| 拖文件到子文件夹（移动） | ✅ 高亮 + Toast，源消失、目标存在 |
| Ctrl + 拖（复制） | ✅ 源与目标同时存在 |
| 拖到左侧栏「桌面」（跨盘） | ✅ EXDEV 降级成功 |
| 拖到面包屑 `D:\` | ✅ 落到 `D:\photo_7.png` |
| 拖到当前目录空白 | ✅ 「已经在当前文件夹里了」 |
| 父文件夹拖进子目录 | ✅ `blocked: 不能把文件夹移动到它自己的子文件夹里` |
| 拖文件夹到标签栏 | ✅ 「松手固定为快捷标签」，标签 0→1 且落盘 |
| 拖文件到标签栏 | ✅ 「只有文件夹才能固定为快捷标签」，不新增 |
| 拖文件到已有标签 | ✅ 「移入「子文件夹」」，文件进入该目录 |
| PSD/PDF/AI/CDR/XLSX 缩略图接口 | ✅ 不再 403，返回真实图标 |
| PNG 缩略图 | ✅ 256×192 |
| 16 项并发 | ✅ 全部成功，总耗时 **256ms** |
| 控制台 | ✅ 零报错 |

---

## [1.2.1] - 2026-12-11

**Ctrl + 滚轮无级缩放 + 超长文件名完整显示**，纯体验向修复，功能与数据全兼容。

### 新增 Added

#### 1. Ctrl + 鼠标滚轮丝滑连续缩放（BUG-023）
- 新增连续状态 `iconSize`（**32 ~ 256px**，持久化到 `settings.json`）：
  | 档位 | 预设尺寸 |
  | --- | --- |
  | 小图标 | 40px |
  | 中图标 | 68px |
  | 大图标 | 116px |
  | 超大图标 | 200px |
- 「查看 ▾」菜单按 `iconSize` **区间高亮**（<55 小 / 55~94 中 / 95~159 大 / ≥160 超大），
  菜单项右侧标注预设像素；点菜单档位同步更新 `iconSize`。
- **无级缩放**：文件区 `wheel` 监听（`{ passive: false }`），`ctrlKey` 时 `preventDefault()`；
  每次 **±14px**，32↔256 连续过渡。
- **无缝跨视图**：`details` 态向上滚 → 切入小图标；图标态缩到下限继续向下滚 → 切回详细信息。
- **禁止整页缩放**：主进程 `webContents.setVisualZoomLevelLimits(1, 1)`，
  工具栏/文字不再被一起放大（实测标题栏恒为 1180×40，`devicePixelRatio` 恒为 1）。
- **60fps 保障**：缩放过程只改 CSS 尺寸，`Thumbnail` 新增 `bucket` 固定档位，
  卡片统一复用 **256px** 缩略图缓存，**滚轮过程中零主进程请求**。
- **落盘 300ms 防抖**：`useSettings.patch(delta, delay)` 支持自定义防抖，`setIconSize` 用 300ms。

#### 2. 超长文件名完整显示（BUG-024）
- **卡片宽度随 `iconSize` 联动**：网格最小列宽 = `iconSize + 32px`（32px → 72px，256px → 288px）。
- **动态折行**：未选中时 小/中 2 行、大 3 行、**超大（≥160px）5 行**；`break-words` 保证中英文混排不撑破布局。
- **选中态全展开**：任一图标档位下，选中项的 `-webkit-line-clamp` 设为 `none` / `overflow: visible`，
  完整显示 100% 文件名，自然向下伸展。
- 悬停 `title` 仍保留完整名称提示。

### 变更 Changed
- `FileList` 新增 `iconSize` 属性；`FileCard` 内部按 `iconSize` 计算行数与卡片宽度。
- `Thumbnail` 新增 `bucket` 属性（固定请求档位，缩放时不再改变请求）。
- `StatusBar` 视图文案改为 `大图标 116px` 形式。
- `ViewMode` 语义调整：仅表示档位区间，实际尺寸由 `iconSize` 决定。
- 版本号 `1.2.0` → **`1.2.1`**。

### 修复 Fixed
- 滚轮监听最初挂在 `FileList` 的滚动容器上，加载态/空态会替换根节点导致监听失效；
  改为在 `<main>` 上用**回调 ref** 绑定，任何状态都能生效。
- 同一帧内连续多个 `wheel` 事件会读到过期闭包值（等于只缩放一次）；
  改为 `zoomRef` 立即写回，连续滚动真正累积。

### 验证 Verified

双份 `tsc --noEmit` 通过；生产构建通过（JS 266.0 KB / CSS 25.6 KB）。

| 验收项 | 实测 |
| --- | --- |
| Ctrl+滚轮被拦截 | ✅ `defaultPrevented = true` |
| 单步增量 | ✅ 102 → 116（+14） |
| 连续放大序列 | ✅ 130 → 144 → 158 → … → 242 → **256（封顶）** |
| 达上限时卡片 | ✅ 网格 `minmax(288px)` = 256+32，图标盒 256px |
| 缩小到下限 | ✅ 自动切「详细信息」，列表渲染正常 |
| 从详细信息向上滚 | ✅ 无缝切「小图标 40px」，`minmax(72px)` |
| 界面是否被缩放 | ✅ 标题栏 1180×40、`devicePixelRatio = 1`，工具栏未变形 |
| 重启记忆 | ✅ `settings.json` → `iconSize: 200`，重启后「超大图标 200px」 |
| 超大图标行数 | ✅ `line-clamp: 5`，4 个长文件名 `scrollHeight === height`（完整可见） |
| 大图标行数 | ✅ `line-clamp: 3`（未选中按设计截断） |
| 选中态展开 | ✅ `line-clamp: none` / `overflow: visible`，100% 完整显示 |

---

## [1.2.0] - 2026-12-11

**内置原生工具「净图替换」（ImageReplace 0.2.17）**，效率工具箱第 4 个工具。

### 新增 Added

#### 架构决策：原生内嵌联动，严禁 JS 重写
ImageReplace 依赖 Windows GDI+ 与**精确 DPI / 厘米换算**，任何 JS/Canvas 重写都会引入尺寸误差。
因此采用「源码入库 → 独立编译 → electron-builder 内嵌 → 主进程拉起」方案，
业务逻辑 100% 留在原生进程内。

#### 1. 源码接入与最小化微调
- 源码解压至 `tools/image-replace/`（保留上游全部文档与 `build.ps1`，便于独立维护）。
- 仅改动 `Program.cs` 两处：
  - `Main(string[] args)`：新增 `StartupFolder(args)` 解析 `args[0]`，仅当是**已存在的目录**时才采用；
  - `MainWindow` 增加 `MainWindow(string startupFolder)` 重载（原无参构造改为委托调用），
    在构造函数末尾 `Shown += async (…) => await ScanFolder(folder)` —— 窗口出现后再扫描，
    不阻塞构造；**不传参数时行为与原版完全一致**。
- `build.ps1 -Verify` 编译通过，`Verify.exe` 回归 **100% 通过**：
  `Passed: scan, search and ratio handling, in-place writes, read-only and overflow isolation,
  backup and undo, cancellation, WinForms state, thumbnails, and result preview.`

#### 2. 主进程安全启动与打包集成
- 新增 `electron/services/image-replace-service.ts`：
  - 路径解析：开发 → `<项目根>/tools/image-replace/dist/ImageReplace.exe`；
    生产 → `<process.resourcesPath>/tools/ImageReplace.exe`；
  - 校验存在性、是否文件、大小非 0；
  - **仅当路径真实存在且是目录**时才作为参数传入，否则不带参数（「此电脑」场景）；
  - `spawn(exe, args, { detached: true, stdio: 'ignore' })` + `unref()`，AuraExplorer 关闭后工具独立存活。
- 新增 IPC `toolbox:launchImageReplace(folderPath)` → `{ exePath, withFolder, pid }`（便于排查打包路径）。
- `package.json` 新增 `build.extraResources`：
  `{ from: "tools/image-replace/dist/ImageReplace.exe", to: "tools/ImageReplace.exe" }`
  → 打包后位于 `resources/tools/ImageReplace.exe`。

#### 3. 效率工具箱第 4 个工具
- `tool-registry.ts` 注册 `imageReplace`：名称「净图替换」，分类「原生」，
  说明「自动定位当前文件夹，批量查找白底图并按比例/厘米尺寸精准替换」，
  `hasToolbarEntry: true`（开关可控制主工具栏快捷入口）。
- 工具栏新增「净图替换」轻量按钮（与拼图/重命名同一视觉语言）。
- **界面精修**：删除抽屉底部带 `tool-registry.ts` 程序员文案的「更多工具开发中」虚线占位框。
- 抽屉分组顺序：媒体 → 文件 → 原生 → 视图。

### 变更 Changed
- `ToolDef.tag` 新增 `'原生'` 分类。
- `ToolRunContext` 新增 `launchImageReplace(folderPath)` 能力。
- 版本号 `1.1.0` → **`1.2.0`**。

### 验证 Verified

| 场景 | 验收项 | 结果 |
| --- | --- | --- |
| 编译 | `build.ps1 -Verify` | ✅ ImageReplace.exe 98KB / Verify.exe 148KB |
| 回归 | `Verify.exe` 全量 | ✅ **100% 通过**（10 组用例） |
| 开发模式 | 拉起路径 | ✅ `tools\image-replace\dist\ImageReplace.exe` |
| 开发模式 | 目录传参 | ✅ `withFolder=true`，70.4ms 拉起，pid 有效 |
| 开发模式 | 无目录 | ✅ 「此电脑」→ `withFolder=false`，不传路径 |
| 开发模式 | 自动扫描 | ✅ 原生窗口标题「净图替换」，路径显示 `…\.tmp-many`，**结果 200 张** |
| 生产模式 | 内嵌路径 | ✅ `release\win-unpacked\resources\tools\ImageReplace.exe` |
| 生产模式 | 进程命令行 | ✅ `…\resources\tools\ImageReplace.exe "…\.tmp-shotdir"` |
| 生产模式 | 无路径报错 | ✅ 无（`extraResources` 生效） |
| 工具箱 | 工具列表 | ✅ 4 个：拼图 / 批量重命名 / **净图替换** / 显示隐藏文件 |
| 工具箱 | 占位框 | ✅ 已删除（`更多工具开发中`、`tool-registry.ts` 文案均消失） |
| 成品 | 双击启动 | ✅ trace `version=1.2.0` → `window created` |

> 说明：读取 WinForms 控件文本所需的 `Add-Type` / `Reflection.Assembly` 在本机被安全策略拦截，
> 因此「已自动加载扫描」是通过 **Electron `desktopCapturer` 全屏截图**直接确认的：
> 窗口显示目标路径且「结果 200 张」，缩略图列表已填充。

### 踩坑
- NSIS 打包偶发 `7za.exe exit code 8`：新生成的 exe 被系统扫描短暂占用，等待后重试即恢复。

---

## [1.1.0] - 2026-12-11

**核心体验、性能与 Win11 视觉全面升级**。5 大模块落地，M2~M5 功能与既有数据 100% 兼容。

### 新增 Added

#### 1. 原生缩略图加速（BUG-016）
- 新增 `electron/services/thumb-service.ts`：
  - 优先 `nativeImage.createThumbnailFromPath(p, { width: 256, height: 256 })`（Windows 走系统缩略图缓存）；
  - 失败回退 `createFromPath().resize()`；再失败回退原文件流；
  - **LRU 内存缓存 200 张**（按「路径@尺寸」为键，命中挪队尾，超量淘汰最旧）；
  - 同 key 并发请求合并，避免同一张图重复解码；
  - 2500ms 超时兜底，防止系统缩略图提供程序卡死。
- `aura-file://` 协议改为返回缩略图 PNG（`Cache-Control: private, max-age=300`），不再把几 MB 原图丢给渲染进程。
- 渲染进程按显示尺寸向上取档（128 / 256 / 384），避免为 96px 显示解码 512px。

**实测**：3000×2000 原图 → **256×171 缩略图，首解 8.6ms，二次 0.1ms**。

#### 2. 渲染性能隔离（BUG-017）
- `<img>` 统一 `loading="lazy"` + `decoding="async"`。
- `FileList` 拆出 `FileRow` / `FileCard` 两个 `React.memo` 组件，
  props 只传 `entry / isSelected / isRenaming` 与稳定回调，选中单个文件只重绘该项。
- `describeType` / `formatDate` / `formatSize` 用 `useMemo` 按 entry 缓存。
- 盘符容量扫描仍只在初始化时执行一次（`Promise.all`），不参与文件夹切换与点击路径；
  `readDir` 的隐藏属性检测沿用 v1.0.1 的「每目录单次 + 缓存」方案，非阻塞。

#### 3. Win11 五种视图（BUG-018）
- `ViewMode` 扩展为 `extraLarge / large / medium / small / details`。
- 工具栏右侧改为 **「查看 ▾」下拉菜单**，每项带排布预览图形。
- 视图选择写入 `data/settings.json`，重启恢复。

| 视图 | 图标尺寸 | 网格最小列宽 |
| --- | --- | --- |
| 超大图标 | 168px | 208px |
| 大图标 | 96px | 136px |
| 中图标 | 56px | 108px |
| 小图标 | 32px | 178px（横向紧凑） |
| 详细信息 | 16px | 列表 |

#### 4. Fluent 视觉精修（BUG-021）
- 新增 `src/components/FluentIcons.tsx`：**纯 SVG 彩色图标体系**
  - 文件夹：明黄双层立体（`#F8D775` / `#E8B130`），另含打开态；
  - 侧栏：桌面 / 下载 / 文档 / 图片 / 硬盘 / 此电脑 各自专色；
  - 文件：按类型区分 图片 / Word / Excel / PPT / PDF / 压缩包 / PSD·AI / 文本 / 代码 / 视频 / 音频 / 可执行；
  - 应用标记 `AppMark`（极光蓝渐变）。
- **Win11 选中态**：`#CCE8FF` 底 + `#99D1FF` 1px 内描边；悬浮 `#F2F8FF`，去掉厚重外框。
- 左侧栏「此电脑」盘符改**单行紧凑**（彩色盘符图标 + `本地磁盘 (C:)`），
  移除双行容量文字与进度条；容量条只在右侧「此电脑」主视图保留。
- 顶部命令栏**轻量化**：去掉外框胶囊，图标+文字，仅 hover 浮现浅灰圆角底。

#### 5. 独立「快捷标签栏」（BUG-019）
- 常驻标签**移出窗口标题栏**：标题栏只留应用图标、临时标签页、`+`、充足拖拽空白、窗口控制按钮。
- 新增 `src/components/QuickTagsBar.tsx`，置于地址栏下方（浏览器书签栏位置）：
  - 读取既有 `pinned-tabs.json`，**旧标签零丢失**；
  - 保留右键菜单（打开/新标签页/重命名换色/左移右移/移除）与拖拽排序、色点标识；
  - 宽度测量（`ResizeObserver` + 逐项 `offsetWidth`）自动决定可见数量；
  - 超出部分收进最右侧 **`» N`** 溢出面板；
  - 面板顶部**实时搜索框**，覆盖**全部标签**（不只是溢出的），输入即筛、点击即定位。
- 工具栏新增「快捷标签栏」显隐按钮。

#### 6. 侧栏可拖拽调宽 + 可隐藏（BUG-020）
- 新增 `src/components/SidebarResizer.tsx`：4px 热区，`col-resize` 光标，悬浮/拖拽显示淡蓝细线；
  拖拽范围 **150~420px**，松手落盘；**双击恢复默认 216px**。
- 工具栏「显示/隐藏导航窗格」按钮 + 快捷键 **`Ctrl+B`**，状态持久化。

#### 7. 设置持久化基础设施
- 新增 `src/hooks/useSettings.ts`：`data/settings.json`，
  含 `viewMode / sidebarWidth / sidebarVisible / tagsBarVisible`；
  读取时与默认值合并（旧配置平滑升级），写盘节流 200ms（拖拽调宽不会每像素一次 IPC）。

### 变更 Changed
- `ViewMode` 从 `'list' | 'grid'` 改为五档；视图状态从 per-tab 内存迁移到全局设置。
- `StatusBar` 视图标签改为读取 `viewMeta(viewMode).label`。
- `TitleBar` 移除常驻标签区与相关 props，改用彩色 `AppMark` / `FluentFolder`。
- `Sidebar` 接收外部 `width`，盘符改单行；导出 `normEq` 供复用。
- `Thumbnail` 新增 `rounded` 属性与尺寸分档；`object-cover` → `object-contain`（Win11 缩略图不裁切）。
- 删除不再引用的 `FileGlyph.tsx` / `PinnedTabBar.tsx`。
- `fs:thumbUrl` 支持 `size` 参数（默认 256）。
- Tailwind 新增语义色 `aura-divider / hover-soft / select / select-alt / select-border`。
- 版本号 `1.0.1` → **`1.1.0`**。

### 修复 Fixed
- BUG-022（开发期发现）：`useSettings` 在 React StrictMode 的「挂载→卸载→再挂载」中，
  卸载清理用**默认值**回写，导致用户设置被清空。修复：增加 `loadedRef`，加载完成前绝不回写。

### 安全 Security
- 仍然**零原生编译依赖**：缩略图只用 Electron 内置 `nativeImage`，未引入 sharp / canvas / jimp。
- `aura-file://` 继续只服务图片扩展名白名单，非图片 403。
- 缩略图 LRU 有上限（200），不会因大目录无限增长内存。

### 验证 Verified

双份 `tsc --noEmit` 通过；生产构建通过（JS 263.3 KB / CSS 25.6 KB）。

| 模块 | 验收项 | 结果 |
| --- | --- | --- |
| 1 | 缩略图尺寸 | ✅ 3000×2000 → **256×171** |
| 1 | 缩略图耗时 | ✅ 首解 8.6ms / LRU 命中 **0.1ms** |
| 2 | 5 视图切换 | ✅ minmax 208 / 136 / 108 / 178px + 列表 |
| 2 | 视图重启记忆 | ✅ 恢复 `extraLarge` / `medium` |
| 4 | 32 标签溢出 | ✅ 可见 11 + `» 21`，面板 21 条 |
| 4 | 溢出面板搜索 | ✅ 输入「项目目录3」实时过滤，点击定位成功 |
| 5 | 拖拽调宽 | ✅ 216 → 382px，重启恢复 340px |
| 5 | `Ctrl+B` | ✅ 隐藏 / 展开，重启恢复 |
| 回归 | M2 回收站删除 | ✅ 6 → 4 条，磁盘同步，Toast 正确 |
| 回归 | M4 拼图 | ✅ 888×494，`toDataURL` 可导出 |
| 回归 | M5 批量重命名 | ✅ 预览 `草稿A.docx → v110_草稿A.docx` |
| 回归 | M5 隐藏文件 | ✅ 64 → 110 → 64 |
| 全局 | 控制台 | ✅ 零报错 |

---

## [1.0.1] - 2026-12-11

**真实安装后反馈的 2 个体验缺陷修复版**，重点解决「点标签卡 2 秒」与「窗口拖不动」。

### 修复 Fixed

#### BUG-014（S1）常驻标签点击后长时间卡在「正在读取…」

**根因**
`fs-service.isWindowsHidden()` 对**每个目录条目**同步调用一次 `execFileSync('attrib', ...)`，
每读一个目录就串行拉起 N 个 `attrib.exe` 子进程。实测 61 条目 = **2080 ms**。
叠加点击常驻标签时先 `pinned:validate`（一次 stat IPC）再 `fs:readDir`（第二次 IPC），
串行往返进一步放大延迟。

**修复（四处协同）**

1. **消除逐条子进程**：改为每个目录**只调用一次** `attrib "<dir>\*" /d`（实测 45 ms，
   一次覆盖文件与目录），用 `TextDecoder('gbk')` 解码避免中文乱码，
   附 60s TTL 缓存 + 并发请求合并 + 300ms 超时兜底。
2. **`readDir` 全异步**：`fs.promises.readdir({ withFileTypes: true })` 省掉半数字节 stat，
   其余 `stat` 走 `Promise.all` 并发；隐藏属性扫描与目录列表**并行**，互不阻塞。
3. **合并 IPC 往返**：点击常驻标签不再先 `validate`，直接 `navigate` 读目录，
   读取失败（`ENOENT`）才判定失效并弹「移除该标签」提示，砍掉一半往返。
4. **渲染进程 SWR 缓存**：最近 15 个目录的条目常驻内存（LRU），
   切回曾打开过的文件夹**立即用缓存渲染，不出现「正在读取…」白屏**，
   同时后台静默刷新；命中缓存时不进入 loading 态。
   文件增删改后 `refresh()` 强制绕缓存，保证不显示旧数据。

**实测（打包版 exe 内）**

| 场景 | 修复前 | 修复后 |
| --- | --- | --- |
| 目录读取 · 冷（含隐藏属性） | ~2100 ms | **36.9 ~ 39.2 ms** |
| 目录读取 · 热 | ~2100 ms | **1.7 ~ 6.0 ms** |
| 点常驻标签 → 内容出现（SWR） | 1~2 s + loading 态 | **0.6 ~ 0.7 ms**，无 loading |
| 隐藏属性识别 | 46 项 | 46 项（未退化） |

#### BUG-015（S1）窗口固定在屏幕中央无法拖动

**根因**
`TitleBar` 的标签页容器同时写了 `flex-1` 与 `app-no-drag`。
该容器占满 `+` 号右侧全部剩余宽度，被标记为不可拖拽后，
把整片空白区从拖拽区域里"挖掉"，用户只能点最左侧一小段或干脆拖不动。

**修复**

1. 移除 `flex-1` 容器上的 `app-no-drag`，改由它显式 `app-drag`；
2. **只给具体可交互元素**加 `app-no-drag`：常驻标签项、临时标签项、`+`、三个窗口按钮；
3. 应用名区域也显式 `app-drag`，左上角可拖；
4. CSS 同时输出 `-webkit-app-region` 与 `app-region` 并加 `!important`，防止被工具类层叠覆盖；
5. 新增**标题栏空白处双击最大化/还原**（按钮/标签上双击已 `stopPropagation`）。

**实测（打包版 exe 计算样式）**

| 元素 | app-region |
| --- | --- |
| 标题栏 / 应用名 / 空白区（中部、右侧） | `drag` ✅ |
| 常驻标签 / 临时标签 / `+` / 窗口按钮 | `no-drag` ✅ |

### 变更 Changed
- `readDir` 由同步改为 `async`（`fs:readDir` handler 返回 Promise，`wrap` 已支持）。
- `navigate()` 返回值由 `void` 改为 `Promise<boolean>`，调用方可据此判断目录是否可读。
- `useBrowser` 新增目录 SWR 缓存（LRU 15）；`refresh()` 绕过缓存强制刷新。
- 写操作（新建/重命名/复制/移动/删除）后自动失效对应目录的隐藏属性缓存。
- 版本号 `1.0.0` → **`1.0.1`**。

### 验证 Verified
- 双份 `tsc --noEmit` 通过；生产构建通过。
- 打包产物 `AuraExplorer-1.0.1-portable.exe` / `-setup.exe` 生成成功。
- 打包版启动 trace：`version=1.0.1` → `window created`，界面渲染完整。
- 打包版内实测 `app.getVersion() = 1.0.1`。

---

## [1.0.0] - 2026-12-11 🎉

**首个正式版发布**。M1~M5 全部里程碑完成，产出可双击运行的 Windows 成品。

### 新增 Added

#### 核心亮点 3：内置「效率工具箱」模块化框架
- **注册表架构** `ToolDef` Registry：`src/features/toolbox/tool-registry.ts` 的 `TOOL_REGISTRY` 数组即全部工具清单。
  每个工具声明 `id / name / description / icon / tag / hasToolbarEntry / run(ctx)`。
  **新增工具只需新建一个模块 + 数组追加一项，工具箱主界面、App、Toolbar 全部零改动**（PRD D-1 / D-4 验收达成）。
- **工具箱抽屉**：工具栏右侧「工具箱」按钮 + 侧栏底部「效率工具箱」双入口，右侧滑出 Win11 风格抽屉。
  按「媒体 / 文件 / 视图」分组，每个工具一张卡片，含图标、名称、说明、「工具栏」角标、立即使用按钮与开关。
- **开关持久化**：`<userData>/toolbox-settings.json`，原子写入（`.tmp` → rename）+ 损坏降级（备份 `.bak`）。
  **只记录已关闭的 `disabled[]`**，新增工具默认开启，后续加工具无需迁移配置。
- **扩展占位卡片**：「更多工具开发中」，并在卡片内标注扩展方式（在 `tool-registry.ts` 追加一项）。
- **内置 3 个工具**：
  | id | 名称 | 能力 |
  | --- | --- | --- |
  | `collage` | 一键图片拼图 | 复用 M4 能力；开关关闭后主工具栏快捷入口同步隐藏 |
  | `batchRename` | 批量重命名 | 前缀后缀 / 查找替换 / 按序号命名，实时对比预览 |
  | `showHidden` | 显示隐藏文件 | 一键切换，状态持久化 |

#### 批量重命名（M5 核心工具）
- **三种模式**：添加前缀·后缀、查找并替换、按序号重命名（如 `照片_01.jpg`，可配基础名/起始序号/位数）。
- **实时新旧对比预览**：表格三列「原名称 → 新名称 → 状态」，逐条显示「待改名 / 不变 / 已避让 / 非法名」。
- **预览即结果**：预览用与主进程 `uniqueTarget` 完全一致的算法模拟最终文件名，
  **预览看到什么，执行后磁盘上就是什么**（含 `(1)(2)` 序号）。
- **扩展名永不修改**：只变换主文件名，`.docx` / `.txt` / `.png` 原样保留；`.env` 这类以点开头的视为无扩展名。
- **冲突绝不覆盖**：目标名被占用时自动追加 `(1)(2)…`；`uniqueTarget` 排除"自己原名"，避免未变的文件被误加序号。
- **全量预检**：存在性 / 是否目录 / Windows 非法字符 `< > : " / \ | ? *` / 系统保留名（CON/PRN/AUX…）/ 长度，
  任一条失败**整批拒绝执行**，不产生半成品。
- 未选中文件时只 Toast 提示「请先在文件列表中选择要重命名的文件（可按住 Ctrl 多选）」，不打开空弹窗。

#### 显示隐藏文件
- 主进程 `fs:readDir` 双重判定：`name.startsWith('.')`（Unix 习惯）**或** Windows 真实 `FILE_ATTRIBUTE_HIDDEN`
  （用 `attrib` 单次调用读取属性位，失败安全回退）。
- 工具栏「隐藏项 / 显示隐藏项」按钮一键切换，状态由工具箱开关持久化。
- `useBrowser(showHidden)` 在内存中过滤，不重新读盘。

#### 应用图标与打包发布
- **应用图标**：`build/icon.ico`（16/24/32/48/64/128/256 七尺寸）+ `build/icon.png`，
  极光蓝渐变圆角方块 + 白色文件夹标识，4× 超采样抗锯齿，Win11 视觉。
- **electron-builder 配置**（`package.json` `build` 字段）：
  | target | 产物 | 说明 |
  | --- | --- | --- |
  | `nsis` | `AuraExplorer-1.0.0-setup.exe` (81 MB) | 可选安装目录、建桌面/开始菜单图标、可卸载 |
  | `portable` | `AuraExplorer-1.0.0-portable.exe` (80 MB) | 免安装绿色版，双击即用 |
  | `--dir` | `release/win-unpacked/AuraExplorer.exe` | 解包目录，可直接运行 |
- 版本号提升至 `1.0.0`，`appId: com.auraexplorer.app`，`productName: AuraExplorer`。
- 打包过程使用 electron-builder 缓存镜像，Electron 二进制 115 MB 下载耗时 22 秒。

#### 启动诊断
- 主进程新增 `AURA_TRACE=<file>` 追踪：打包版是无控制台的 GUI 进程，启动异常时无任何输出。
  该开关把 `boot start / scheme registered / singleInstanceLock / app ready / handlers registered / window created`
  逐行写入文件，本次即靠它确认打包版真实启动成功。

### 变更 Changed
- `package.json`：`version` 0.4.0 → **1.0.0**；`author` 改为对象形式（NSIS 需要）；新增 `build` 完整配置。
- `dist` 脚本明确 `--win`；新增 `portable` target。
- `Sidebar` 底部占位「工具箱（M5）」改为真实「效率工具箱」入口（可点击打开抽屉）。
- `fs:readDir` 的 `isHidden` 由「仅点开头」升级为「点开头 + Windows 隐藏属性」。
- `useBrowser` 签名新增 `showHidden` 参数，`visibleEntries` 增加隐藏项过滤。

### 修复 Fixed
- BUG-011：批量重命名把未变更的文件误加 `(1)` 序号（`uniqueTarget` 把文件自己当成冲突）。
- BUG-012：批量重命名预览与实际执行结果不一致（预览只标「自动避让」而不显示最终名）。
- BUG-013：打包版 exe 启动即退出（环境残留 `ELECTRON_RUN_AS_NODE=1` 使其只当 Node 运行）。

### 安全 Security
- **零原生依赖**：全项目 15 个依赖全部纯 JS，无 `sharp` / `node-canvas` / `jimp` / `sqlite3` / `node-gyp` 系。
- 渲染进程仍 `contextIsolation: true` / `nodeIntegration: false`，所有能力经 preload 白名单。
- 批量重命名全部在主进程执行，渲染进程只传路径与配置；主进程做存在性、类型、非法字符、保留名全量预检。
- 重命名只 `fs.renameSync`（同一分区内的元数据操作），**不涉及任何删除**。
- 工具箱配置与常驻标签配置均为原子写入 + 损坏降级，坏文件不会导致应用无法启动。

### 验证 Verified

**双份 TypeScript 类型检查通过，生产构建通过（JS 251.9 KB / CSS 26.2 KB）。**

**v1.0.0 全量回归（M2~M5 一站式自动化实测）**

| 里程碑 | 验收项 | 结果 |
| --- | --- | --- |
| M2 | 面包屑导航 | ✅ `此电脑 / H: / 桌面` |
| M2 | 真实目录读取 | ✅ 61 个项目 / 1.2 GB |
| M2 | 排序菜单 | ✅ 四字段 + 升降序 |
| M2 | 列表 / 大图标切换 | ✅ 网格卡片正常渲染 |
| M2 | 隐藏文件过滤 | ✅ 61 项 → 108 项（+47 隐藏项） |
| M2 | **回收站删除** | ✅ 二次确认「确认删除」→「已移至回收站（2 项）」，目录清空 |
| M3 | 钉住当前目录 | ✅ 按钮「固定/pressed=false」→「已固定/pressed=true」 |
| M3 | 标签落盘 | ✅ `回归-桌面:purple` |
| M3 | 顶部标签渲染 | ✅ 标题栏显示「AuraExplorer 回归测试标签 桌面」 |
| M3 | **点击标签跳转** | ✅ 从 `Documents` 秒跳回 `H:\桌面` |
| M4 | 拼图入口 | ✅「一键拼图 4」徽标 |
| M4 | 拼图弹窗与画布 | ✅ 888×972，`toDataURL` 成功（无跨源污染） |
| M5 | 工具箱抽屉 | ✅ 3 个工具 + 占位卡片 |
| M5 | 开关持久化 | ✅ 关闭拼图 → 入口消失；重启后仍隐藏；重新启用恢复 |
| M5 | **批量重命名** | ✅ 前缀模式 `草稿A.docx → 终稿_草稿A.docx`，磁盘真实改名，扩展名保留 |
| M5 | 序号模式 | ✅ `报告初稿.docx → 照片_01.docx` 等三例，扩展名全部保留 |
| M5 | 冲突避让 | ✅ `b.txt → a (1).txt`，预览与执行完全一致 |
| 全局 | 控制台报错 | ✅ **零报错**（`AURA_DIAG=1` 抓取 console + 失败请求） |

**打包产物启动验证（真实 exe，非 dev 模式）**

```
[trace] boot start dev=false version=1.0.0 exe=...\release\win-unpacked\AuraExplorer.exe
[trace] scheme registered
[trace] singleInstanceLock=true
[trace] app ready
[trace] handlers registered
[trace] window created
[capture] 截图已保存 1180x760
```
截图确认：常驻标签区、导航栏、工具栏四入口（一键拼图 / 批量重命名 / 隐藏项 / 工具箱）、真实文件列表、盘符容量条、状态栏全部正常渲染。

---

## [0.4.0] - 2026-12-11

### 新增 Added

#### 核心亮点 2：一键文件夹图片拼图
- **工具栏入口**：快捷工具栏最左侧新增强调色「一键拼图」按钮（`Images` 图标 + 当前目录图片数量徽标），Win11 风格。
- **智能扫描**：自动扫描当前文件夹的 JPG / JPEG / PNG / WebP / BMP；无图片时仅弹 Toast「当前文件夹没有可拼接的图片」，**不打开空弹窗**。
- **拼图弹窗**：左侧控制区 + 右侧实时预览区，任意选项变更即刻重绘 Canvas。
- **图片选择**：列表带勾选框，支持全选 / 取消全选，实时显示「已选 N / M 张」。
- **每行列数**：2 / 3 / 4 / 5，根据图片数自动推荐默认值（≤4 张→2 列，≤9→3 列，≤16→4 列，更多→5 列）。
- **缩放方式**：`完整显示（不裁切）` / `整齐铺满（居中裁切）`，默认完整显示，避免照片边缘被切。
- **间距风格**：紧凑 8px / 适中 16px / 宽松 28px，默认适中，白底干净排版。
- **显示文件名**：开关，默认开启；文件名居中于每图下方，超长时**保留扩展名、中间插入省略号**（二分查找裁切点）。
- **导出格式**：PNG（无损）/ JPG（质量 0.92），默认 PNG。
- **导出方式（三种）**：
  | 方式 | 实现 |
  | --- | --- |
  | 一键保存到当前文件夹 | 自动命名 `Aura拼图_YYYYMMDD_HHmmss.png`，同名自动追加 `(1)(2)`，保存后关闭弹窗并刷新文件列表 |
  | 另存为… | `dialog.showSaveDialog` 系统原生对话框，可自选路径 |
  | 复制到剪贴板 | `nativeImage.createFromDataURL` + `clipboard.writeImage`，可直接粘贴到微信/文档 |

#### 防爆内存与稳定性
- **图片数上限 36**：超过时自动选中前 36 张，并显示琥珀色提示「共 N 张，已默认选中前 36 张。可手动勾选调整，最高支持 36 张」。
- **画布像素保护**：`computeLayout` 按「总像素 ≤ 40MP」与「单边 ≤ 8192px」双重约束反推单格尺寸，超限时按 0.9 逐级缩小（最多 40 次），确保不触发 Chromium 画布上限导致导出空白。
- **缩略图缓存**：`Map<path, HTMLImageElement>` 缓存已解码图片，切换列数/间距/文件名等选项**不重新解码**，只重绘，交互无卡顿。
- **并发限流预加载**：图片预加载并发数限制为 4，避免几十张大图同时解码造成内存尖峰。
- **单图失败隔离**：某张图解码失败时该格渲染浅灰底 +「加载失败」文字，不阻塞其余图片与整体导出。
- **预览自适应**：Canvas 用 `max-h-full max-w-full` 等比缩放到容器内，保证整张拼图始终完整可见；实际像素尺寸不受影响。

#### 主进程 IPC（新增 `collage:*` 域）
| 通道 | 作用 |
| --- | --- |
| `collage:saveToDir` | 保存到指定目录，返回最终文件路径（同名自动改名） |
| `collage:saveAs` | 系统另存为对话框 |
| `collage:copyToClipboard` | 写入系统剪贴板 |
- 新增 `electron/services/collage-service.ts`：dataURL 解析与格式校验、`buildCollageFileName` 时间戳命名、写临时文件再 rename 保证不产生半截图片。
- 新增 `electron/ipc-main/collage-handlers.ts`：三个 handler 统一错误包络，取消保存不算错误。

#### 渲染进程
- 新增 `src/features/collage/collage-renderer.ts`：布局计算、并发加载、Canvas 绘制、格式导出，纯函数无副作用。
- 新增 `src/features/collage/CollageDialog.tsx`：拼图弹窗主组件，含图片选择、全参数控制、实时预览与三种导出。

### 变更 Changed
- `src/types/models.ts`：`CollageOptions` 重构为面向用户的极简参数（`columns` / `fitMode` / `spacing` / `showFileName` / `format`），移除开发期的 `cellSize` / `gap` / `backgroundColor`；新增 `CollageFitMode` / `CollageSpacing` / `CollageFormat` 类型与 `COLLAGE_SPACING_PX`、`COLLAGE_MAX_IMAGES=36`、`COLLAGE_MAX_PIXELS=40e6`、`COLLAGE_MAX_SIDE=8192` 常量。
- `Toolbar` 新增 `collageImageCount` / `onCollage` 属性与拼图按钮。

### 修复 Fixed
- 修复拼图预览被容器裁切、看不到完整画面：Canvas 由 `max-w-full` 改为 `max-h-full max-w-full` + 居中 flex 容器。

### 安全 Security
- **零原生依赖**：拼图全程使用渲染进程 HTML5 Canvas 2D，未引入 `sharp` / `node-canvas` / `jimp` 等任何需要 C++/Python 编译的包。
- 图片仅通过 M2 的 `aura-file://thumb/?p=` 白名单协议加载（只服务图片扩展名，非图片 403）。
- 渲染进程不接触文件系统：只把 dataURL 交给主进程，路径校验、落盘、剪贴板均由主进程完成。
- `collage:saveToDir` 在主进程校验目标必须是已存在目录；写文件用「临时文件 → rename」避免半截产物。
- 剪贴板写入前校验 dataURL 格式与 `nativeImage.isEmpty()`，失败给出可读原因而非静默失败。

### 验证 Verified
- 双份 `tsc --noEmit` 通过。
- 生产构建通过：`dist/assets/index-*.js` 232.4 KB（gzip 70.9 KB），CSS 25.2 KB。
- **端到端实测（真实 UI 自动化驱动）**：
  1. 无图片目录 → 仅 Toast 提示，弹窗未打开 ✅
  2. 有图片目录 → 按钮徽标显示「一键拼图 3」，弹窗正常打开 ✅
  3. Canvas 绘制无跨源污染，`toDataURL` 成功（34 KB dataURL）✅
  4. 列数 2→3：888×972 → 1324×494 实时重绘 ✅
  5. 关闭文件名：高度 494→452（-42px）✅
  6. 间距 适中→宽松：宽度 1324→1372（+48px）✅
  7. 取消全选 → 画布消失并提示；全选恢复 888×972 ✅
  8. **导出 PNG**：`Aura拼图_20261211_090631.png` = **1324×494，19.1 KB**，文件头有效，3 张图 + 文件名完整 ✅
  9. **导出 JPG**：`Aura拼图_20261211_090914.jpg` = **888×972，24.9 KB**，JPEG 头尾标记正确 ✅
  10. 复制到剪贴板：成功提示，无报错 ✅
  11. 45 张目录：自动选中前 36 张 + 上限提示 ✅
  12. 像素保护：2 列 36 张 = 804×7792；5 列 = 2196×3840；均 ≤8192 单边、≤40MP，全部可导出 ✅

---

## [0.3.0] - 2026-12-10

### 新增 Added

#### 核心亮点 1：自定义常驻文件夹标签
- **入口 A · 一键钉住**：导航栏地址栏右侧新增「固定」图钉按钮。未固定时显示描边图钉 +「固定」，已固定时高亮为微软蓝 + 实心图钉 +「已固定」（`aria-pressed` 同步）。点击弹出轻量浮窗。
- **保存浮窗**：默认填入当前文件夹名作为别名，支持自定义别名（1~32 字符）、**6 种 Win11 柔和预设色**（蓝 `#0067c0` / 紫 `#8764b8` / 青 `#038387` / 绿 `#498205` / 橙 `#ca5010` / 粉 `#c239b3`），带选中勾选态与路径预览，`Enter` 保存 / `Esc` 取消。
- **入口 B · 右键钉住**：文件列表右键任意**文件夹**新增「钉为常驻标签」（文件置灰不可用），弹出同一保存浮窗。
- **顶部常驻标签区**：位于应用标识右侧、临时标签页左侧，用浅色细竖线分隔；每个标签带**色点标识** + 别名，激活态显示浅蓝底 + 蓝色描边 + 图钉角标。
- **交互**：左键当前标签页打开；**中键 / Ctrl+左键在新标签页打开**；右键弹出管理菜单。
- **管理菜单**：在当前标签页打开 / 在新标签页打开 / 重命名·换颜色 / 左移 / 右移 / 取消固定（危险色）。
- **拖拽排序**：原生 HTML5 DnD，拖拽中源项半透明、目标项蓝色描边高亮，松手即重排。
- **失效路径容错**：启动时静默校验全部标签路径，失效的自动置灰并加红色 `!`；点击失效标签弹出「该文件夹不存在或已移动」对话框，说明可能原因（被删除 / 移动 / U 盘拔出）并显示完整路径，提供「移除该标签」一键清理。**绝不报错或白屏**。
- **重复钉住**：同路径再次钉住时返回 `duplicated=true`，提示「该文件夹已固定，已为你定位到原标签」，不产生重复项。
- **移除标签仅删记录**：确认框明确提示「只会移除标签记录，磁盘上的文件夹不会被删除」。

#### 主进程与持久化
- 新增 `electron/services/pinned-tabs-service.ts`：
  - 存储于 `<userData>/pinned-tabs.json`（与 `data/*.json` 分离）。
  - **原子写入**：先写 `.tmp` 再 `rename` 覆盖；`rename` 失败时清理 tmp 并抛出，由上层提示用户。
  - **损坏降级**：JSON 非法或结构不符时，原文件备份为 `pinned-tabs.bak`（同名已存在则加时间戳），返回空列表，**保证应用永远能启动**。
  - **结构校验**：逐条 `sanitizeTab`，丢弃非法条目而非整体失败；读取时自动去重并重排 `order` 为 0..n-1。
  - `normPath`：统一分隔符、去末尾分隔符、小写，符合 Windows 大小写不敏感语义。
- 新增 `electron/ipc-main/pinned-handlers.ts`，6 个 IPC：
  | 通道 | 作用 |
  | --- | --- |
  | `pinned:list` | 读取全部标签 |
  | `pinned:add` | 新增（校验路径存在且为文件夹、去重、自动别名） |
  | `pinned:update` | 更新别名 / 颜色 |
  | `pinned:remove` | 移除记录（不动磁盘） |
  | `pinned:reorder` | 按 id 数组重排（未列出的追加末尾，防误删） |
  | `pinned:validate` | 批量校验路径有效性，返回 `{ [id]: boolean }` |
- 所有写操作在主进程完成「读取 → 修改 → 原子写回」闭环，渲染进程只传增量意图，避免并发写丢数据。

#### 渲染进程
- 新增 `src/hooks/usePinnedTabs.ts`：标签状态管理、乐观更新（排序失败自动回滚）、失效 ID 缓存、启动静默校验。
- 新增 `src/components/PinDialog.tsx`：钉住/编辑复用的轻量浮窗。
- 新增 `src/components/PinnedTabBar.tsx`：常驻标签区，含色点、激活态、失效态、拖拽高亮。
- `NavigationBar` 增加图钉按钮；`TitleBar` 插入常驻标签区与分隔线；`App.tsx` 编排全部交互。

### 变更 Changed
- `src/types/models.ts`：用 `PinnedTab`（含 `color`）替换 M1 规划的 `PinnedTag`（含 `icon`），新增 `PIN_COLORS` 色板与 `pinColorValue()`。
- 侧栏移除 M3 占位文案，直接展示常用位置。

### 修复 Fixed
- 修复 M3 开发中图钉按钮图标语义错误：已固定时误用 `PinOff`（表示"取消固定"），改为实心 `Pin` + 蓝色高亮。

### 安全 Security
- 渲染进程仍无 Node 能力，标签全部经 preload 白名单 IPC 读写。
- `pinned:add` 在主进程校验路径存在性 + 必须为目录，杜绝写入非法路径。
- `pinned:remove` 只删 JSON 记录，**代码中无任何删除磁盘目录的路径**。
- 存储文件名与路径均为主进程拼接，渲染进程无法指定任意路径读写。

### 验证 Verified
- 双份 `tsc --noEmit` 通过。
- 生产构建通过：`dist/assets/index-*.js` 217.0 KB（gzip 66.4 KB），CSS 23.5 KB。
- **端到端闭环实测**（自动化脚本驱动真实 UI）：
  1. 钉住桌面 → 改别名「我的桌面」→ 选青色 → 保存 → 按钮变「已固定」✅
  2. 再钉「下载区」「图片库」，落盘 `0:我的桌面:teal / 1:下载区:green / 2:图片库:orange` ✅
  3. 切到别的目录 → 点常驻标签 → 面包屑变为目标路径 ✅
  4. **重启应用 → 3 个标签的别名、颜色、顺序 100% 保留** ✅
  5. 右键重命名换色 / 右移排序 / 移除 全部生效 ✅
  6. 重复钉住被识别，标签数不增加 ✅
  7. 失效路径（`Z:\不存在的测试文件夹`）：启动置灰 + 点击友好提示 + 一键移除，无崩溃 ✅
  8. 损坏 JSON：应用正常启动，标签降级为空，原文件备份为 `.bak` ✅
  9. Ctrl+左键 / 中键 均在新标签页打开 ✅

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
| **1.3.2** | **2026-12-11** | **v1.3.2 右键菜单** | **Win11 横向快捷栏、文件/文件夹/空白三套菜单、ZIP 压缩解压、打开方式、属性弹窗** |
| 1.3.1 | 2026-12-11 | v1.3.1 缺陷修复 | **修复拖拽固定标签不生效（dropEffect 非法）、小图标马赛克、`.lnk` 空白图标** |
| 1.3.0 | 2026-12-11 | v1.3.0 拖拽与预览 | **完整拖拽体系（移动/复制/拖入/拖出）、拖拽固定快捷标签、全格式原生缩略图 + 真实系统图标（并发 4 / LRU 300）** |
| 1.2.1 | 2026-12-11 | v1.2.1 体验修复 | **Ctrl+滚轮无级缩放（32~256px）、超长文件名完整显示、选中态全展开** |
| 1.2.0 | 2026-12-11 | v1.2.0 原生工具 | **内置 C# 原生工具「净图替换」（ImageReplace 0.2.17）内嵌打包，效率工具箱第 4 个工具** |
| 1.1.0 | 2026-12-11 | v1.1.0 体验升级 | **原生缩略图（LRU 200）、5 种 Win11 视图、彩色 Fluent 图标、独立快捷标签栏（» 溢出+搜索）、侧栏调宽与 Ctrl+B** |
| 1.0.1 | 2026-12-11 | v1.0.x 修复 | **性能与交互修复：目录读取 2080ms→7~39ms（缓存 0.7ms）、窗口标题栏可拖动** |
| 1.0.0 | 2026-12-11 | M5 | **首个正式版：效率工具箱（注册表架构 + 批量重命名 + 隐藏文件）+ 应用图标 + NSIS/便携版打包** |
| 0.4.0 | 2026-12-11 | M4 | 一键图片拼图（Canvas 2D、实时预览、三路导出、36 张/40MP 防爆保护） |
| 0.3.0 | 2026-12-10 | M3 | 自定义常驻文件夹标签（双入口钉住、6 色标记、拖拽排序、失效容错、原子持久化） |
| 0.2.0 | 2026-12-10 | M2 | Win11 Fluent 界面 + 核心本地文件管理（多标签/面包屑/双视图/增删改查/回收站） |
| 0.1.0 | 2026-12-10 | M1 | 项目冷启动：7 文档 + 骨架 + 启动界面 + Git |
