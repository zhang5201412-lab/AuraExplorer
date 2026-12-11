# BUGS.md — AuraExplorer 缺陷追踪表

| 项目 | 内容 |
| --- | --- |
| 文档版本 | v0.1.0 |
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
| 累计登记 | 10 |
| 已关闭 | 10 |
| 未关闭 | 0 |
| S1 未关闭 | 0 |
| S2 未关闭 | 0 |
| 平均修复时长 | 同日内完成 |

### 本里程碑缺陷分布（M4）

| 类型 | 数量 | 编号 |
| --- | --- | --- |
| UI 布局缺陷 | 1 | BUG-010（拼图预览被裁切） |
| 里程碑状态 | — | M4 交付时未关闭缺陷 **0** |

> M4 的「防爆内存」要求在设计阶段即通过三层防护实现（36 张上限 / 40MP 总像素上限 / 8192 单边上限），实测 45 张目录与 2 列极限布局均未触发画布崩溃，未产生缺陷。

---

_文档结束_
