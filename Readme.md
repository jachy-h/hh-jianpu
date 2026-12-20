# 🎵 hh-jianpu

**哈哈简谱 — 网页端动态简谱工具**

网页简谱编辑和练习工具。粘贴简谱文本后即可预览、播放和跟谱。支持曲谱库、本地保存、目录备份、选段循环、录音评分和浏览器内图片识谱。

[![License](https://img.shields.io/badge/license-MIT-blue)]()

---

## ✨ 功能

- 📝 **简谱文本输入**，实时预览渲染
- 💾 **保存与备份**，浏览器保存和本地文件夹备份分别报告状态，支持 JSON 备份导入导出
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
- 🥁 **节拍可视化实验室**，2D 图形对照（`#/labs/beat-visualizer`）；独立三维飞岛节拍器已迁到单独项目 `feidao-metronome`
- 🖼️ **图片识谱**，在浏览器内处理截图。先预览或试听旋律，再审阅歌词
- 🔧 **TypeScript 全栈**，类型安全

---

## 🚀 快速开始

日常质量检查覆盖 PR 和主分支提交。版本分支部署使用独立工作流。[质量检查](.github/workflows/quality.yml)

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

实验室的「图片识谱」页完全在浏览器内识别：粘贴或拖入简谱截图后自动转写，图片不上传，可离线重复使用。模型在首次识别时加载并缓存，约 25 MB。

识谱引擎是独立包 [`packages/omr`](packages/omr/README.md)，同一份代码也供离线评测使用。编辑器顶栏的「识图」入口走同一套浏览器识别。

### 自动部署

只有推送 `vx.y.z` 格式的版本分支（例如 `v0.28.2`）才会触发 GitHub Actions：依次运行 lint、共享包构建、测试、模块边界检查、Web 构建，并部署到 GitHub Pages。普通提交、PR、标签和手动操作都不会触发。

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

## 开发与验证

当前功能和使用方法见[入门指南](docs/user-guide/getting-started.md)。将版本和功能记录写入 [CHANGELOG](CHANGELOG.md)，持续更新[改进进度](docs/v0.27.0-progress.md)与 [TODO](TODO.md)。

本地质量检查使用 `pnpm lint`、`pnpm build`、`pnpm check:boundaries`、`pnpm test` 和 `pnpm audit:minitool`。浏览器和数据库测试可在隔离环境运行。[质量验证说明](docs/testing/quality-checks.md)

---

## 🤝 贡献

欢迎提交 Issue 和 Pull Request！

---

## 📄 License

MIT

---

**Made with ❤️ for music learners**
