# 简谱图片识别基准

独立于产品代码的实测。目标是为清晰单声部简谱找到低成本方案，并验证云端是否适合识别复杂页和复核圆滑线。

## 样本与指标

- 8 张合成图，共 24 行、192 个音符。包含 4 种字体/处理组合、跨小节弧、断弧、高低八度点和弧线与八度点共存。低清组把图缩到原来的 56%，再模糊和 JPEG 压缩。
- 2 处真实印刷谱，共 3 行，取自 [简谱 OMR 论文图 1 和图 12](https://arxiv.org/abs/2512.14758)。`print*.json` 中是对原图旋律的手工转写。谱内拍号、歌词和曲头文字用于测试版式干扰，评分只覆盖旋律。图 12 的倚音时值按图试录，不能据此确定模型在倚音上的准确度。
- 分行顺序评分：整行数字正确、数字和八度全对、数字和弧线端点全对，以及去空白后源码完全一致。漏行计为未正确，额外行另计。去空白的分数无法检查减时线分组。实验集小，也不代表实际上传图片的分布。
- 延迟含 PI 启动和网络开销。PI 的 USD 估算反映订阅额度消耗的数量级，超时请求缺少用量，无法计入实际账单。机器为本机 arm64，CPU 时延没有外推到线上。

## 复跑

在本目录运行以下命令。合成器和模板基准使用 macOS Supplemental 字体。真实谱图片由脚本从论文下载，手工标注随目录保存。

```sh
uv venv .venv
uv pip install --python .venv/bin/python -r requirements.txt
.venv/bin/python -B fixtures.py
.venv/bin/python -B fetch_print.py
.venv/bin/python -B bench.py
.venv/bin/python -B bench.py --manifest print.json
.venv/bin/python -B bench.py --manifest print-dense.json
.venv/bin/python -B ocr_baseline.py
node verify.mjs manifest.json
```

`verify.mjs` 使用仓库内已构建的 core。若 dist 不存在，先在仓库根目录运行 `pnpm build:core`。

以下命令使用本机 PI 的 OpenCode Go 模型配置，实际会发送对应测试图片并消耗额度。云端成功结果按模式保存在 `results/`，脚本复用同名成功文件。混合组模拟先跑本地，按疑点发送裁出的整条谱行，用云端返回的一行替换本地初稿。整页和混合两组的请求分开计费和统计。

```sh
.venv/bin/python -B bench.py --cloud --jobs 3
.venv/bin/python -B bench.py --cloud --model opencode-go/qwen3.8-flash --jobs 3
.venv/bin/python -B bench.py --cloud --model opencode-go/qwen3.8-flash --structured --jobs 3
.venv/bin/python -B bench.py --cloud --model opencode-go/qwen3.8-flash --whole-page-only --manifest print.json
.venv/bin/python -B bench.py --cloud --model opencode-go/qwen3.8-flash --whole-page-only --manifest print-dense.json
.venv/bin/python -B summary.py results/manifest-cloud.json results/opencode-go_qwen3.8-flash/manifest-cloud.json
```

完整本地引擎使用 [jpeditor](https://github.com/telesoho/jpeditor) 的固定版本，通过位图识别接口取得坐标、音符、八度、弧线和小节线。适配器仅用于比较可表示的旋律符号，暂以括号比较同音延音弧与圆滑线的形状。导入产品时需要保留两者各自的语义，并处理歌词、调拍号和节奏分组。

```sh
git clone https://github.com/telesoho/jpeditor.git vendor/jpeditor
git -C vendor/jpeditor checkout 4147f58f3a09e7d8656bb14e028d0daa4e51620a
(cd vendor/jpeditor && npm ci && npm run build:cli)
node jpeditor.mjs
.venv/bin/python -B combine.py
.venv/bin/python -B review_routed.py  # 通过 PI 发送低清样本的谱行
```

具体数据与产品取舍见 [实测报告](REPORT.md)。

## 《因为爱情》渲染图回归

仓库内的 `因为爱情-简谱.png` 对照曲谱库同名模板，测试调用与图片识谱页相同的后端。请先安装本地引擎及 Python 依赖，再从仓库根目录运行：

```sh
pnpm build:core
node --import tsx experiments/jianpu-omr/verify-love-score.mjs
```

回归使用工作区的 ONNX Runtime Node 与 Python Pillow。固定答案来自 Git 中 `6f98aa4^` 的曲库版本，现归档到独立测试目录。回归检查谱行、小节、音高与八度、时值、圆滑线和调拍速。歌词至少精确匹配 145/161，忽略标点至少匹配 158/161。该截图用于校准浅灰小节线，结果代表此样本。[固定答案](fixtures/regression/love-score.jsonc)

也可以传入另一版《因为爱情》图片。脚本用本地 Python 将其转为 PNG，校验与模板重合的旋律，并报告额外小节、圆滑线匹配和剩余诊断：

```sh
node --import tsx experiments/jianpu-omr/verify-love-score.mjs '/path/to/因为爱情-简谱.JPG'
```

## 本地校对样本与持续评测

1. 运行 `pnpm dev`，打开本机的 `/#/labs/recognition`。上传简谱，对照原图核对整页；识别完全在浏览器里完成，不需要启动容器。
2. 点击「导出整页校对样本」，浏览器会下载一个 `.omr.json`。初稿正确时也可以直接导出。
3. 用 `pnpm omr:import /path/to/sample.omr.json` 导入 `local-data/omr`（评测命令默认读取这个目录）。默认工作目录 `local-data/`、`local-runs/` 已被 Git 忽略。

展开「可选信息与待校对素材」可标记已核对的歌词、跳过现有语法无法录入的小节、记录整页校对用时，或把尚未核对的谱先存为素材。曲目默认取谱面标题，其次取图片文件名。来源留空时，每张原图使用各自的来源标识。同一曲目或同一本谱集有多张图时，建议填相同的曲目或来源组，便于归入同一数据组。

```sh
pnpm build:core
pnpm omr:eval --split validation --out local-runs/baseline --crops
```

`--dataset` 默认 `local-data/omr`。以前下载的样本仍可用 `pnpm omr:import /path/to/sample.omr.json` 导入。重复保存同一内容只记录一次，相同原图保留修订历史。评分优先使用最近一次整页确认。只有历史行级确认时，使用同一输入版本中各原图行最近一次确认。若整页补过漏行，校对稿中的新行可以参与评分，只有能映射到检测位置的行才附裁图。

数据组为 `train`、`validation`、`test`、`regression`。首次评测前可以编辑数据目录下的 `splits.json`，例如 `{"origin:自制练习":"train","song:待验收曲目":"test"}`。键按 NFKC 和小写归一化。未指定的组按同曲目和同来源的连通组分配，首次评测后写入 `assigned-splits.json`。若新素材连通了两个已分配到不同组的旧组，评测会报冲突，方便核对来源标签。把上述两个划分文件随数据一同备份。频繁调参用训练和验证组，阶段验收再跑留出测试组。

报告包含 `report.md` 和 `report.json`，比较拍数之外的错音、八度、时值、弧线、歌词等。加 `--crops` 时保存有定位的错行裁片、实际输入 PNG 和检测到的数字坐标。输出使用新目录，便于保留历次结果。单行样本只给人工确认的范围打分。迟延为本机推理实测，校对时间为用户在整页样本中录入的实测。

### 量化与 wasm 基准

```sh
uv pip install --python .venv/bin/python onnx
.venv/bin/python -B quantize.py --src vendor/jpeditor/public/redist/ocr --out ../../local-runs/int8-models
node bench-onnx-wasm.mjs ../../local-runs/int8-models/ch_PP-OCRv6_small_rec_infer.onnx int8
OMR_MODELS="$PWD/../../local-runs/int8-models" node calibration/cli.mjs eval \
  --dataset ../../local-data/omr-regression --split regression --out ../../local-runs/int8-quant-regression
```

2026-12-10 实测：rec 20.2 → 5.3 MiB（26%），但 wasm 单线程慢 6–10%，回归 32/33（休止 `0` 读成 `6`）。只省体积，不提速，暂不采用。

### 几何移植校验

`packages/omr/src/geometry` 是 `local.py` / `recognition_input.py` 的 TypeScript 移植。用 Python 的输出做逐行校验：

```sh
.venv/bin/python -B geometry-dump.py /path/to/page.png /tmp/geo
node --import tsx geometry-check.ts /tmp/geo
node --import tsx candidates-check.ts /tmp/geo
```

`geometry-check` 对比行序列、小节线、行中心与字高；`candidates-check` 对比自适应阈值图、减时线、跨行弧、括号与淡小节线候选。2026-12-10 在 4 个样本上全部一致。

### 已有渲染图开发回归

为 `seed-regression.mjs` 加 `--variants` 可生成同一张谱的低分辨率、轻微旋转和低对比度变体，评测报告按来源分组。实际扫描、手机拍照和其他曲谱仍需要各自的带校对样本。必测分组没有已复核样本时，评测以错误结束。

```sh
node experiments/jianpu-omr/calibration/seed-regression.mjs local-runs/seed
pnpm omr:import --dataset local-data/omr-regression local-runs/seed/love.omr.json
pnpm omr:eval --dataset local-data/omr-regression --split regression --out local-runs/regression
node --test experiments/jianpu-omr/calibration/calibration.test.mjs
```

### 本地模型实验

在本机识谱实验页「诊断与复核」中打开「本地模型进度」。页面绘出校对、训练、对照评测、比较和启用的流程。运行以下命令时，面板显示训练阶段、裁片或评测页数。任务结束后可在面板中核对权重标识、正确小节数和对照结果。

任务状态保存在 `local-runs/omr-progress/`，关闭网页后仍可查看。训练只生成候选权重。比较基于同一批样本，启用模型仍由本地服务的配置决定。面板顶部会显示当前配置的权重及其哈希，便于确认服务实际读取的是哪份文件。

先在真实错例上确认是**缺少低八度点**，再尝试已接入的单点候选模型。候选在 jpeditor 已找到数字但未标出八度的区域找点，由原识谱流程继续生成简谱。训练在 CPU 上运行，使用本地 Python 及已安装的 NumPy、OpenCV 和 Pillow。

```sh
pnpm omr:train --out local-runs/dots-v1.json --seed 42
pnpm omr:eval --split validation --model local-runs/dots-v1.json \
  --hypothesis '降低遗漏低八度点的频率' --target octave --out local-runs/candidate --crops
pnpm omr:compare --baseline local-runs/baseline/report.json \
  --candidate local-runs/candidate/report.json --out local-runs/comparison
```

如已校对真实点位，先在训练组运行 `omr:eval --split train --crops`。在 `boxes.json` 中找对应数字，按以下格式记录 `labels.json`，`image` 相对于标签文件，`box` 为数字框，`dot` 为人工核对的 0 或 1。训练时使用 `omr:train --labels /path/to/labels.json`，同时提供同一数据目录。脚本仅接受训练组中已经确认的样本输入图。

```json
[
  {"image":"examples/<input-hash>/input.png","box":{"x":40,"y":25,"w":16,"h":22},"dot":1}
]
```

每轮比较报告列出修对和改坏的小节。候选需要在独立真实谱上证明收益。需要在本机实验页试用时，启动前将 `JIANPU_OMR_DOT_MODEL` 设置为权重文件的绝对路径。移除该环境变量后重启即恢复基线。
