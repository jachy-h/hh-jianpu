# 结算页插画接入流程

适用于在插画工坊为 **箫 / 口琴 / 钢琴** 制作和登记新插画。完整流程为：**低成本风格预览 → 人工确认 → 高清放大 → 导入 Web 资源 → 登记并验证**。历史产物保留在本地被 `.gitignore` 忽略的 `docs/宣传/result-artwork/` 与 `artifacts/`，不提交大图。

> 结算页仅本地开发环境（`pnpm dev`）在弹窗「调整」中提供插画选择器：箫可从 `xiaoArtworks.ts` 全部插画中切换，口琴读取 `harmonicaArtworks.ts`，当前仅有一张原始插画时不显示选择器，后续导入第二张口琴插画后自动可选。线上正式版本不展示结算插画选择器，仍按原逻辑使用箫随机插画与口琴默认插画；钢琴暂无结算页模板，`pianoArtworks.ts` 中的新插画仍只在工坊历史插画中查看。
>
> 结算页没有已保存版式偏好时默认展示「明信片」（箫为 `xiao-postcard`，口琴为 `harmonica-postcard`）；曾保存过「单图」偏好的本机继续沿用，可在结算页随时切换单图/明信片。

## 界面方式（推荐）

本地 `pnpm dev` 启动后，打开实验室 **插画工坊**：`http://127.0.0.1:4000/#/labs/artwork-studio`，页面顶部可在「插画制作」「直接上传」「历史插画」之间切换。「插画制作」顶部有四个步骤节点（风格预览 → 风格确认 → 高清放大 → 导入资源），**每次只显示当前激活的一个步骤面板**；可点击节点回看/跳转，完成后会自动或通过「下一步」按钮流转，打开页面恢复最近批次时自动定位到最靠后的相关步骤。

「插画制作」与「直接上传」都可以在「目标乐器」中选择 **箫 / 口琴 / 钢琴**：

- 切换乐器时，未被手动修改的统一题材提示词会自动切换到对应默认值：
  - 箫：`月夜场景中竖吹竹箫，人物姿态自然，3:4 竖构图，无文字、无水印、无边框。箫为竖吹的长箫，不是横笛。`
  - 口琴：`月夜场景中吹奏口琴，人物姿态自然，3:4 竖构图，无文字、无水印、无边框。人物双手横持一把口琴贴近嘴唇演奏，口琴是小型长方形乐器。`
  - 钢琴：`月夜场景中弹奏钢琴，人物姿态自然，3:4 竖构图，无文字、无水印、无边框。人物坐在钢琴前，双手在黑白琴键上弹奏。`
- 默认批次 ID 为 `YYYY-MM-DD-<instrument>`（如 `2026-12-18-harmonica`）；同一批次不能中途切换成其他乐器，切换乐器会清空当前制作草稿并开始新批次。
- 资源 ID 前缀随乐器变化：`xiao-NN-slug`、`harmonica-NN-slug`、`piano-NN-slug`；导入后分别写入 `xiaoArtworks.ts`、`harmonicaArtworks.ts`、`pianoArtworks.ts`，并记录完整提示词。

0. **本地 Pi 构思风格（可选，推荐先做）**：在第一步选择目标乐器后填写创作方向与建议数量（1–9 个），点击「让本地 Pi 构思」。它通过本机 `pi` CLI（`pi --print` 等无工具非交互参数）参考**当前乐器**的历史插画风格与提示词，生成新的风格名称、slug、风格提示词与推荐理由，**不消耗 MiniMax 积分**。点击「加入风格列表 / 全部加入」后即可用于下一步生成预览；若 `pi` 不可用会在服务状态栏与按钮处明确提示（可用环境变量 `ARTWORK_STUDIO_PI_BIN` 指定可执行文件路径）。
1. **批次与风格预览**：确认目标乐器后填写批次 ID、统一题材提示词和风格列表（可一键填入 6 个示例风格），按最低成本档生成 3:4 预览；每张约 16 积分。失败项可单独重试。
2. **风格确认**：在网格中切换每张预览的「采用 / 不采用」，只有采用项会进入下一步；确认状态写入 `<批次>/batch.json`，刷新后可恢复。
3. **高清放大**：把采用项调用 MediaKit 高清放大（professional，2160×2880，每张约 8 积分），放大稿保存到 `<批次>/masters/`，失败项可单独重试。MediaKit 只接受其工作目录内的相对 `image_path`，服务端会自动把预览复制到其 `.artwork-studio/` 临时目录下调用，无论成功或失败都会清理临时文件。
4. **导入资源**：编辑资源 ID（默认按当前批次的乐器自动递增，例如 `xiao-09-ink` / `harmonica-01-ink` / `piano-01-ink`）、展示名称和明信片上下边缘色（浏览器自动采样放大图边缘主色，可再用颜色选择器微调），点击导入后会：
   - 通过 `scripts/import-result-artwork.mjs` 生成 `apps/web/src/components/Player/result-templates/artworks/<id>.jpg`（1440×1920 JPEG）；
   - 自动向该乐器对应的清单（`xiaoArtworks.ts` / `harmonicaArtworks.ts` / `pianoArtworks.ts`）追加图片 import、清单条目与完整提示词（`layout: 'gallery'`，沿用画廊主题）；
   - 把导入结果写回 `<批次>/batch.json`，可在「历史插画」中筛选查看；箫插画刷新 `/labs/recording-result` 即可在结算展示 Lab 预览并从结算页随机池中使用。

**直接上传插画与提示词**

- 若已经有现成的 3:4 竖版插画，不需要走「生成预览 → 确认 → 放大」流程：切换到「直接上传」视图，选择目标乐器（箫 / 口琴 / 钢琴），选择 PNG / JPEG / WebP 图片（建议 3:4、长边 ≥ 1920px、不超过 25MB），填写提示词、资源 ID（默认 `xiao-NN-upload` / `harmonica-NN-upload` / `piano-NN-upload`）、展示名称，确认自动采样的明信片上下边缘色后点击「上传并导入结算页」即可。
- 服务端会校验图片、提示词（必填，≤ 8000 字）、资源 ID 唯一性与乐器前缀，把原图保存到 `docs/宣传/result-artwork/uploads/`，调用同一套 `scripts/import-result-artwork.mjs` 生成 1440×1920 JPEG 到 `artworks/` 并登记对应乐器清单（同时写入 `prompt`）。任何一步失败都不会留下半成品或改坏清单。
- 导入后的插画进入对应乐器的插画池，并可在「历史插画」中看到图片与提示词。

**历史插画与提示词**

- 「历史插画」视图展示：
  - 顶部提供乐器筛选：**全部 / 箫 / 口琴 / 钢琴**，当前插画池与本地批次都按筛选展示并显示乐器徽标。
  - **插画池**：合并展示所选乐器的全部插画（`xiaoArtworks.ts`、`harmonicaArtworks.ts`、`pianoArtworks.ts`），卡片下方直接显示生成该插画时使用的完整提示词，并可一键复制；箫的原始素材 `moonlit-roof.jpg` 与口琴的原始素材 `moonlit-harmonica.jpg` 明确标注「原始素材，无生成提示词记录」，钢琴初始为空并显示空池提示。
  - **本地生成批次**：读取 `docs/宣传/result-artwork/<批次>/batch.json`，显示批次乐器徽标、统一题材提示词、每个风格的提示词、完整合成提示词、预览/放大图以及采用/放大/导入状态，同样支持复制提示词；旧批次未记录乐器时按箫处理。
- 通过插画工坊导入的新插画会自动把完整生效提示词（统一题材 + 风格提示词）写入对应乐器清单的 `prompt` 字段，之后在历史插画中可见；Pi 构思也会参考当前乐器的历史提示词避免重复。

**结算页调整面板选择插画（仅本地开发环境）**

- 本地开发环境录音结算弹窗点击「调整」后，会展示当前乐器插画池的横向缩略图选择器（箫包含插画工坊后续导入的新插画）：点击其他插画即时切换本次结算的海报、明信片邮票及下载图片；切换乐器后各自已选插画仍保留。
- 选择仅作用于当前结算弹窗，不写入本机偏好；下次结算箫仍按原逻辑随机抽取。面板头部会提示「点击切换，仅本次结算生效」。
- 线上正式版本不提供结算插画选择器与该提示，仍按原有逻辑随机/默认使用插画；「我的谱子」的练习卡选择插画不受此限制。

**练习卡选择插画**

- 「我的谱子」点击「分享练习卡」时，弹窗顶部会展示当前结算插画池（含插画工坊后续导入的新插画）的缩略图，可任选一张作为练习卡邮票插画；默认仍为「月下箫声」（`xiao-08-moonlit-roof`）。
- 切换插画后预览立即重新生成，下载原图/下载全部/复制图片/系统分享得到的 PNG 与预览保持一致；练习卡排版、分页与「月下练谱」邮票文字不变。

说明：

- 插画工坊依赖 Vite 开发服务与本机 MiniMax Design（`http://127.0.0.1:8001`），只在本地 `pnpm dev` 环境生效；生产静态构建下页面会提示仅本地开发环境可用。
- 本地 Pi 构思依赖本机已安装的 `pi` CLI（及已配置模型），只负责文字风格构思；预览图仍由 MiniMax Design 最低成本档生成。
- 批次目录默认为 `docs/宣传/result-artwork/<批次>/`，包含 `preview/`、`masters/` 与记录整个流程状态的 `batch.json`，该目录被 `.gitignore` 忽略，不提交大图。
- 界面方式与下方命令行方式使用相同模型、参数、成本、命名与导入脚本；命令行方式保留给没有本地开发服务的环境或手工操作。

## 命令行方式

> 以下命令行示例以箫为例；口琴/钢琴可使用相同脚本并替换资源 ID 前缀与对应清单文件（`harmonicaArtworks.ts` / `pianoArtworks.ts`）。

### 0. 前置

- 本机 MiniMax Design 已启动并登录，本地网关为 `http://127.0.0.1:8001`。
- 结算页插画统一为 **3:4 竖构图**；主体需为**竖吹竹箫**，不是横笛；画面不要文字、水印、边框。
- 新建本次批次目录：`docs/宣传/result-artwork/<YYYY-MM-DD>/preview/`、`masters/`。

## 1. 风格生成（低成本小图）

使用 Design Image 2（`gpt-image-2`）最低档生成 864×1152 小图，当前约 16 积分/张：

```bash
curl -s -X POST http://127.0.0.1:8001/api/generate/image \
  -H 'content-type: application/json' \
  -d '{
    "backend": "openai",
    "model_id": "gpt-image-2",
    "prompt": "……风格 + 月夜竖吹竹箫，无文字、无水印、无边框。箫为竖吹，不是横笛。",
    "filename": "style-<风格名>",
    "params": { "model_name": "gpt-image-2", "aspect_ratio": "3:4", "resolution": "1k", "quality": "low" }
  }'
```

- 每批建议 6 个不同画风；每个候选保存独立 `filename` 与提示词。
- 产物在 `~/Library/Application Support/@hilo/desktop/output_files/`，复制到批次 `preview/` 并拼接总览图 `contact-sheet.jpg`。
- 记录本批提示词与候选编号，等待用户确认。

## 2. 风格确认

- 用户确认编号后才进入下一步；未确认的候选不放大、不入库。
- 核对：3:4、竖吹竹箫、无文字/水印、手部与构图可接受。
- 把确认结果补进下方「已采用插画清单」。

## 3. 高清放大（还原清晰图，不重绘）

对确认的小图调用 MediaKit 高清放大（`professional`），当前约 8 积分/张，输出 2160×2880：

```bash
curl -s -X POST http://127.0.0.1:8001/api/edit/enhance-image \
  -H 'content-type: application/json' \
  -d '{
    "image_path": "style-<风格名>.png",
    "filename": "upscaled-<编号>-<风格名>",
    "tool_version": "professional",
    "target_width": 2160,
    "target_height": 2880
  }'
```

- 说明：`image_path` 相对桌面端输出目录，或先把小图复制到该目录。
- 放大稿（PNG，约 9–12 MB/张）复制到批次 `masters/` 并保留，不提交 Git。

## 4. 导入结算页资源

1. 将确认的放大稿转为 Web 资源（1440×1920 JPEG quality 80，约 0.4–1.5 MB/张）：

```bash
node scripts/import-result-artwork.mjs \
  "docs/宣传/result-artwork/<批次>/masters/upscaled-08-xxx.png" \
  xiao-08-xxx
```

脚本会校验 3:4 与尺寸，输出到 `apps/web/src/components/Player/result-templates/artworks/<id>.jpg`，并打印清单登记模板。开发机需 macOS 自带 `sips`。

2. 在 `apps/web/src/components/Player/result-templates/xiaoArtworks.ts` 中：
   - 引入新图片并添加条目 `{ id, label, source, edgeColors }`；
   - `edgeColors` 取插画上下边缘与遮罩混合后的主色（用于明信片导出上下延伸，避免色带），可先从图片四角/上下边缘采样再微调。

3. 结算页样式约定：
   - 箫插画池共用 `GALLERY_THEME` 深色画廊主题与 `GALLERY_SCRIM_STOPS` 上下渐变遮罩（`posterTheme.ts`），React 预览与 Canvas 导出共用同一份色值/色标，无需为每张图单独写主题；若某张特别亮/暗导致可读性问题，再考虑单独覆盖主题。
   - 预览、单图下载、明信片左侧成绩图、明信片邮票必须使用同一次随机选中的插画；随机逻辑只放在 `RecordingResultDialog` 挂载时调用一次。

4. 验证与提交：
   - 运行 `pnpm lint`、`pnpm test`、`pnpm build:web`；
   - 复用已有本地服务 `http://127.0.0.1:4000` 打开结算页与 `/labs/recording-result`，检查新图随机出现、文字可读、单图/明信片预览与下载 PNG 一致；
   - 只提交 `artworks/*.jpg`、`xiaoArtworks.ts` 变更和测试，不提交 `masters/`、`preview/`、`artifacts/` 大图。

## 已采用插画清单

> 2026-12-17 首批为命令行方式制作；后续通过「插画工坊」导入的批次以 `docs/宣传/result-artwork/<批次>/batch.json` 记录为准，导入时已自动登记 `xiaoArtworks.ts`，不再需要手工维护本表。

| 编号 | 文件名 | 风格 | 来源批次/预览 | 放大稿 | 采用日期 |
|---|---|---|---|---|---|
| 01 | `xiao-01-ink.jpg` | 水墨写意 | `artifacts/minimax-xiao-style-test/style-ink.png` | `artifacts/minimax-xiao-upscaled/upscaled-01-ink.png` | 2026-12-17 |
| 02 | `xiao-02-gongbi.jpg` | 青绿工笔 | `style-gongbi.png` | `upscaled-02-gongbi.png` | 2026-12-17 |
| 03 | `xiao-03-watercolor.jpg` | 治愈水彩 | `style-watercolor.png` | `upscaled-03-watercolor.png` | 2026-12-17 |
| 04 | `xiao-04-anime.jpg` | 日系动画 | `style-anime.png` | `upscaled-04-anime.png` | 2026-12-17 |
| 05 | `xiao-05-woodblock.jpg` | 套色木刻 | `style-woodblock.png` | `upscaled-05-woodblock.png` | 2026-12-17 |
| 06 | `xiao-06-impasto.jpg` | 厚涂油画 | `style-impasto.png` | `upscaled-06-impasto.png` | 2026-12-17 |
| 07 | `xiao-07-dunhuang.jpg` | 敦煌岩彩 | `style2-dunhuang.png` | `upscaled-07-dunhuang.png` | 2026-12-17 |
| 08 | `moonlit-roof.jpg` | 月下箫声（原有） | `apps/web/src/components/Player/result-templates/moonlit-roof.jpg` | 原有原图，无需放大 | 保留既有素材 |

> 01–07 的预览与放大稿位于 `artifacts/minimax-xiao-style-test/` 与 `artifacts/minimax-xiao-upscaled/`；后续批次按上文规定放到 `docs/宣传/result-artwork/<日期>/`。原有 `moonlit-roof.jpg` 继续留在结算随机池中，沿用原有浅底深字主题与无遮罩样式。
