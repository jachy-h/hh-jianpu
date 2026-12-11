# 飞岛节拍器独立迁移方案

日期：2026-12-10

状态：已执行，Phase 1 / 2 完成，Phase 3 自动化对照完成；真机与部署待进行

目标目录：`/Users/jachy/work/open-source/feidao-metronome`

一句话：把三维飞岛节拍器和与它共用同一套地形算法的「起伏趋势」实验室迁到独立项目；哈哈简谱保留 2D 节拍可视化，移除 3D / 曲线入口、构建脚本和相关代码。

## 一、已确认的决策

1. **一起迁移**：3D 飞岛节拍器和「起伏趋势」实验室一起搬；两者共用 `heightForPreset` / `NOISE_PRESETS`，分开会在哈哈简谱留下重复算法。
2. **新目录名**：`/Users/jachy/work/open-source/feidao-metronome`。
3. **小工具身份**：继续使用现在已发布的小工具，不新建应用；容器 Storage、排行榜和用户练习记录保留。
4. **哈哈简谱处理**：移除 3D / 曲线入口、构建脚本和相关代码，只保留 2D 节拍可视化。

## 二、迁移范围

### 搬到新项目

| 内容 | 原位置 | 说明 |
| --- | --- | --- |
| 独立 3D 页面 | `apps/web/labs/beat-visualizer-3d/` | HTML、入口、启动屏、强制横屏 CSS、Chrome 61 运行时补丁 |
| 3D 场景 | `apps/web/src/features/beat-visualizer-lab/scene3d/` | 节拍引擎、场景、平台、模型、练习记录、排行榜、分享卡等 |
| 起伏趋势页 | `apps/web/src/pages/BeatCurvesLabPage.tsx` + `beat-curves.css` | 改为新项目第二个入口 `curves.html` |
| 曲线逻辑 | `apps/web/src/features/beat-visualizer-lab/presetCurves.ts` | 与 3D 路径共用噪声算法 |
| 相关测试 | 9 个测试文件 | `beat-visualizer-3d`、`camera-*`、`diy-*`、`practice-*`、`preset-curves` |
| 音符符号组件 | `apps/web/src/components/MusicSymbol/` | 复制一份，含 Bravura 字体与 OFL 许可证；哈哈简谱保留原组件 |
| 录音错误文案 | `apps/web/src/services/recording.ts` 的 `describeMicrophoneError` | 新项目内联或复制成小 `recording.ts`；哈哈简谱保留原文件 |
| 咚 / 哒 音频 | `apps/web/public/audio/{dong.wav,da.wav,咚.m4a,哒.m4a}` | 仅 3D 页使用 |
| Blender 模型生成 | `scripts/blender/` | 飞岛 GLB 的未来生成入口 |
| minitool 打包 | `scripts/package-lab3d-minitool.mjs` | 适配新目录和包名 |
| 构建插件 | `apps/web/vite-plugin-glb-inline.ts`、`vite-plugin-audio-inline.ts` | 复制到新项目；哈哈简谱主应用仍保留原插件 |
| 构建配置 | `vite.lab-3d.config.ts`、`vite.lab-3d-minitool.config.ts`、`tailwind.lab.config.js` | 改为新项目 `vite.config.ts`、`vite.minitool.config.ts`、`tailwind.config.js` |
| 文档 | `scene3d/README.md`、`docs/v0.11.0-lab3d-profile-*`、CHANGELOG 条目 | 迁到新项目并更新路径 |

### 留在哈哈简谱

- `apps/web/src/features/beat-visualizer-lab/BeatVisualizer2D.tsx`：2D 节拍可视化保留。
- `apps/web/src/components/MusicSymbol/`：`/labs/music-symbol` 仍在使用。
- `apps/web/src/services/recording.ts`：主应用录音仍在使用。
- `apps/web/vite-plugin-glb-inline.ts`、`vite-plugin-audio-inline.ts`：主应用构建仍在使用。
- `apps/web/public/audio/piano/`、`feedback/`：曲谱播放与反馈仍在使用。
- `LabsPage` 的「节拍可视化」条目。

### 需要先处理的小耦合

`BeatVisualizer2D` 目前从 `scene3d/PillSelect` 引入下拉框，而 `PillSelect` 依赖 `scene3d/ForcedLandscapeContext`。迁移前把这两个文件上移到 `apps/web/src/features/beat-visualizer-lab/`：

- `PillSelect.tsx`
- `ForcedLandscapeContext.ts`（2D 页面不提供 Provider，默认 false）

然后更新 `BeatVisualizer2D` 的 import。3D 项目使用自己的副本，不依赖哈哈简谱。

### 哈哈简谱删除清单

- `apps/web/labs/beat-visualizer-3d/`
- `apps/web/src/features/beat-visualizer-lab/scene3d/`
- `apps/web/src/pages/BeatCurvesLabPage.tsx`
- `apps/web/src/pages/beat-curves.css`
- `apps/web/src/features/beat-visualizer-lab/presetCurves.ts`
- 已迁移的 9 个测试文件
- `apps/web/vite.lab-3d.config.ts`
- `apps/web/vite.lab-3d-minitool.config.ts`
- `apps/web/tailwind.lab.config.js`
- `scripts/package-lab3d-minitool.mjs`
- `scripts/blender/`
- 根 `package.json` 的 `build:lab-3d`、`build:lab-3d-minitool`、`package:lab-3d`
- `apps/web/package.json` 的 `build:lab-3d`、`build:lab-3d-minitool`，以及 `build` / `build:desktop` 里的第二次 lab3d 构建
- `LabsPage` 的「三维微缩世界」「起伏趋势」条目
- `App.tsx` 的 `/labs/beat-curves` 路由和 lazy import
- `BeatVisualizerLabPage` 的「前往三维微缩世界」链接
- `Readme.md` 中 3D / 曲线的介绍
- `docs/v0.11.0-lab3d-profile-*`（迁到新项目）
- `CHANGELOG.md` 中本次「我的」功能条目（迁到新项目）

## 三、新项目结构

```text
feidao-metronome/
├── package.json
├── pnpm-lock.yaml
├── tsconfig.json
├── eslint.config.mjs
├── vite.config.ts                 # 独立页面：节拍器 + 起伏趋势
├── vite.minitool.config.ts        # 小工具离线构建
├── tailwind.config.js
├── postcss.config.js
├── index.html                     # 飞岛节拍器
├── curves.html                    # 起伏趋势
├── src/
│   ├── main.tsx
│   ├── curves-main.tsx
│   ├── StandaloneBeatVisualizer3D.tsx
│   ├── TerrainCurvesPage.tsx
│   ├── scene3d/                   # 原 scene3d 整体迁移
│   ├── components/MusicSymbol/    # 复制，含 Bravura 字体与许可证
│   ├── services/recording.ts
│   ├── legacyRuntime.ts
│   ├── lab.css
│   └── terrain-curves.css
├── scripts/
│   ├── blender/
│   ├── package-minitool.mjs
│   └── audit-minitool.mjs
├── tests/
│   ├── beat-visualizer-3d.test.ts
│   ├── camera-debug.test.ts
│   ├── camera-tuning.test.ts
│   ├── diy-audio.test.ts
│   ├── diy-sound-storage.test.ts
│   ├── practice-history.test.ts
│   ├── practice-history-heatmap.test.tsx
│   ├── practice-leaderboard.test.ts
│   ├── preset-curves.test.ts
│   └── music-symbol.test.tsx（可选复制）
├── assets/audio/{dong.wav,da.wav,咚.m4a,哒.m4a}
├── docs/
├── README.md
└── CHANGELOG.md
```

新项目脚本：

```bash
pnpm dev
pnpm build              # 独立页面：index.html + curves.html
pnpm build:minitool     # 小工具离线包
pnpm package:minitool   # ZIP + 校验摘要
pnpm test
pnpm lint
pnpm typecheck
```

## 四、兼容与品牌

- **小工具身份不变**：上传新 ZIP 时选择现在同一个已发布小工具。以下数据键和榜位保持不变：
  - `lab3d-practice-total-v1`
  - `lab3d-practice-days-v1`
  - DIY 音效 collection `lab3d-diy-sounds-v1`
  - 排行榜 1 号「累计总拍数」、2 号「单次练习」
- **页面品牌**：新项目标题建议从「三维微缩世界 · 飞岛节拍器」改为「飞岛节拍器」，保留英文 `Flying Island Metronome`；启动屏同步。
- **版本号**：新项目从 `0.1.0` 开始，页面角标显示新版本；ZIP 名从 `hh-jianpu-beat-visualizer-3d-vX` 改为 `feidao-metronome-vX`。小工具平台的身份与数据不受 ZIP 文件名影响。
- **分享**：`postNote` 标题/正文已经是「飞岛节拍器」，不需要改。
- **许可**：`MusicSymbol/LICENSE-Bravura.txt` 随字体一起复制；新项目 README 注明来源。

## 五、执行顺序

### Phase 1：新项目落地（不改哈哈简谱）

1. 创建 `feidao-metronome` 目录、`package.json`、tsconfig、Vite/Tailwind/ESLint 配置。
2. 复制 3D 页面、scene3d、起伏趋势、MusicSymbol、音频、模型、Blender 脚本、插件、测试。
3. 调整 import 路径、`package.json` 版本、`index.html` / 启动屏品牌、`curves.html` 入口。
4. 用 `npx pnpm@9.15.9 install` 安装依赖，跑 `typecheck`、`test`、`build`、`build:minitool`、`package:minitool`。
5. 对新 ZIP 跑 `auditMinitool`，确认 0 errors / 0 warnings。

### Phase 2：哈哈简谱清理

1. 先把 `PillSelect` / `ForcedLandscapeContext` 上移，更新 2D 页面 import。
2. 删除迁移清单中的文件、路由、入口、脚本和 CHANGELOG 条目。
3. 更新 `Readme.md`、`LabsPage`、`BeatVisualizerLabPage`。
4. 跑 `tsc`、`lint`、`test`、`check:boundaries`、`build`，确认 2D 页面和主应用正常。

### Phase 3：对照验收

- 新旧 minitool ZIP 的 `index.html`、`app.js`、`style.css` 结构一致；小工具静态门禁通过。
- 新项目独立页面可打开节拍器和曲线页；哈哈简谱不再生成 `/labs/beat-visualizer-3d/`。
- 真机 / 浏览器验收：播放、练习记录、排行榜、分享、强制横屏、Chrome 61 降级。
- 不提交 git commit，除非用户明确要求。

## 六、风险与待确认

1. **源码重复**：`MusicSymbol` 和 `PillSelect` 会在两个仓库各有一份。建议先复制、在 README 标注来源；后续如果继续复用，再抽成独立包。
2. **独立部署**：哈哈简谱移除 3D 构建后，`/labs/beat-visualizer-3d/` 不再随 Pages 部署。新项目需要自己的部署地址；本轮先做本地构建和 minitool ZIP，不擅自创建远程仓库。
3. **小工具上传**：必须继续上传到同一个已发布小工具，否则 Storage 和排行榜会换新应用、旧数据不跟随。
4. **版本号**：新项目从 `0.1.0` 开始；如果希望延续现有版本号，需要在执行前改。
5. **依赖安装**：新项目需要重新安装依赖；当前 shell 没有全局 pnpm，计划用 `npx pnpm@9.15.9`，不修改全局环境。
6. **并行改动**：哈哈简谱当前有未提交的 v0.10.0 移动端改动和并行的识谱方案文档，迁移只触碰本方案列出的文件。

## 七、确认

确认后按 Phase 1 → Phase 2 → Phase 3 执行；Phase 1 完成会先给出新项目构建和测试结果，再进入哈哈简谱删除。
