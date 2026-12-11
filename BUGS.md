# BUGS.md — AuraExplorer 缺陷追踪表

| 项目 | 内容 |
| --- | --- |
| 文档版本 | v1.0.1 |
| 最后更新 | 2026-12-10 |
| 当前未关闭缺陷 | 0 |

---

## 1. 使用说明

### 1.1 编号规则

- 格式：`BUG-XXX`（三位自增，从 `BUG-001` 开始）。
- **编号永不复用**，即使缺陷被撤销也保留编号并标注"已作废"。

### 1.2 状态流转

```
待修复 → 修复中 → 待回归 → 已关闭
              ↘ 已作废（重复/无法复现/需求取消）
```

### 1.3 严重程度

| 级别 | 定义 | 响应要求 |
| --- | --- | --- |
| S1 致命 | 崩溃、数据丢失、无法启动 | 立即修复，阻塞发布 |
| S2 严重 | 核心功能不可用、无提示失败 | 当前里程碑内必须修复 |
| S3 一般 | 功能可用但体验明显受损 | 当前里程碑内修复 |
| S4 轻微 | 文案、像素级错位、非关键提示 | 可延后至下个里程碑 |

### 1.4 登记纪律

- 任何异常现象，**先登记再修复**（见 `AGENTS.md` §6）。
- 必须填写：现象、复现步骤、根因分析、修复方案、回归验证状态。
- 修复完成后必须补充"回归验证"栏，未回归不得关闭。

---

## 2. 缺陷追踪表

| 编号 | 严重度 | 模块 | 现象 | 复现步骤 | 根因分析 | 修复方案 | 回归验证 | 状态 | 登记日期 |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| BUG-001 | S1 | M1 / Electron 启动 | `npm run dev` 后 Electron 立即退出，报 `TypeError: Cannot read properties of undefined (reading 'requestSingleInstanceLock')` | 1. `npm install` 2. `npm run dev` 3. Electron 主进程启动即崩溃 | 当前宿主环境注入了 `ELECTRON_RUN_AS_NODE=1`，导致 `electron.exe` 以纯 Node 模式运行，`require('electron')` 只返回二进制路径字符串，`app` / `BrowserWindow` 全部为 `undefined` | `scripts/dev.mjs` 启动 Electron 前从 `env` 中剔除 `ELECTRON_RUN_AS_NODE` | ✅ 已验证：启动后窗口正常弹出，主进程正常运行 | 已关闭 | 2026-12-10 |
| BUG-002 | S1 | M1 / Electron 启动 | Electron 启动后反复输出 `GPU process exited unexpectedly: exit_code=5`，最终 `FATAL: GPU process isn't usable. Goodbye.` 进程退出 | 1. `npm run dev` 2. 窗口创建阶段崩溃 | 当前会话为受限桌面/远程环境，Chromium 独立 GPU 进程沙箱无法启动，GPU 进程连续失败触发 FATAL | `electron/main.ts` 增加 GPU 兜底：`AURA_DISABLE_GPU=1` 或 RDP 会话（`SESSIONNAME` 以 RDP 开头）时自动 `app.disableHardwareAcceleration()` + `app.commandLine.appendSwitch('in-process-gpu')`。真机保留硬件加速 | ✅ 已验证：降级后进程稳定运行 >15 分钟无崩溃 | 已关闭 | 2026-12-10 |
| BUG-003 | S2 | M1 / 页面加载 | 兼容模式下窗口能创建，但 `loadURL` / `loadFile` 全部 `ERR_FAILED (-2)`，只有 `data:` URL 能加载 | 1. 启动 Electron 2. 加载本地文件或 dev server | 受限环境禁止 Chromium 启动渲染沙箱子进程，导致所有网络/文件协议加载失败 | 增加显式开关 `AURA_NO_SANDBOX=1`：开启时 `appendSwitch('no-sandbox')` + `disable-gpu-sandbox`。**默认关闭，保持 Win11 桌面安全基线不变** | ✅ 已验证：开启后页面正常加载，界面渲染与 IPC 均正常 | 已关闭 | 2026-12-10 |
| BUG-004 | S3 | M1 / 开发模式 | `npm run dev` 报 `ERR_CONNECTION_REFUSED` 加载 `http://localhost:5273/` | 1. `npm run dev` 2. Electron 尝试加载 dev server | Vite 在 Windows 上可能只监听 IPv6 回环 `::1`，而 Electron/代理环境下 `localhost` 解析到 `127.0.0.1` 导致连接被拒绝 | `vite.config.ts` 显式设置 `server.host: '127.0.0.1'`；`dev.mjs` 使用 `server.resolvedUrls` 实际地址而非硬编码 | ✅ 已验证：日志显示 `http://127.0.0.1:5273/` 并加载成功 | 已关闭 | 2026-12-10 |
| BUG-005 | S3 | M1 / 构建 | `npm run build` 报 `Invalid target "electron33" in "--target=electron33"` | 1. `npm run build` 2. esbuild 编译主进程失败 | esbuild 0.24 不支持 `electron33` 作为 target 名 | 改用 `node20`（Electron 33 内置 Node 20，语义等价） | ✅ 已验证：主进程与 preload 构建成功 | 已关闭 | 2026-12-10 |
| BUG-006 | S4 | M1 / 构建 | Vite 构建输出 `MODULE_TYPELESS_PACKAGE_JSON` 警告，`postcss.config.js` 被重新解析为 ES module | 1. `npm run build:renderer` 2. 观察警告 | `postcss.config.js` 使用 ESM `export default`，但 `package.json` 未声明 `"type": "module"` | 改为 CommonJS `module.exports`，避免新增 `type: module` 影响主进程 CJS 产物 | ✅ 已验证：构建无该警告 | 已关闭 | 2026-12-10 |
| BUG-007 | S1 | M2 / 缩略图 | 大图标视图下图片全部加载失败，回退为占位图标；主进程日志 `stat '\\d\AuraExplorer...\test0.png'` | 1. 打开含图片的文件夹 2. 切到大图标视图 3. 缩略图全部不显示 | **URL 解析歧义**：`aura-file://D:/a.png` 中 `D:` 被 WHATWG URL 解析为 hostname 并小写化为 `d`，冒号被丢弃，路径退化为 `\\d\...` 无效路径。中途还误用了 `net.fetch(file://)`（在协议处理器内不可靠，报 `ERR_FILE_NOT_FOUND`） | 改用 **query 传参**彻底规避路径/主机歧义：`aura-file://thumb/?p=<encodeURIComponent(absPath)>`；协议内从 `searchParams.get('p')` 取路径，并用 `createReadStream` 直接返回文件流（替代 `net.fetch`） | ✅ 已验证：3 张测试图 `naturalWidth > 0`，`schemes=["aura-file"]`，`failed=0` | 已关闭 | 2026-12-10 |
| BUG-008 | S3 | M2 / 导航栏 | 深层路径下 `C:\Users\Administrator\Documents` 的面包屑只显示「此电脑」和末段，中间层级消失 | 1. 进入任意 3 层以上目录 2. 观察面包屑 | 面包屑容器使用 Flex 布局，中间分段未加 `shrink-0`，空间不足时被压缩为 0 宽度（视觉上"消失"）；容器还是 `overflow-hidden` 无法滚动 | 分段容器与按钮均加 `shrink-0`；容器改 `overflow-x-auto scrollbar-none`；新增 `useEffect` 在路径变化时把滚动位置推到最右，保证当前层可见 | ✅ 已验证：5 段全部可见，宽度 50/23/43/88/77px，`allVisible=true` | 已关闭 | 2026-12-10 |
| BUG-009 | S3 | M3 / 常驻标签 | 导航栏图钉按钮在「已固定」态显示的是 `PinOff`（拔掉图钉）图标，语义与实际状态相反 | 1. 钉住当前文件夹 2. 观察导航栏按钮图标 | 实现时误将 `PinOff` 理解为「已固定」，实际它是「取消固定」语义 | 改为 `Pin` + `fill-aura-accent`（实心图钉）+ 蓝色高亮，移除 `PinOff` 引用 | ✅ 已验证：已固定态为实心蓝色图钉，截图确认 | 已关闭 | 2026-12-10 |
| BUG-010 | S3 | M4 / 拼图预览 | 拼图预览区只能看到前 2 张图，剩余图片被容器裁切，用户无法确认拼图结果 | 1. 打开含 3 张图的文件夹 2. 点「一键拼图」3. 观察右侧预览 | Canvas 只设了 `max-w-full`，高度未受约束，容器 `overflow-auto` 直接裁切超出部分；且外层是 `items-start` 而非居中 | Canvas 改为 `max-h-full max-w-full` + `object-contain`，外层改为 `flex h-full items-center justify-center`，让整张图等比缩放进容器 | ✅ 已验证：3 张图 / 2 列布局完整可见，含文件名 | 已关闭 | 2026-12-11 |
| BUG-011 | S2 | M5 / 批量重命名 | 三个文件里只有 `b.txt` 需要改名，但磁盘结果变成 `a (1).txt`、`a.txt`、`c (1).txt` —— 未变更的 `c.txt` 被误加序号 | 1. 目录内建 a.txt/b.txt/c.txt 2. 全选 → 批量重命名 → 查找 `b` 替换为 `a` 3. 确认执行 | `uniqueTarget` 里用 `fs.existsSync(full)` 判断冲突，但文件**自己**的路径当然存在，于是未变更的 `c.txt` 也被判定为冲突并追加 `(1)` | 给 `uniqueTarget` 增加 `selfPath` 参数，先判断「目标 === 自己原名」直接放行；调用处改用 `toLowerCase()` 比较，兼容 Windows 大小写不敏感 | ✅ 已验证：`a.txt→a.txt [不变]`、`b.txt→a (1).txt [已避让]`、`c.txt→c.txt [不变]`，磁盘完全一致，`renamed=1` | 已关闭 | 2026-12-11 |
| BUG-012 | S3 | M5 / 批量重命名 | 预览只显示「自动避让」，不告诉用户最终会叫 `a (1).txt`，执行结果与心理预期不符 | 1. 批量重命名制造重名 2. 观察预览列 | 预览侧只做了「是否冲突」布尔判定，没有复现主进程 `uniqueTarget` 的序号生成逻辑 | 预览改为完整模拟：引入 `existingNames`（目录全部文件名），按主进程同款规则算出**最终文件名**并直接展示；冲突项标「已避让」 | ✅ 已验证：预览 `b.txt → a (1).txt [已避让]` 与磁盘结果一致 | 已关闭 | 2026-12-11 |
| BUG-013 | S1 | M5 / 打包 | 打包后的 `AuraExplorer.exe` 双击/命令行启动立即退出（exit=0），无窗口、无日志、无 trace 文件 | 1. `npm run dist` 2. 运行 `release/win-unpacked/AuraExplorer.exe` 3. 进程数 0 | **环境残留 `ELECTRON_RUN_AS_NODE=1`**：该变量让 electron.exe 以纯 Node 模式运行，不会初始化 Chromium/窗口，主进程 `import { app } from 'electron'` 得到路径字符串，`app.getVersion()` 立即抛错退出 | 清除该环境变量后正常。为保证可诊断性，主进程新增 `AURA_TRACE=<file>` 启动追踪（打包版无控制台，此前完全静默） | ✅ 已验证：trace 记录 `version=1.0.0` + `window created`，截图 1180×760 渲染完整 | 已关闭 | 2026-12-11 |
| BUG-014 | S1 | v1.0.0 / 目录读取 | 点击自定义常驻标签后长时间停留在「正在读取…」，肉眼等待 1~2 秒才出文件列表 | 1. 打开含 60+ 条目的文件夹 2. 钉为常驻标签 3. 切到别的目录再点该标签 | **`fs-service.isWindowsHidden()` 对每个目录条目同步调用一次 `execFileSync('attrib', ...)`** —— 即每读一个目录就串行拉起 N 个 `attrib.exe` 子进程。实测 61 条目 = **2080ms**。另外点击常驻标签时先 `pinned:validate`（stat）再 `fs:readDir`，多一次串行 IPC 往返 | ① 删除逐条 `attrib`，改为**每目录单次** `attrib "<dir>\\*" /d`（45ms）+ `TextDecoder('gbk')` 正确解码中文名 + 60s TTL 缓存 + 300ms 超时兜底；② `readDir` 改异步：`fs.promises.readdir(withFileTypes)` + 并发 `stat`；③ 点击常驻标签直接 `navigate`，靠 `ENOENT` 触发失效提示，去掉独立 validate 往返；④ 渲染进程加 15 目录 SWR 缓存，命中即 0ms 出内容 | ✅ 实测 **2080ms → 冷读 7~39ms / 缓存命中 0.6~0.7ms**（详见下方 v1.0.1 验证表） | 已关闭 | 2026-12-11 |
| BUG-015 | S1 | v1.0.0 / 标题栏 | 窗口无法拖动，只能最大化/最小化/关闭；标题栏大空白区按左键无反应 | 1. 启动 v1.0.0 2. 按住标题栏空白处拖动 3. 窗口不动 | `TitleBar` 中标签页容器同时写了 `flex-1` 与 `app-no-drag`，该容器占满 `+` 号右侧全部剩余宽度并被标记为不可拖拽，把整片空白区从拖拽区里挖掉了；同时缺少空白处双击最大化 | ① 移除 `flex-1` 容器上的 `app-no-drag`，改由它继承父级 `drag`；② 仅给**具体标签项 / `+` / 三个窗口按钮**逐个加 `app-no-drag`；③ 保留窗口控制按钮容器为 `no-drag`；④ 标题栏空白处 `onDoubleClick` 切换最大化；⑤ CSS 同时输出 `-webkit-app-region` 与 `app-region`，并加 `!important` 防止被覆盖 | ✅ 打包 exe 实测计算样式：标题栏/应用名/空白区 `drag`，标签/`+`/窗口按钮 `no-drag` | 已关闭 | 2026-12-11 |

---

## 3. 缺陷详情卡（按需展开）

> 当缺陷较复杂时，在下方新增详情卡，格式如下。简单缺陷只填上表即可。

<!--
### BUG-001 · <一句话现象>

- **严重度**：S2
- **模块**：M2 / 文件浏览
- **发现版本**：v0.2.0
- **登记日期**：2026-12-xx
- **状态**：待修复

**现象**

描述用户实际看到的表现。

**复现步骤**

1. 打开 AuraExplorer
2. 进入 `D:\测试`
3. ……

**期望行为**

**实际行为**

**根因分析**

定位到具体文件与代码行，说明为什么会产生该现象。

**修复方案**

说明改法，涉及文件清单。

**回归验证**

- [ ] 按复现步骤验证通过
- [ ] 相邻功能未回归
- [ ] 已补充/更新自动化或手工检查项
-->

---

## 4. 统计看板

| 指标 | 数值 |
| --- | --- |
| 累计登记 | 15 |
| 已关闭 | 15 |
| 未关闭 | 0 |
| S1 未关闭 | 0 |
| S2 未关闭 | 0 |
| 平均修复时长 | 同日内完成 |

### 本里程碑缺陷分布（M5）

| 类型 | 数量 | 编号 |
| --- | --- | --- |
| 逻辑缺陷 | 2 | BUG-011（未变更文件被误加序号）、BUG-012（预览与执行不一致） |
| 环境/打包问题 | 1 | BUG-013（启动即退出，环境变量导致） |
| 里程碑状态 | — | **v1.0.0 发布时未关闭缺陷 0** |

> BUG-011 与 BUG-012 同源：批量重命名的「冲突避让」是唯一需要同时满足
> 「不覆盖他人」「不加序号到自己」「预览即结果」三者的地方，仅靠布尔冲突标记无法表达，
> 最终统一为「预览与主进程共用同一套最终名推导算法」才彻底收敛。

### 本里程碑缺陷分布（v1.0.1 修复版）

| 类型 | 数量 | 编号 |
| --- | --- | --- |
| 性能缺陷 | 1 | BUG-014（每项启动子进程，2080ms） |
| 交互缺陷 | 1 | BUG-015（标题栏空白区不可拖动） |
| 状态 | — | 两者均为**真实用户安装后反馈**，v1.0.1 已修复 |

> BUG-014 的教训：任何"逐条目调用外部进程"的写法都会随目录规模线性劣化，
> 主进程热路径里只允许 O(1) 次子进程调用，且必须缓存。

### 全项目缺陷总览（v1.0.1）

| 严重度 | 累计 | 已关闭 |
| --- | --- | --- |
| S1（致命） | 5 | 5 |
| S2（严重） | 2 | 2 |
| S3（一般） | 8 | 8 |
| S4（轻微） | 1 | 1 |
| **合计** | **15** | **15** |

> v1.0.1 交付时**未关闭缺陷 0**，无已知阻塞问题。

### v1.0.1 性能与交互实测数据

**BUG-014 目录读取耗时（打包版 exe 内实测）**

| 场景 | v1.0.0（修复前） | v1.0.1（修复后） | 提升 |
| --- | --- | --- | --- |
| 桌面 109 条目 · 隐藏属性检测 | 2080 ms（61 条目逐条 attrib） | 单次 attrib 45 ms（缓存 60s） | ~46× |
| 目录读取 IPC · 冷（首次，含 attrib） | ~2100 ms | **36.9 ~ 39.2 ms** | ~55× |
| 目录读取 IPC · 热（缓存命中） | ~2100 ms | **1.7 ~ 6.0 ms** | ~350× |
| 点击常驻标签 → 内容出现（SWR 命中） | 1~2 s + 「正在读取…」 | **0.6 ~ 0.7 ms**，无 loading 态 | 肉眼秒开 |
| 点击常驻标签 → 内容出现（无缓存） | 1~2 s | ≤ 40 ms | 25×+ |

> 隐藏属性检测结果未退化：桌面 109 项中仍正确识别 **46 个隐藏项**（含 `~$` 临时文件等真实 `FILE_ATTRIBUTE_HIDDEN`）。

**BUG-015 拖拽区域计算样式（打包版 exe 内实测）**

| 元素 | `app-region` | 结论 |
| --- | --- | --- |
| 标题栏主容器 | `drag` | ✅ 可拖 |
| 应用名区域 | `drag` | ✅ 可拖 |
| `+` 号右侧中部空白 | `drag` | ✅ 可拖 |
| 窗口按钮左侧右侧空白 | `drag` | ✅ 可拖 |
| 常驻标签项 / 临时标签项 | `no-drag` | ✅ 可点击 |
| `+` 新建按钮 | `no-drag` | ✅ 可点击 |
| 最小化/最大化/关闭 | `no-drag` | ✅ 可点击 |

> `frame: false` 窗口的拖拽完全由 `app-region` 决定（Chromium 在合成层命中测试后交给
> 系统 `HTCAPTION`），因此上述计算样式即为"可拖动"的判定依据；同时新增标题栏空白处
> 双击最大化/还原。

---

_文档结束_
