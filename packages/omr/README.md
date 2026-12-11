# @hh-jianpu/omr

浏览器内的简谱图片识别。包含 jpeditor 的位图 OMR 主链（连通域、分行、数字、八度点、减时线、小节线、弧线、歌词），以及独立的 OpenCV 风格几何复核（数字模板、淡小节线、减时线、跨行弧、括号）。推理走 `onnxruntime-web` 的 wasm 后端。

原 `experiments/jianpu-omr/local.py` / `recognition_input.py` 已移植进本包。离线评测也走本包的识别与融合；只有平台相关部分（`onnxruntime-node`、`sharp` 解码）由 `experiments/jianpu-omr/eval/recognize.mjs` 注入。

### 离线评测

```sh
# 先用实验目录的 vendor/jpeditor 装好 sharp 与 onnxruntime-node
pnpm omr:eval --dataset local-data/omr-regression --split regression --out local-runs/regression
```

`package.json` 里的 `omr:*` 脚本已带 `node --import tsx`，评测会加载本包的 TypeScript 源码。

## 用法

```ts
import { configureAssets, installBrowser, recognizeDocument } from "@hh-jianpu/omr";

installBrowser();
configureAssets({
  rec: "/omr/ch_PP-OCRv6_small_rec_infer.onnx",
  det: "/omr/ch_PP-OCRv4_det_infer.onnx",
  dict: "/omr/ppocrv6_dict.txt",
});

const { source, rows, issues, timings } = await recognizeDocument(bytes, "image/png");
```

- `installBrowser()`：装配浏览器解码器与 ORT 运行时，调一次即可。
- `configureAssets()`：模型地址由宿主决定，包本身不携带 25 MB 资产。
- `recognizeDocument()`：返回可填进编辑器的源码、逐行文本、归一化行坐标与疑点。
- `recognizeEngine()`：只返回 jpeditor 的原始识别结果，适合自己做后处理。
- `melodyOnlyBackend()`：跳过歌词/和弦/页眉文字，只出旋律，用于两阶段流程（实测歌词占完整流程约 90% 时间）。
- `warmup(["rec", "det"])`：提前建 session，避免首次识别的等待。

## 上游与同步

`src/engine/` 是从 [jpeditor](https://github.com/lodebar2026/jpeditor)（MIT）固定 commit `4147f58f3a09e7d8656bb14e028d0daa4e51620a` 的 `src/omr/` 抽取的子集：21 个原样文件，加上 `runtime.browser.ts` 与 `decode.browser.ts` 两个由本包维护的平台文件（可配置资产地址、不静态引入 pdf.js）。

同步上游：

```sh
node packages/omr/scripts/sync-engine.mjs
```

脚本要求 `experiments/jianpu-omr/vendor/jpeditor` 已检出到 `NOTICE.md` 记录的 commit。

## 数字模板

`src/geometry/templates.json` 由 `scripts/gen-templates.py` 生成，处理方式与 `local.py::normalize` 一致。默认字体固定为 `scripts/fonts/` 下的 Liberation 2.1.5（Sans Regular / Sans Bold / Mono Regular，SIL OFL 1.1，可再分发），字体随仓库提交，不读取系统字体，因此 macOS、Linux 与 CI 生成结果一致。字体来源、校验和与重新生成步骤见 `scripts/fonts/README.md`。

## 目录

```
src/
├─ index.ts           # installBrowser / configureAssets / recognizeDocument
├─ recognize.ts       # 图片 → jpeditor 识别结果 + 灰度图
├─ document.ts        # 完整编排：初稿 → 几何 → 候选重跑 → 融合
├─ assets.ts          # 模型地址
├─ melody.ts          # 只走旋律的 OCR 后端
├─ engine/            # jpeditor 识别主链（固定版本）
├─ geometry/          # 几何复核（移植自 local.py / recognition_input.py）
└─ fuse/              # 序列化、括号乐句修复
```
