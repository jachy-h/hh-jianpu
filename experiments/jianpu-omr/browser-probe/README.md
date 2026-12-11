# 识谱 P0 原型（浏览器）

用同一份 jpeditor OMR 主链，在浏览器里跑一张简谱，量真实耗时与内存。目的是在正式改造前确认三件事：能不能只靠单线程 wasm 跑完、整页要多久、首载资产有多大。

## 前置条件

1. 仓库根目录已装好依赖（`pnpm install`），`packages/omr` 已链接。
2. 已按 [../README.md](../README.md) 把 jpeditor 克隆到 `../vendor/jpeditor` 并执行 `npm ci`。
   `vendor/` 不入库；原型仍从它的 `public/` 读模型（`vite.config.ts` 的 `publicDir`），
   `onnxruntime-web` 则由 `packages/omr` 的依赖提供。

## 运行

```sh
pnpm omr:probe
# 打开 http://127.0.0.1:4320
```

手机实测（同一局域网，服务需监听所有网卡）：

```sh
pnpm omr:probe -- --host 0.0.0.0
# 手机打开 http://<电脑局域网 IP>:4320
```

原型**没有**设置 COOP/COEP，`SharedArrayBuffer` 不可用，因此 `onnxruntime-web` 始终单线程——与 GitHub Pages 上的实际条件一致。

## 它做什么

- 通过共享包 `@hh-jianpu/omr` 调用识别主链（与实验页、后续产品入口同一份代码）。
- `decodeToBinary`：`createImageBitmap` + `OffscreenCanvas` 转二值图。
- `recognizeJianpu`：连通域 → 分行 → 数字 / 八度点 / 减时线 / 小节线 / 弧线 → PaddleOCR 数字与歌词。
- 统计 `decode / recognize / infer / ctc / 几何` 五段耗时、OCR 调用次数、JS 堆、图片像素数。
- 记录每次推理的模型（det / rec）、输入形状与耗时，写进 JSON 的 `inferences`。
- 「跳过歌词与和弦」只保留数字与几何，用来单独量旋律路径的耗时。
- 「连跑 3 次」看缓存/预热后的稳定值；「复制 JSON」把报告贴进进度文档。

## 它不做什么

- 不跑 OpenCV 几何复核，也不做两种引擎的融合——这些是 P2 才移植的。
- 不按产品的 6 MP 上限预缩放，图片直接交给 jpeditor（内部宽度上限 2200）。
- 不做类型检查；原型只保证能被 Vite 构建和运行。
- 不覆盖歌词对齐、疑点、行坐标的产品格式，只打印原始识别行。

## 参考基线

浏览器实测（Chrome 152，macOS，10 核，单线程，无 COOP/COEP），样本《因为爱情》1370×986：

| 场景 | 识别总计 | OCR 推理 | 几何+预处理 | OCR 调用 | JS 堆增量 |
| --- | ---: | ---: | ---: | ---: | ---: |
| 完整（含歌词/和弦/页眉） | 6.64 s | 5.03 s | 1.62 s | 约 150 次 | 约 +77 MB |
| 跳过歌词与和弦 | 0.56 s | 0.35 s | 0.21 s | 5 次 | 约 +22 MB |

Node + wasm 单线程：

| 动作 | 耗时 |
| --- | ---: |
| det 960×960 | 253 ms |
| rec 16×48×48 | 122 ms |
| rec 48×320 | 43 ms |
| rec 48×2048 | 294 ms |
| 构建产物 JS | 约 120 KB（gzip 60 KB） |

## 已知发现

- **歌词 OCR 是主要成本**：约 140 条 48×320 逐条推理，每条约 44 ms；合批没有收益（批 8 / 16 均约 43 ms/条）。
- 共享包已去掉 pdf.js 静态依赖，构建不再带 1.25 MB 的 `pdf.worker`；当前产物识别代码约 119 KB（gzip 60 KB）。
- 两份 ONNX 加 ORT wasm 共约 25 MB gzip；模型走 `public/redist/ocr/`，原型里直接复用 vendored 目录，不复制。
- **单独跑 jpeditor 切行很差**：这张渲染谱只得到 2 行 / 44 个音符，且大半读成 0；服务端完整链路是 9 行 / 196 个元素。浏览器版必须等几何层移植后才能用于产品。
- 页面的「跳过歌词与和弦」选项只用于测量旋律耗时，不代表产品最终形态。
- 每次推理的模型、形状、耗时已记录在 JSON 的 `inferences` 里，便于定位瓶颈。
