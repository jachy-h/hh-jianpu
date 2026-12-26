# AGENTS.md - Agent Coding Guidelines for hh-jianpu

> **本项目使用多 Agent 协作架构。** 完整项目指令、技能和任务管理均在 `.agents/` 目录中。
> 
> 请在开始工作前阅读 **`.agents/instructions.md`** 获取完整规范。

---

## 快速参考

AI 提交代码时，commit 标题描述与正文必须使用中文，类型和作用域遵循 Conventional Commits。

| 资源 | 位置 | 说明 |
|------|------|------|
| **完整项目指令** | `.agents/instructions.md` | 代码风格、架构、测试等所有规范 |
| **技能库** | `.agents/skills/` | bug-fix, user-feedback, release, clear-todo, pr-review |
| **待办清单** | `TODO.md` | 随手记任务，说"清空 todo"时执行 |
| **经验库** | `.agents/learnings/` | 错误、经验、功能请求记录 |
| **架构说明** | `.agents/README.md` | 协作架构总览 |
| **AI 转写 Prompt** | `apps/web/public/prompts/hh-jianpu-transcribe.md` | 顶栏「复制 Prompt（BETA）」读取 |

---

## 每次会话必读

1. **阅读指令**: `.agents/instructions.md`
2. **检查待办**: `TODO.md` — 是否有待办事项
3. **回顾经验**: `.agents/learnings/` — 是否有相关历史经验

---

## 基础信息（快速上下文）

**hh-jianpu** — 网页端动态简谱工具

- **Core** (`@hh-jianpu/core`): 解析、渲染、播放
- **Web** (`@hh-jianpu/web`): React + Vite + Tailwind CSS
- **OMR** (`@hh-jianpu/omr`): 浏览器内图片识谱（jpeditor 主链 + 几何复核 + 融合），经 Web Worker 调用
- **Tech**: TypeScript 5.4, React 18, Vite 5.4, Zustand 4.5, Tone.js 15.0.4

```bash
pnpm dev          # 启动开发服务器
pnpm build        # 构建
pnpm test         # 运行测试
pnpm lint         # Lint 检查
```

### 核心架构（三层解耦）

1. **Parser**: 文本 → AST (`tokenizer.ts`, `parser.ts`)
2. **Renderer**: AST → Layout (`layout.ts`) — 纯数据计算
3. **Player**: AST → 音频 (`scheduler.ts`, `synth.ts`)

**规则**: Parser 不依赖 Renderer/Player，Renderer 不依赖 Player，全部纯函数。

### 代码风格要点

- TypeScript `strict: true`，禁止 `any`
- 接口用 `interface`，命名 `PascalCase`
- 函数 `camelCase`，常量 `UPPER_SNAKE_CASE`
- React: 箭头函数 + `React.FC`，`handle` 前缀事件处理
- 固定配置文案（鼓励语、海报短句、提示语等）放独立配置文件，不在组件里硬编码
- Commit: Conventional Commits (`feat:`, `fix:`, `docs:`, etc.)

### Web 界面开发（新增和修改均适用）

- 动手前必须阅读仓库内的 `.agents/skills/frontend-design/SKILL.md` 和 `docs/ui-design-system.md`，检查 `apps/web/src/components/ui/`（含 `shadcn.tsx`）及同类页面。即使未自动加载 Skill 或存在同名全局 Skill，也执行本条。
- 有对应控件必须复用。能力不足先扩展公共组件，缺失的通用控件补到组件库，禁止在业务页面或子组件重复实现控件和样式。沿用 `apps/web/src/ui-tokens.css`，实验室页使用 LabHeader。
- 提交前运行 `pnpm --filter @hh-jianpu/web lint`，检查新增控件、样式和例外原因。具体例外见项目 Skill。

### 工作流

| 触发词 | Skill | 位置 |
|--------|-------|------|
| `bug:` | 验证→修复→回归 | `.agents/skills/bug-fix/SKILL.md` |
| `feedback:` | 理解→评估→实施→验证 | `.agents/skills/user-feedback/SKILL.md` |
| `清空todo`/`clear todo` | 分类→逐个完成 | `.agents/skills/clear-todo/SKILL.md` |
| `发布新版本`/`release` | 统一执行 `pnpm release`；版本跟随 `docs/` 最高 `vX.Y.Z-*.md` 文档版本，可跳版本 | `scripts/release.sh`（见 `.agents/skills/release/SKILL.md`） |
| `检查 PR`/`查 PR`/`合并 #N` | 读 open PR → 给合并建议；用户确认后 rebase 合并并删除源分支 | `.agents/skills/pr-review/SKILL.md` |

---

## Prompt 同步

- AI 识谱 Prompt 位于 `apps/web/public/prompts/hh-jianpu-transcribe.md`，由全局顶栏「复制 Prompt（BETA）」按钮读取。
- **每次功能修改后**都要检查该 Prompt 是否仍与当前规则一致，尤其是解析器语法、元信息字段、歌词与双声部规则、支持/不支持的记号。
- 同步参考 `packages/core/src/parser/`、`docs/user-guide/notation-syntax.md` 与 core 回归测试；只改界面或样式时也顺手核对一次。
- Prompt 中的完整示例必须能通过 `parse(source)` 且无诊断信息。

---

## Avoid

- 不要主动提交commit, 只有在用户要求时才会提交
- 不要绕过 `pnpm release` 手工改版本号、创建版本分支或推送发布

## 本地开发服务与端口

- 未经用户明确同意，不得启动新的本地服务或绑定新端口，包括用于开发、预览、临时测试和浏览器验证的服务。
- 需要浏览器验证时，先检查并复用已经运行的本项目服务。目前优先检查 `http://127.0.0.1:4000`。
- 如果已有服务不可用，先用无需监听端口的方式完成可做的验证。确实需要新开端口时，说明用途和拟用端口，等待用户确认。


> **以上是快速参考。详细规范请阅读 `.agents/instructions.md`。**

<!-- aspec:begin -->
<!-- aspec 0.3.0 · auto-generated, do not edit · src ~/.aspec -->

## Version Control
For every versioned development task:

1. Write the proposed implementation plan to `docs/vx.y.z-plan.md` and create or update the matching `docs/vx.y.z-progress.md`.
2. Present the plan to the user and wait for their explicit approval before changing source code, tests, version metadata, generated artifacts, or release assets for that version.
3. If review feedback changes the scope or approach, update the plan and present the revised plan again. Do not begin development until the revised plan is explicitly approved.
4. After approval, continuously update `docs/vx.y.z-progress.md` while implementing and verifying the work. Keep unfinished, blocked, and verified items distinct.

## Documentation
For every document you write:

1. Write it in Markdown (`.md`), or in HTML (`.html`) when layout, embedded media, or styling actually requires it. Markdown is the default.
2. Never produce `.txt`, `.docx`, `.pdf`, `.xlsx`, or other word-processor/office formats unless the user explicitly asks for that format by name.
3. Keep prose plain and skimmable: headings, short paragraphs, lists, and tables where they help. No screenshots of text, no images of tables.
4. Put project documents under `docs/` with a descriptive filename in the project's existing style; update the existing file instead of creating a near-duplicate.

## Configuration
When a tool or project needs to store global (per-user) configuration:

1. Store it under `~/.config/{project}`, where `{project}` is the lowercase project name (for example `~/.config/aspec/`).
2. Do not put user-level config directly in `~/` as `~/.{project}rc` or `~/.{project}/`; follow the XDG config layout so it is discoverable and easy to back up.
3. Keep project-specific settings inside the repository (e.g. `aspec.json`, `.pi/settings.json`); `~/.config/{project}` is only for global, machine-local state that must not be committed.
<!-- aspec:end -->
