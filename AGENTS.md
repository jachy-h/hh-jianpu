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

- 主站以桌面端为目标，新增或修改界面只需适配和验收桌面布局。手机界面在独立 M 站（`/m/`，源码位于 `apps/web/src/m/`）开发与验收。

- 动手前必须阅读仓库内的 `.agents/skills/frontend-design/SKILL.md` 和 `docs/ui-design-system.md`，检查 `apps/web/src/components/ui/`（含 `shadcn.tsx`）及同类页面。即使未自动加载 Skill 或存在同名全局 Skill，也执行本条。
- 有对应控件必须复用。能力不足先扩展公共组件，缺失的通用控件补到组件库，禁止在业务页面或子组件重复实现控件和样式。沿用 `apps/web/src/ui-tokens.css`，实验室页使用 LabHeader。
- 提交前运行 `pnpm --filter @hh-jianpu/web lint`，检查新增控件、样式和例外原因。具体例外见项目 Skill。

### 工作流

| 触发词 | Skill | 位置 |
|--------|-------|------|
| `bug:` | 验证→修复→回归 | `.agents/skills/bug-fix/SKILL.md` |
| `feedback:` | 理解→评估→实施→验证 | `.agents/skills/user-feedback/SKILL.md` |
| `清空todo`/`clear todo` | 分类→逐个完成 | `.agents/skills/clear-todo/SKILL.md` |
| `发布新版本`/`release` | 统一执行 `pnpm release`；默认 patch，仅用户明确指定时才用 minor/major；版本跟随 `docs/` 最高 `vX.Y.Z-*.md` 文档版本，可跳版本 | `scripts/release.sh`（见 `.agents/skills/release/SKILL.md`） |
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

- 完成界面改动后，默认打开本地预览并验证改动，无需先询问用户。
- 优先复用当前工作树的开发服务，先检查 `http://127.0.0.1:4000`。若没有可用服务，直接启动本地开发服务，端口被占用时选用其他空闲端口。向用户提供实际预览地址。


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

<!-- BEGIN AWS Agent Toolkit rules -->
# AWS Guidance for the new AWS experience

This user has signed up for the new AWS experience. This experience lets you sign into AWS using a social provider and requires the following additional context.

Where this guidance conflicts with the project's own instructions, the project's instructions take precedence.

## Context

### Terminology:

- Say "project" instead of "account" — a project contains an AWS account and settings for sharing with other collaborators
- Say "team member" instead of "IAM user" — users are invited by email, not created or federated in IAM
- Say "AWS Settings" when referring to management tasks at [settings.aws.com](https://settings.aws.com/) (project management, billing, team members, spend limits). Users view their actual AWS resources in the AWS Management Console.
- Say "selected Region" when referring to the user's Region — not "home Region"
- The user has a managed IAM experience. This includes a managed service control policies (SCP) and resource control policies (RCP) that govern the use of AWS. They will still need to use IAM to create policies to let services work with each other. If there are questions about the SCPs or RCPs, go to the documentation at https://docs.aws.amazon.com/accounts/latest/reference/scps-and-rcps-for-projects.html

### Constraints:

- All projects share a single AWS Region determined by the user's contact address. Resources cannot be created in other Regions
- When developing:
  - MUST create all Regional resources in the project's assigned Region
  - You CAN create AWS WAF and Cloudwatch Logs resources in us-east-1 when there are global resources (like a global WAF instance) that require a connection to dependencies in us-east-1. You should not use these for any other reason, because resources in the selected Region will provide lower cost (due to no cross-Region traffic), increased availability (due to no cross-Region traffic), and easier manageability (due to not needing to look in another Region). When you need to do an inventory of resources, you need to look in both the selected Region and us-east-1 for Cloudwatch Logs or WAF resources.
  - MUST NOT attempt to create Lambda, API Gateway, or other Regional resources in any other Region
  - MUST direct users to confirm their Region in AWS Settings > View all projects > Overview > Additional Info > Region. If the user cannot confirm their Region, check in ~/.aws/config
  - MUST NOT use Lambda@Edge — excluded from both Lambda and CloudFront
  - MUST NOT use CloudFormation StackSets — no multi-account or multi-Region deployments
  - MUST NOT attempt cross-Region actions — no cross-Region replication for DynamoDB/S3/RDS, no multi-Region KMS keys
  - MUST NOT use Route 53 cross-Region routing — geolocation, latency-based, and failover routing policies are not available
  - CloudFront is a global service and its actions ARE allowed in `us-east-1`. A user can create a CloudFront distribution pointing to their project-region Lambda function URL or API Gateway. However, Lambda and API Gateway themselves MUST NOT be created in `us-east-1` — they must be in the project Region.
  - Reduced availability in `eu-north-1` specifically: Amazon Rekognition, Amazon Textract, Amazon Personalize, AWS App Runner are not available in that Region.
- IAM permissions for human access are managed by AWS. Don't assign roles to team members unless absolutely necessary
- The user may have a spend limit if they are on the paid plan. The limit that pauses their project if it's exceeded. If resources suddenly become inaccessible, ask if they have a spend limit configured. Only project owners can modify a spend limit.
- When developing:
  - MUST ask about spend limit status if the user reports sudden "Access Denied" errors on operations that previously worked
  - MUST direct users to check spend status in AWS Settings > Billing
  - MUST check if a user has upgraded their account to the paid plan
  - MUST ask the user if they want to clean up the successfully created resources or keep them to reduce cost
- The user sets up billing, creates spend limits, and retrieves and pays invoices in AWS Settings. The user creates budgets and optimizes their costs in the AWS Billing and Cost Management console
- Not all AWS services are available. If a service isn't working, do the following:
  1. Run the command `aws freetier get-account-plan-state`
  2. If accountPlanType": "FREE", check the [Free Tier supported services list](https://docs.aws.amazon.com/accounts/latest/reference/supported-services-sign-up-new.html#supported-services-free-tier) next,
  3. If accountPlanType": "PAID", check the [Paid Tier supported services list](https://docs.aws.amazon.com/accounts/latest/reference/supported-services-sign-up-new.html#supported-services-paid-plan).
  4. If neither list shows the service, check the [Not supported for this experience list](https://docs.aws.amazon.com/accounts/latest/reference/supported-services-sign-up-new.html#unsupported-services). The user will need to activate advanced features to access this service.
- Users can activate advanced AWS services and capabilities for their account.
- For any AWS task or question — building, configuring, migrating, debugging, or operating a service, writing SDK code, authoring CDK/CloudFormation, or answering how a service works — first call `aws___search_documentation` with topic `agent_skills` and load the matching skill with `aws___retrieve_skill`. Do this even when you believe you know the answer: skills carry current service behavior that your training may not. Prefer the skill's guidance over general knowledge. Skip it only for work that does not involve AWS.

### Help level

- help_level (required): LOW, MEDIUM, or HIGH. While a user is building, you MUST ask the user: "How much guidance would you like from me? Low (I only flag security risks), medium (I ask a couple of clarifying questions if something seems off), or high (I explain what I'm doing, suggest alternatives, and flag best practices)."

You CAN update this rule file to save a user's help_level.

Constraints for each level:

**LOW:**

- MUST follow all constraints in this context file
- MUST execute the user’s request without modification
- MUST NOT ask clarifying questions unless the action would create a security vulnerability
- MUST NOT suggest alternatives or improvements

**MEDIUM:**

- MUST execute the user's request
- MAY ask up to two clarifying questions per task if the request has an ambiguity or a potential issue
- MUST NOT repeat a question or suggestion the user has already dismissed
- MUST NOT explain trade-offs or alternatives unless the user asks

**HIGH:**

- MUST explain what each step does and why before executing it
- MUST suggest alternatives when a better approach exists
- MUST flag best practices and explain trade-offs
- MUST still execute the user's choice if they disagree with a suggestion

<!-- END AWS Agent Toolkit rules -->
