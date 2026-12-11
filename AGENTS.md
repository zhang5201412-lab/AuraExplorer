# AGENTS.md — AI 全局研发行为规范

> 本文件是 AuraExplorer 项目中所有 AI 协作者（含人类工程师）必须遵守的最高研发准则。
> **每次开工前必须先读本文件与 `TASKS.md`，收工前必须回写文档。**

---

## 0. 会话启动检查清单（每次开工必做）

1. 阅读 `AGENTS.md`（本文件）→ 确认规则。
2. 阅读 `TASKS.md` → 确认当前里程碑、当前任务、下一步行动。
3. 阅读 `BUGS.md` → 确认是否有阻塞性未修复缺陷。
4. 阅读 `CHANGELOG.md` 顶部 → 确认最近一次改动边界。
5. 若涉及界面/架构改动，阅读 `ARCHITECTURE.md` 与 `PRD.md` 对应章节。
6. 禁止在未读文档的情况下直接改代码。

---

## 1. 文档驱动开发（Document-Driven Development）

- 任何代码开发前，需求必须先在 `PRD.md` 中可被验收标准描述。
- 任何结构调整必须先在 `ARCHITECTURE.md` 中更新目录/接口定义。
- 代码是文档的实现，文档是代码的唯一事实来源（Single Source of Truth）。
- 文档与代码冲突时：**先修文档再改代码**，不允许"代码对了但文档过期"的状态长期存在。

---

## 2. 省流与工具使用策略

- **优先调用内置合规 Skills**（如 `workbuddy-sheetagent`、`workbuddy-office-routing`、`tencent-docs` 等）完成规划、脚手架、代码检查类工作，减少重复 Token 消耗。
- 修改文件时采用**精准增量修改**（Edit / 局部替换），禁止无变更却整文件重写。
- 不重复输出未变更文件的完整内容；大文件只改差异片段。
- 不为了"看起来完整"而生成无用样板代码、无用注释、无用目录。
- 遇到不确定的 API 行为，优先读本地 `node_modules` 类型定义或官方文档，而非反复试错。

---

## 3. 技术红线（Hard Rules）

### 3.1 严禁引入原生编译依赖

- 禁止引入任何需要本地 C++ / Python / Rust 工具链编译的依赖，例如：
  - `sharp`、`node-canvas`、`jimp`（含原生加速版）、`better-sqlite3`、`node-sass`、`sqlite3`、`canvas`、`ffi-napi`、`node-gyp` 系依赖。
- 图像处理一律走**渲染进程原生 HTML5 Canvas API**。
- 若确有必要引入含预编译二进制的包（如 `electron` 本体），必须确认其提供 Windows x64 预编译产物，并在 `CHANGELOG.md` 中记录理由。

### 3.2 系统安全红线

- 本产品是**独立应用**，禁止修改、替换、Hook、注入 Windows 系统进程（`explorer.exe` 等）。
- 禁止注册系统级 Shell 扩展、禁止写注册表实现"替换资源管理器"。
- 删除文件必须走系统回收站（`shell.trashItem`），禁止直接 `fs.unlink` 造成不可恢复数据丢失。

### 3.3 Electron 安全基线

- 渲染进程必须 `contextIsolation: true`、`nodeIntegration: false`、`sandbox` 保持默认开启。
- 所有主进程能力必须通过 `preload` 的 `contextBridge` 白名单暴露，禁止 `remote` 模块。
- IPC 通道名集中在 `electron/ipc-channels.ts` 中统一定义，禁止散落硬编码字符串。
- 主进程对渲染进程传入的路径参数必须做合法性校验（存在性、是否目录等）。

---

## 4. 代码规范

- 语言：TypeScript 严格模式（`strict: true`），禁止滥用 `any`；确需使用时必须写注释说明原因。
- 组件：函数组件 + Hooks，单文件单职责，超过 300 行考虑拆分。
- 命名：组件 `PascalCase`，函数/变量 `camelCase`，常量 `UPPER_SNAKE_CASE`，文件与目录 `kebab-case`（组件文件可用 `PascalCase.tsx`）。
- 样式：统一 Tailwind CSS 原子类 + `tailwind.config.js` 中的语义色 token（`aura-*`），禁止散落魔法色值。
- 图标：统一使用 `lucide-react`，尺寸默认 16 / 20，禁止混用其他图标库。
- 中文注释用于解释"为什么"，不解释"是什么"。

---

## 5. 交付即文档（收工必做）

每次完成一个任务后，必须同步更新：

| 文档 | 更新内容 |
| --- | --- |
| `TASKS.md` | 勾选已完成任务、更新进度百分比、重写"下一步行动" |
| `CHANGELOG.md` | 在顶部新增本次改动条目（遵循 Keep a Changelog + 语义化版本） |
| `BUGS.md` | 新发现的缺陷登记；已修复缺陷更新回归验证状态 |
| `ARCHITECTURE.md` | 若新增/变更目录、IPC 接口、数据结构，必须同步 |
| `PRD.md` | 若需求发生变更或新增验收标准，必须同步 |
| `README.md` | 若启动方式、脚本、依赖要求变化，必须同步 |

**未更新文档的提交视为未完成。**

---

## 6. 缺陷管理规则

- 任何异常现象，先登记到 `BUGS.md` 再修复，禁止"悄悄改掉"。
- 缺陷编号格式：`BUG-XXX`（三位自增，永不复用）。
- 必须包含：现象、复现步骤、根因分析、修复方案、回归验证状态。
- 修复后状态流转：`待修复 → 修复中 → 待回归 → 已关闭`。

---

## 7. Git 提交规范

采用 Conventional Commits：

```
<type>(<scope>): <subject>

type: feat | fix | docs | style | refactor | perf | test | chore | build
scope: 可选，如 ui / main / ipc / docs / tags / collage
```

示例：
- `feat(tags): 支持常驻标签拖拽排序`
- `fix(main): 修复回收站删除在中文路径下失败`
- `docs: 更新 M3 里程碑验收标准`

规则：
- 一次提交只做一件事，禁止把文档更新和功能开发混在同一次提交（初始化除外）。
- 提交前必须通过 `npm run typecheck`。
- 禁止提交 `node_modules/`、`dist/`、`dist-electron/`、`release/`。

---

## 8. 里程碑纪律

- 严格按 `TASKS.md` 的 M1 → M5 顺序推进，**不得跨里程碑提前开发**。
- 当前里程碑未达到验收标准前，不得开启下一里程碑的功能代码。
- 每个里程碑结束时必须：跑通全部验收项 → 更新文档 → 打 Git tag（`v0.x.0`）。

---

## 9. 沟通与汇报

- 汇报必须回答：**做了什么 / 结果如何 / 有什么风险 / 下一步是什么**。
- 遇到阻塞（如需要用户登录、需要外部授权），**不要卡住流程**：先用大白话说明需要用户点哪一步，同时继续推进不受阻塞的部分。
- 不夸大完成度：未验证的功能必须标注"未验证"。

---

_最后更新：2026-12-11（v1.0.0 全里程碑交付）_
