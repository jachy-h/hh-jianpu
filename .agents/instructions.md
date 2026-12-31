# hh-jianpu 项目指令 (Agent Instructions)

> 本文件是所有 AI Agent 的统一项目指令。
> 无论你是 GitHub Copilot、OpenCode、Qwen Code 还是 Claude Code，都应遵循此文件。

---

## 项目概述

**hh-jianpu** (Add Seven - Numbered Musical Notation) 是一个网页端动态简谱工具，包含：
- **核心库** (`@hh-jianpu/core`): 简谱解析、渲染、播放
- **Web 应用** (`@hh-jianpu/web`): React + Vite + Tailwind CSS

**技术栈**: TypeScript 5.4, React 18, Vite 5.4, Zustand 4.5, Tone.js 15.0.4

---

## Agent 协作协议

本项目使用多 Agent 协作架构，共享资源位于 `.agents/` 目录：

| 资源 | 位置 | 说明 |
|------|------|------|
| 项目指令 | `.agents/instructions.md` | 本文件（单一信源） |
| 技能库 | `.agents/skills/` | 所有 agent 共享的技能 |
| 待办清单 | `TODO.md` | 随手记任务，说"清空 todo"时执行 |
| 经验库 | `.agents/learnings/` | 错误、经验、功能请求 |
| 架构文档 | `.agents/README.md` | 协作架构说明 |

### 每次会话开始时

1. 读取本文件获取项目规范
2. 检查 `TODO.md` 是否有待办事项

### 每次会话结束前

1. 如遇到错误/经验，记录到 `.agents/learnings/`

---

## 构建/测试/开发命令

### Root 命令 (pnpm monorepo)
```bash
pnpm dev          # 启动 web 开发服务器
pnpm build        # 构建 core + web
pnpm build:core   # 仅构建 core
pnpm build:web    # 仅构建 web
pnpm lint         # Lint 所有包
pnpm test         # 单次运行 core 与 Web 回归测试
```

### Core 包命令
```bash
cd packages/core
pnpm test                            # 单次运行所有 core 测试
pnpm test:watch                      # 交互监听模式
pnpm test tokenizer.test.ts          # 运行单个测试文件
pnpm test src/__tests__/parser.test.ts
pnpm test -t "createLayout"          # 按名称匹配测试
pnpm test -- --run                   # 单次运行（非 watch）
```

### Web 包命令
```bash
cd apps/web
pnpm dev    # 启动开发服务器
pnpm build  # 生产构建
pnpm lint   # ESLint 检查
```

---

## 代码风格与约定

### TypeScript

- ✅ **严格模式**: 启用 `strict: true`
- ✅ **显式类型**: 优先使用 `interface` 而非 `type`，除非需要联合类型
- ✅ **命名规范**:
  - 接口: `PascalCase` (如 `Score`, `NoteElement`)
  - 类型别名: `PascalCase` (如 `ViewMode`, `PlaybackStatus`)
  - 函数: `camelCase` (如 `createLayout`, `parseNote`)
  - 常量: `UPPER_SNAKE_CASE` (如 `DEFAULT_LAYOUT_CONFIG`)
- ✅ **只读优先**: 对象属性默认使用 `readonly`
- ✅ **避免 any**: 使用 `unknown` 或具体类型

```typescript
// ✅ 推荐
interface Note {
  readonly pitch: number;
  readonly duration: number;
}

// ❌ 避免
type Note = {
  pitch: any;
  duration: any;
};
```

### React 组件

- ✅ **函数组件**: 使用箭头函数 + `React.FC`
- ✅ **Props 接口**: 每个组件定义清晰的 Props 接口
- ✅ **Hooks 顺序**: 遵循 React 规则（useState → useEffect → 自定义 hooks）
- ✅ **性能优化**: 适时使用 `React.memo`, `useMemo`, `useCallback`
- ✅ **事件处理**: 使用 `handle` 前缀 (如 `handleClick`, `handleChange`)

```typescript
// ✅ 推荐
interface EditorProps {
  value: string;
  onChange: (value: string) => void;
  className?: string;
}

export const Editor: React.FC<EditorProps> = ({ value, onChange, className }) => {
  const handleChange = useCallback((e: React.ChangeEvent<HTMLTextAreaElement>) => {
    onChange(e.target.value);
  }, [onChange]);

  return (
    <textarea value={value} onChange={handleChange} className={className} />
  );
};
```

### 文件组织

- ✅ **单一职责**: 每个文件只导出一个主要功能
- ✅ **索引文件**: 使用 `index.ts` 聚合导出
- ✅ **相对路径**: 核心库使用 `.js` 扩展名以支持 ESM

```typescript
// packages/core/src/parser/index.ts
export { tokenize } from './tokenizer.js';
export { parse } from './parser.js';
export * from './types.js';
```

### 固定文案与配置

- ✅ **集中配置**: 面向用户的固定文案（鼓励语、海报短句、提示语、帮助话术等）和可调参数，统一放在 `apps/web/src/*Config.ts` 或同目录的独立配置文件中，例如 `config.ts`（应用常量）、`practiceConfig.ts`（练习鼓励语）、`practiceQuotes.ts`（练习海报短句）、`analyticsConfig.ts`（站点统计）。
- ✅ **单一信源**: 新增或修改固定文案时只改配置文件，组件通过 import 读取，不在 JSX、事件处理或工具函数里复制同一份文案。
- ✅ **组件保持轻量**: 组件只负责读取配置并渲染，挑选/计算逻辑可以跟配置放在同一文件（如 `practiceEncouragementForCount`、`getPracticeQuote`），方便测试。
- ✅ **例外**: 单个按钮、标签等一次性短文本可以留在组件内；一旦成组出现、需要复用或需要统一调整措辞，就抽到配置文件。

---

## 架构指南

### 核心库架构 (`@hh-jianpu/core`)

**三层解耦设计**:

1. **Parser 层**: 文本 → AST
   - `tokenizer.ts`: 词法分析（文本 → Token 流）
   - `parser.ts`: 语法分析（Token 流 → AST）
   - 返回 `ParseResult<Score>`，包含 `data` 和 `errors`

2. **Renderer 层**: AST → 布局信息
   - `layout.ts`: 计算 SVG 坐标、分行、分小节
   - 不直接渲染 DOM，只计算数据

3. **Player 层**: AST → 音频播放
   - `scheduler.ts`: 计算音符时间线
   - `synth.ts`: Tone.js 封装，音频合成

**关键约定**:
- Parser 不依赖 Renderer/Player
- Renderer 不依赖 Player
- 所有核心逻辑纯函数，无副作用

```typescript
// ✅ 推荐 - 纯函数
export function createLayout(score: Score, config?: Partial<LayoutConfig>): ScoreLayout {
  // 只计算，不修改输入
}

// ❌ 避免 - 副作用
export function createLayout(score: Score): void {
  document.getElementById('score').innerHTML = '...'; // ❌
}
```

### Web 应用架构 (`@hh-jianpu/web`)

**组件层级**:
```
App
├── AppLayout (顶部栏 + 主内容)
│   ├── HelpModal (帮助文档)
│   └── ResizablePanels (可拖动布局)
│       ├── Editor (简谱编辑器)
│       └── ScoreView (SVG 曲谱渲染)
│           ├── MeasureView (小节)
│           └── NoteView (音符)
└── PlayerBar (播放控制栏)
```

**状态管理 (Zustand)**:
- 单一 store: `useStore`
- 状态分类: 
  - 源码: `source`, `score`, `parseErrors`
  - 模式: `mode` (edit/play)
  - 播放: `playbackStatus`, `currentNoteIndex`, `tempo`
  - UI: `isLoading`
- 防抖: 编辑器输入使用 300ms debounce

```typescript
// ✅ 推荐 - 从 store 获取最小必要状态
const { score, currentNoteIndex } = useStore();

// ❌ 避免 - 获取整个 store
const store = useStore();
```

---

## 简谱解析规则

### 支持的语法

| 符号 | 含义 | 示例 | 实现位置 |
|------|------|------|----------|
| `1-7` | 音符 do-si | `1 3 5` | `tokenizer.ts` TOKEN.NOTE |
| `0` | 休止符 | `1 0 5` | `tokenizer.ts` TOKEN.REST |
| `-` | 延长线 | `1 - -` | `tokenizer.ts` TOKEN.TIE |
| `/` | 减时线 | `1/ 2/` | `tokenizer.ts` TOKEN.UNDERLINE |
| `'` | 高八度 | `1'` | `tokenizer.ts` TOKEN.OCTAVE_UP |
| `.` | 低八度 | `1.` | `tokenizer.ts` TOKEN.OCTAVE_DOWN |
| `#` | 升半音 | `#4` | `tokenizer.ts` TOKEN.SHARP |
| `b` | 降半音 | `b7` | `tokenizer.ts` TOKEN.FLAT |
| `\|` | 小节线 | `1 2 3 \| 4 5 6` | `tokenizer.ts` TOKEN.BARLINE |

### 解析优先级

1. **元信息** (标题、作曲、拍号、速度、调号)
2. **音符前缀** (#, b)
3. **音符主体** (1-7, 0)
4. **音符后缀** (', ., _)
5. **延长线** (-)

**注意事项**:
- `.` 在音符后是低八度，在其他位置忽略（避免与附点混淆）
- `/` 可连续使用 (1/ = 0.5拍, 1// = 0.25拍)
- `-` 每个延长 1 拍

---

## 测试约定

### 自动化质量门禁

- 根目录 `pnpm lint`、`pnpm build:core`、`pnpm test`、`pnpm build:web` 必须通过。版本分支或标签触发发布构建；完整质量检查可通过 `.github/workflows/quality.yml` 手动运行。
- ESLint flat config 统一检查 TypeScript、React Hooks 和刷新边界。
- Web 回归覆盖文档保存隔离、失败恢复和备份导入；播放器音频和布局还需浏览器验收。主站验收桌面窗口，M 站验收手机窗口。

### 单元测试 (Vitest)

- ✅ **文件命名**: `*.test.ts` (与源文件同目录或 `__tests__/`)
- ✅ **测试结构**: Arrange → Act → Assert
- ✅ **描述清晰**: 使用完整句子描述测试意图

```typescript
// ✅ 推荐
describe('createLayout', () => {
  it('should calculate correct dimensions for a single measure', () => {
    const score: Score = { /* ... */ };
    const layout = createLayout(score);
    expect(layout.width).toBe(800);
    expect(layout.height).toBeGreaterThan(0);
  });
});

// ❌ 避免 - 模糊的描述
it('works', () => { /* ... */ });
```

### 覆盖目标

- Parser: 测试各种语法组合
- Renderer: 测试布局计算准确性
- Player: 测试时间调度和频率计算

---

## 性能优化

### 必须遵守

1. **防抖编辑器**: 300ms debounce
2. **懒加载 Tone.js**: 动态 import
3. **React.memo**: 大型列表组件
4. **useMemo**: 昂贵的计算（如 layout）
5. **useCallback**: 传递给子组件的函数

```typescript
const layout = useMemo(() => createLayout(score, config), [score, config]);
const handleChange = useCallback((value: string) => setSource(value), [setSource]);
```

---

## 样式规范

### 主站与 M 站

主站以桌面端为目标，新增或修改界面只需适配和验收桌面布局。手机界面在独立 M 站（`/m/`，源码位于 `apps/web/src/m/`）开发与验收。 主站避免新增手机专用组件、交互分支和断点。移动入口映射参见 [M 站文档](../docs/m-site.md)。

### Tailwind CSS

- ✅ **语义化类名**: 使用项目自定义颜色
  - `text-ink`: 主文本色
  - `text-played`: 次要文本色
  - `text-highlight`: 高亮色
  - `text-error`: 错误色
  - `border-barline`: 分隔线色
  - `bg-paper`: 背景色

- ✅ **布局**: 主站按桌面窗口与容器宽度排版。M 站按手机尺寸设计。
- ✅ **避免内联样式**: 优先使用 Tailwind 类名

---

## 错误处理

### Parser 错误

- ✅ 返回 `ParseResult<T>` 结构
- ✅ 错误包含位置信息 (line, column)
- ✅ 继续解析，收集所有错误

```typescript
interface ParseError {
  message: string;
  position: { line: number; column?: number };
}

interface ParseResult<T> {
  data: T | null;
  errors: ParseError[];
}
```

### 音频错误

- ✅ 捕获 Tone.js 初始化失败
- ✅ 提供友好的错误提示
- ✅ 禁用播放按钮

---

## 文档规范

- ✅ **JSDoc**: 公共 API 必须有完整注释
- ✅ **中文注释**: 项目内部使用中文
- ✅ **分隔符**: 使用 `// ===` 分隔大段落

```typescript
/**
 * 计算曲谱布局
 *
 * @param score - 解析后的曲谱 AST
 * @param config - 布局配置（可选）
 * @returns 包含坐标信息的布局对象
 */
export function createLayout(score: Score, config?: Partial<LayoutConfig>): ScoreLayout {
  // 实现...
}
```

---

## 帮助文档更新

**每次大功能变更后**，需要检查简谱语法规则是否有变更：

- ✅ **检查范围**: Parser、Renderer、Player 的语法支持
- ✅ **如有变更**: 更新帮助文档（`/help` 页面）和 `docs/user-guide/notation-syntax.md`
- ✅ **示例**: 新增装饰音、新符号、播放控制等语法扩展
- ✅ **AI Prompt**: 同步检查 `apps/web/public/prompts/hh-jianpu-transcribe.md`，确保顶栏「复制 Prompt（BETA）」给出的规则与当前解析器一致；示例需能通过 `parse(source)` 且无诊断

**触发场景**:
- 新增简谱符号（如连音线、装饰音记号）
- 修改解析规则（如延长线时长、减时线计算）
- 新增播放控制（如反复记号、速度变化）
- 新增/移除元信息字段、歌词或双声部规则

---

## 提交规范

AI 创建的 Git 提交必须使用中文撰写标题描述和正文，保留 Conventional Commits 类型、作用域及必要的技术标识符。

遵循 Conventional Commits:

- `feat:` 新功能
- `fix:` Bug 修复
- `docs:` 文档更新
- `style:` 代码格式（不影响功能）
- `refactor:` 重构
- `test:` 测试相关
- `chore:` 构建/工具链

---

## 版本发布

用户提出「发布新版本 / 发版 / release」时，**唯一入口**是根目录的发布命令：

```bash
pnpm release [patch|minor|major|X.Y.Z] [--yes] [--issue=N]
```

- 该命令对应 `scripts/release.sh`，会依次完成：确认版本号 → 工作区有改动时询问是否先提交 → 更新版本文件与 CHANGELOG → 质量门禁 → 构建 → 提交、创建版本分支并推送 `origin`。
- **默认按 patch 递增**：新增需求、功能、修复等常规改动，规划文档（`docs/vX.Y.Z-plan.md`）和发布版本都默认使用 patch 版本（如 `0.51.1` → `0.51.2`），不要因为“新增需求”或功能较多自行升级 minor。执行 `pnpm release` 不传版本类型时默认就是 `patch`。
- **minor / major 仅在用户明确指定时使用**：只有用户明确说明本次使用 `minor` / `major`（或直接指定目标版本号）时才提升 minor / major；未指定时一律按 patch 规划与发布。
- **发布版本跟随文档版本，可以跳版本**：版本号以 `docs/` 中最高版本号的 `docs/vX.Y.Z-*.md` 文档为准，不能低于该版本。例如文档已到 `v0.28.6`、当前包版本为 `0.28.3` 时执行 `patch` 发布，目标应为 `0.28.6` 而不是 `0.28.3`；只有在文档版本不高于当前版本时，才按 `patch` / `minor` / `major` 正常递增。显式指定 `X.Y.Z` 时也不得低于最高文档版本。
- **禁止**手工修改版本号、手工创建版本分支或手工推送来绕过该命令；需要调整发布流程时修改 `scripts/release.sh`，并同步更新本节与 `.agents/skills/release/SKILL.md`。
- `scripts/release.ts` 是已废弃的旧流程，不要再使用或扩展。
- `--yes` 仅用于自动化 / CI；人工发布不要加，保留版本号和提交确认。

---

## Supabase 操作

- 需要操作 Supabase（迁移、RPC、表结构、测试 SQL、Edge Function 等）时，**直接使用 supabase CLI 帮用户完成**，例如 `supabase db query --remote --file <path> --yes`、`supabase migration list --remote`、`supabase functions deploy ...`；不要只给出手动 Dashboard / SQL Editor 步骤让用户代为执行。
- 当前仓库已关联生产项目 `hhjianpu (aplmbczsugxfgjtczltv)`。远端 migration 历史为空时不要直接 `supabase db push`（会重跑历史迁移）；按顺序用 `db query --remote --file` 执行待应用单个迁移，并对生产有风险的操作先说明将要执行的命令与影响。
- SQL 测试脚本以事务包裹并 `rollback`，可用 `supabase db query --remote --yes --file supabase/tests/<name>.sql` 执行，执行后核对无测试数据残留。

## 通用 UI 组件

### Tooltip（全局统一悬浮提示）

```tsx
<Tooltip content="保存到分类" placement="top">
  <button type="button">保存</button>
</Tooltip>
```

**主要 props**: `content`(必填), `placement`(top/bottom/left/right，默认 top), `tone`(default/light，默认 default), `trigger`(hover/click，默认 hover), `disabled`

- 气泡通过 Portal 挂到最近的弹窗根节点或 `document.body`，不会被列表行等 `overflow-hidden` 容器裁切；定位、翻转、避让与箭头统一由 `@floating-ui/react-dom` 处理。
- 直接用 `Tooltip` 包裹交互按钮、图标或截断文本；不要再写原生 `title` 提示（表单原生校验输入除外）。
- `ButtonTip`、`TextTip` 保留为兼容适配层，内部同样走 `Tooltip`；新代码优先使用 `Tooltip`。

### ButtonTip（带悬浮提示的按钮，兼容保留）

```tsx
<ButtonTip tipContent="播放音乐" onClick={handlePlay} variant="primary">播放</ButtonTip>
```

**主要 props**: `tipContent`(必填), `position`(默认 bottom), `variant`(primary/secondary/ghost/danger/nude), `size`(sm/md/lg)

### TextTip（悬浮提示文本，兼容保留）

```tsx
<TextTip tipContent="每 30 秒自动保存" color="text-success">已自动保存</TextTip>
```

---

## 禁止事项

❌ **绝对禁止**:
1. 使用 `any` 类型（除非确实需要）
2. 修改 Props（React 不可变原则）
3. 在循环中使用 Hooks
4. 内联定义大型对象/函数（影响性能）
5. 直接操作 DOM（使用 React ref）
6. 同步阻塞操作（如 alert）

---

## 项目特定规则

### 音频相关
- Tone.js 必须异步初始化
- 播放前检查 `Tone.context.state`
- 清理时调用 `Tone.Transport.stop()`

### 布局相关
- 谱面排版按各入口的可用宽度和现有排版规则处理
- SVG 坐标从左上角开始
- 音符 Y 坐标居中对齐

### 状态管理
- 编辑器防抖 300ms
- 示例加载使用 `setSourceImmediate`（无防抖）
- 模式切换时停止播放

---

## 工作流触发

| 触发词 | 工作流 | 参考 |
|--------|--------|------|
| `bug:` | 验证 → 修复 → 回归 | `.agents/skills/bug-fix/SKILL.md` |
| `feedback:` | 理解 → 评估 → 实施 → 验证 | `.agents/skills/user-feedback/SKILL.md` |
| `检查 PR` / `合并 #N` | 读 open PR → 给合并建议 → 用户确认后 rebase 合并并删除源分支 | `.agents/skills/pr-review/SKILL.md` |

---

**项目版本**: v0.7.1

**最后更新**: 2026年10月26日
**维护者**: Jachy
