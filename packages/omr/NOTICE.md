# 第三方来源

## jpeditor

`src/engine/` 下的识别主链来自：

- 项目：https://github.com/lodebar2026/jpeditor
- 许可证：MIT（见上游仓库 LICENSE）
- 固定版本：`4147f58f3a09e7d8656bb14e028d0daa4e51620a`
- 抽取范围：`src/omr/` 中识别主链的 21 个文件（`accidental` … `types`）。

本包维护 `engine/jianpu.ts`、`engine/lyrics.ts` 和 `engine/slur.ts` 中的短延长线、八度点、休止符、弧线及歌词定位规则。升级上游时手动合并这三个文件并重跑识别回归。

本包另外维护两个平台文件（不在同步列表内）：

- `engine/runtime.browser.ts`：模型地址改为由宿主通过 `configureAssets()` 注入，不再依赖 `import.meta.env.BASE_URL`。
- `engine/decode.browser.ts`：移除 pdf.js 静态依赖，只保留位图解码。

其余文件按上游原样保留。同步方式见 `scripts/sync-engine.mjs`。

## PaddleOCR 模型

- `ch_PP-OCRv4_det_infer.onnx`、`ch_PP-OCRv6_small_rec_infer.onnx`、`ppocrv6_dict.txt`
- 来源：PaddleOCR（Apache-2.0）
- 模型文件不随本包提供，由宿主放在静态目录并通过 `configureAssets()` 指定。

## 数字模板字体

- `scripts/fonts/` 下随包提供 Liberation Fonts 2.1.5 的三个字体文件（Sans Regular、Sans Bold、Mono Regular）。
- 来源：https://github.com/liberationfonts/liberation-fonts
- 许可证：SIL Open Font License 1.1（`scripts/fonts/LICENSE_LIBERATION`）
- 用途：由 `scripts/gen-templates.py` 离线生成 `src/geometry/templates.json`，不依赖系统字体。
- 校验和与重新生成步骤见 `scripts/fonts/README.md`。
