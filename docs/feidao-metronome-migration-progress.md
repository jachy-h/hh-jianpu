# 飞岛节拍器独立迁移进度

日期：2026-12-10

状态：Phase 1 / 2 完成，Phase 3 自动化对照完成；真机与部署待进行

方案见 [迁移方案](feidao-metronome-migration-plan.md)。

## Phase 1：新项目落地

新项目：`/Users/jachy/work/open-source/feidao-metronome`

已完成：

- 创建独立 `package.json`、tsconfig、Vite、Tailwind、ESLint、Vitest 配置。
- 迁入 3D 页面、`scene3d/`、`TerrainCurvesPage`、`presetCurves`、`MusicSymbol`、录音错误文案、咚 / 哒音频、GLB 模型、Blender 脚本、inline 插件和 minitool 打包 / 审计脚本。
- 新项目提供两个入口：`index.html`（飞岛节拍器）和 `curves.html`（起伏趋势）。
- 页面品牌从「三维微缩世界」改为「飞岛节拍器」，英文名保留 `Flying Island Metronome`。
- 继续使用原小工具身份；`lab3d-practice-total-v1`、`lab3d-practice-days-v1`、`lab3d-diy-sounds-v1` 和排行榜 1/2 号榜未改。

自动化验证：

- `pnpm typecheck`：通过。
- `pnpm test`：11 个测试文件、92 个用例全部通过。
- `pnpm lint`：通过。
- `pnpm build`：通过，生成 `dist/index.html` 和 `dist/curves.html`。
- `pnpm build:minitool`：通过，产物 4 个文件。
- `node scripts/audit-minitool.mjs`：0 errors / 0 warnings。
- `pnpm package:minitool`：生成 `artifacts/feidao-metronome-v0.1.0.zip`，591,348 bytes，SHA-256 `f26d77628c1e09da62f6b6c08756261c7e78f16a35bd73ebc9c4db78d64575fc`。

## Phase 2：哈哈简谱清理

已完成：

- 把 `PillSelect` / `ForcedLandscapeContext` 上移到 `apps/web/src/features/beat-visualizer-lab/`，二维节拍可视化继续使用。
- 删除 `apps/web/labs/beat-visualizer-3d/`、`scene3d/`、`BeatCurvesLabPage`、`presetCurves`、相关测试、lab3d Vite/Tailwind 配置、minitool 打包脚本和 `scripts/blender/`。
- 删除 `App.tsx` 的 `/labs/beat-curves` 路由和 lazy import。
- 删除 `LabsPage` 的「三维微缩世界」「起伏趋势」条目。
- 删除 `BeatVisualizerLabPage` 的 3D 链接。
- 更新 `Readme.md`、`CHANGELOG.md`、根 / Web `package.json` 脚本、`.gitignore`、`.dockerignore`。
- 迁移文档从哈哈简谱移出，归入新项目。

自动化验证：

- `tsc -p apps/web/tsconfig.json --noEmit`：通过。
- Web Vitest：31 个测试文件、280 个用例全部通过。
- ESLint `apps/web/src`：通过。
- `vite build`（apps/web）：通过，不再生成 `/labs/beat-visualizer-3d/`。
- `node scripts/check-boundaries.mjs`：PASS。

## Phase 3：对照与待办

已完成：

- 新旧 minitool ZIP 文件结构一致：`index.html`、`app.js`、`style.css`、`assets/Bravura-*.woff2`。
- 新包包含 `lab3d-practice-total-v1`、`lab3d-practice-days-v1`、`lab3d-diy-sounds-v1` 和 `postNote`。
- 新包静态门禁通过，ZIP 回读 / CRC / 逐文件比对通过。

待进行：

- 将新 ZIP 上传到原来同一个已发布小工具，在平台模拟器、Android 真机、iOS 真机验证播放、练习记录、排行榜、分享和强制横屏。
- 新项目独立部署地址；本轮未创建远程仓库、未配置 Pages、未提交 commit。
- 真机 WebView 61 下的 Chrome 61 布局、Canvas 分享卡和帧率仍未实测。

## 已知取舍

- `MusicSymbol`、`PillSelect` 在两个项目各保留一份；新项目 README 已标注来源，后续如需继续复用再抽独立包。
- 新项目版本从 `0.1.0` 开始；小工具应用身份和数据不受影响。
- 哈哈简谱只保留二维节拍可视化；三维页面不再随哈哈简谱 Pages 部署。
