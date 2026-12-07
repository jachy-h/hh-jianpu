# 🎵 hh-jianpu

**哈哈简谱 — 网页端动态简谱工具**

网页简谱编辑和练习工具：粘贴简谱文本 → 实时预览 → 播放并高亮跟踪。支持曲谱库、本地保存、目录备份与选段循环练习，以及云识谱和本地容器识谱两条图片转写路径。

[![License](https://img.shields.io/badge/license-MIT-blue)]()

---

## ✨ 功能

- 📝 **简谱文本输入**，实时预览渲染
- 💾 **保存与备份**，浏览器保存和目录备份分别报告状态，支持 JSON 备份导入导出
- 🗂️ **曲谱管理**，搜索、复制与重命名
- 🔁 **选段练习**，按小节闭区间设置 A/B 循环
- 📖 **在线帮助文档**，点击「帮助」按钮查看完整编写说明
- 🔧 **可拖动分隔线**，自由调整编辑器和预览面板宽度
- ▶️ **播放旋律**，音符逐个高亮跟踪
- 🎹 **上下双声部**，显式上下行联谱、拍点对齐、同步播放与独立静音（v0.7.1；每声部单音）
- 🎤 **歌词支持**，在简谱下方显示歌词并高亮跟踪
- 🎚️ **播放速度调节**（BPM 40-240）
- 📱 **响应式布局**，桌面/平板/移动端适配
- 🎼 **内置示例曲谱**（小星星、生日快乐、欢乐颂等，部分含歌词）
- 🥁 **节拍可视化实验室**，2D 图形对照（`#/labs/beat-visualizer`）、三维微缩世界（`/labs/beat-visualizer-3d/`，新标签打开）与五种起伏预设的趋势曲线页（`#/labs/beat-curves`）
- 🖼️ **图片识谱**，云识谱复制 Prompt 交给 AI，本地识谱用 Docker 容器在本机运行
- 🔧 **TypeScript 全栈**，类型安全

---

## 🚀 快速开始

### 安装依赖

```bash
pnpm install
```

### 启动开发服务器

在仓库根目录执行：

```bash
pnpm dev           # Web：http://127.0.0.1:4000
pnpm dev:minitool  # H5：http://127.0.0.1:4001
```

需要同时开发两端时，使用 `pnpm dev:all`，只启动一组共享模块监听。也可用 `pnpm dev:web` 单独启动 Web。

启动会先输出三阶段共享模块构建进度，再启动 Vite；项目不锁定 pnpm 版本，直接使用本机已安装的 pnpm，不在启动时自动切换版本或安装依赖。首次使用或依赖变化后先执行 `pnpm install`。终端保持运行，按 `Ctrl+C` 停止本次服务和监听。

默认端口被占用时，先停止原有服务，或指定 `pnpm dev --port 4200` / `pnpm dev:minitool --port 4201`；不会静默切换端口。端口默认值定义在各自的 `vite.config.ts`。

### 生产构建

```bash
pnpm build
```

### 图片识谱

实验室的「图片识谱」页提供两种方式：

- **云识谱（推荐）**：复制页面上的 AI 转写 Prompt，连同简谱截图发给支持图片的模型，再把源码粘回编辑器。无需安装，识别能力随模型升级。本地识谱只是 AI 发展过程中的过渡产品；在 AI 能力更强的明天，会完全推荐云识谱。
- **本地识谱（过渡方案）**：用 Docker 在本机启动识谱容器，图片只在本机处理，可离线使用。

```bash
pnpm recognition:up     # 构建并启动 127.0.0.1:4310
pnpm recognition:logs   # 查看日志
pnpm recognition:down   # 停止
```

线上页面可直接连接本机容器。部署到其他域名时，用 `JIANPU_RECOGNITION_ALLOWED_ORIGINS` 放行页面来源。容器构建、CORS 和手动安装说明见[识谱服务说明](apps/web/server/recognition/README.md)。

### Windows 客户端开发

- `pnpm dev:desktop` 启动本地桌面调试窗口，使用独立的 4002 端口。
- `pnpm release:desktop <版本号>` 构建、验签并发布 Windows x64 预览版到 Gitee。加上 `--build-only` 可在本机生成签名制品。

构建环境、签名配置和原型验收步骤见[桌面客户端说明](apps/desktop/README.md)。

### 自动部署

只有推送 `v*` 版本标签才会触发 GitHub Actions：依次运行 lint、共享包构建、测试、模块边界检查、Web 构建，并部署到 GitHub Pages。普通提交、PR 和手动操作都不会触发。客户端不在 Actions 中构建，需要时使用 `pnpm build:desktop` 在本机构建。

---

## 📖 简谱格式

```
标题: 小星星
调号: C
拍号: 4/4
速度: 120

1 1 5 5 | 6 6 5 - | 4 4 3 3 | 2 2 1 - |
```

### 符号说明

| 符号 | 含义 | 示例 |
|------|------|------|
| `1-7` | 基本音符 do-si | `1 3 5` |
| `0` | 休止符 | `1 0 5 -` |
| `-` | 延长前一音 | `5 - - -` |
| `\|` | 小节线 | `1 2 3 4 \| 5 6 7 1'` |
| `'` | 高八度 | `1'`（高音 do）|
| `,` 后缀（兼容 `.` 前缀） | 低八度 | `7,`（低音 si）|
| `/` | 减时线（每个减半，可叠加） | `1/` (半拍) `1//` (1/4拍) |
| `_` | 歌词占位符（C行中跳过音符） | `C 星 _ _ 光` |
| `#` | 升半音 | `#4` |
| `b` | 降半音 | `b7` |

**💡 需要详细说明？** 点击应用内的「❓ 帮助」按钮查看完整编写说明，或阅读 [docs/user-guide/notation-syntax.md](docs/user-guide/notation-syntax.md)

---

## 📁 项目结构

```
hh-jianpu/
├── packages/
│   └── core/              # @hh-jianpu/core 核心库
│       ├── parser/        # 简谱文本解析器
│       ├── renderer/      # SVG 布局计算
│       ├── player/        # 音频播放与调度
│       └── types/         # TypeScript 类型定义
│
├── apps/
│   └── web/               # Web 应用（React + Vite）
│       ├── components/    # React 组件
│       │   ├── Editor/    # 简谱编辑器
│       │   ├── ScoreView/ # SVG 曲谱渲染
│       │   ├── Player/    # 播放控制栏
│       │   ├── HelpModal/ # 帮助文档弹窗
│       │   ├── Settings/  # 设置面板（v0.2.0 新增）
│       │   ├── ImageImport/  # 图片识别（v0.2.0 新增）
│       │   └── ResizablePanels/  # 可拖动分隔线
│       ├── services/      # 服务层
│       │   └── ocr/       # 图片识别服务（v0.2.0 新增）
│       ├── store/         # Zustand 状态管理
│       └── examples/      # 示例曲谱
│
└── docs/
    ├── production/        # 产品设计文档
    ├── architecture/      # 技术架构文档
    ├── development/       # 开发计划
    ├── testing/           # 测试报告
    └── user-guide/        # 用户指南
        └── notation-syntax.md  # 简谱编写说明
```

---

## 🧪 测试

### 运行质量检查

```bash
pnpm lint
pnpm build:core
pnpm test
pnpm build:web
```

`pnpm test` 单次运行 core 与 Web 回归测试；core 监听模式使用 `pnpm --filter @hh-jianpu/core test:watch`。PR 自动执行这些检查。Web 测试覆盖文档切换竞态、存储失败、恢复草稿与备份导入。

实施及验收记录见 [v0.7.0 进度](docs/v0.7.0-progress.md)。

---

## 📚 文档

### 用户指南
- [简谱源码编写说明](docs/user-guide/notation-syntax.md) — 完整语法规则和示例

### 产品设计
- [用户需求分析](docs/production/01-user-requirements.md)
- [产品原型设计](docs/production/02-product-design.md)

### 技术架构
- [技术架构设计](docs/architecture/01-technical-architecture.md)

### 测试报告
- [功能测试报告](docs/testing/test-report.md)
- [单元测试报告](docs/testing/unit-test-report.md)
- [最终交付报告](docs/testing/final-report.md)

---

## 🛠️ 技术栈

| 层级 | 技术 |
|------|------|
| 语言 | TypeScript 5.4 |
| 构建 | Vite 5.4 |
| 前端框架 | React 18 |
| 状态管理 | Zustand 4.5 |
| 音频合成 | Tone.js 15.0 |
| 样式 | Tailwind CSS 3.4 |
| 包管理 | pnpm + monorepo |
| 测试 | Vitest 2.1 |

---

## 🎯 开发路线

### ✅ v0.2.0 (Current) — AI 增强
- ✅ 图片识别转简谱（LLM 多模态 API）
- ✅ 歌词支持（显示与高亮跟踪）
- ✅ 波音、倚音、连音线等装饰音
- ✅ 节拍验证

### ✅ v0.1.0 — MVP
- ✅ 简谱解析与渲染
- ✅ 播放与高亮跟踪
- ✅ 速度调节
- ✅ 示例曲谱
- ✅ 响应式布局

### 🚧 v0.3.0 — 编辑体验
- [x] 集成 CodeMirror 语法高亮
- [x] 本地存储（localStorage）
- [ ] 改进错误提示
- [ ] 循环播放选段

### 📅 v0.4.0 — 导出与分享
- [ ] 导出图片/PDF
- [ ] 变调功能
- [ ] 分享链接

---

## 🤝 贡献

欢迎提交 Issue 和 Pull Request！

---

## 📄 License

MIT

---

**Made with ❤️ for music learners**
