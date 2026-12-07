# 图片识谱实验页

入口为 `/#/labs/recognition`。页面并列提供两种识谱方式：

- **云识谱（推荐）**：复制 AI 转写 Prompt，把 Prompt 和简谱截图交给支持图片的模型，再把源码粘回编辑器。无需安装，识别能力随模型升级。
- **本地识谱（过渡方案）**：通过 Docker 在本机启动识谱 API，复用固定版本 jpeditor 与 OpenCV 几何识别器。图片只在本机处理，可离线使用。

本地识谱是视觉模型尚未完全成熟阶段的补充。随着 AI 能力提升，会完全推荐云识谱。

Vite 开发服务内置同源识谱接口，用于 CPU 识谱、本机样本保存、获取模型目录、测试连接和云端复核。发起云端复核时，识谱后端将对应谱行的裁图和源码发给所选服务商。

## 本地识谱容器

线上页面可以直接连接本机容器；容器只暴露识谱 API，不托管网页。

```sh
docker compose -f docker-compose.recognition.yml up -d --build
```

首次构建会克隆固定版本的 jpeditor，安装 npm 与 Python 依赖，耗时较长。容器默认监听 `127.0.0.1:4310`，也可在根目录使用：

```sh
pnpm recognition:up
pnpm recognition:logs
pnpm recognition:down
```

页面「本地识谱」中填写 `http://127.0.0.1:4310`，保存后即可检查连接和识别图片。线上页面通过跨域访问本机服务，默认放行 `https://jachy-h.github.io` 与本机开发地址。部署到其他域名时：

```sh
JIANPU_RECOGNITION_ALLOWED_ORIGINS=https://your-site.example docker compose -f docker-compose.recognition.yml up -d
```

多个来源用英文逗号分隔。服务只放行允许列表中的页面来源，并支持浏览器对本地网络的预检请求；不会记录请求体或密钥。公开部署时仍应在反向代理配置访问控制和配额。

容器内包含 Node API、Python/OpenCV 几何复核和 jpeditor CPU OMR。固定版本与手动安装相同，见下方说明。

## 手动运行（开发调试）

本地识别复用 [识谱实验](/experiments/jianpu-omr/README.md) 的固定版本 jpeditor 和 OpenCV 几何识别器。已经跑过实验时可直接启动。首次运行从仓库根目录安装这两部分：

```sh
cd experiments/jianpu-omr
git clone https://github.com/telesoho/jpeditor.git vendor/jpeditor
git -C vendor/jpeditor checkout 4147f58f3a09e7d8656bb14e028d0daa4e51620a
(cd vendor/jpeditor && npm ci && npm run build:cli)
uv venv --python 3.11 .venv
uv pip install --python .venv/bin/python numpy pillow opencv-python-headless
cd ../..
pnpm dev
```

几何模板查找 macOS 系统字体与 Linux 的 DejaVu 字体。可通过 `JIANPU_OMR_FONTS` 提供字体路径列表，列表使用系统的 PATH 分隔符。几何识别不可用时会提示并保留完整 CPU 引擎的初稿。可用 `JIANPU_OMR_MODULE` 和 `JIANPU_OMR_PYTHON` 指向自定义模块、Python 解释器。

「保存整页校对样本」仅在本机访问时可用，默认写入仓库的 `local-data/omr`。可用 `JIANPU_OMR_DATASET` 指定绝对路径，使用自定义目录时，评测命令通过 `--dataset` 指向同一位置。

## 从页面配置复核

在「诊断与复核」中打开「配置云端复核」，选择 OpenCode、OpenCode Go、DeepSeek 或自定义并填写密钥。页面用服务商的模型目录自动列出支持图片输入的模型，对能力未声明的模型会注明。自定义兼容接口可填写完整的 `/chat/completions` 地址，并在查不到列表时手输模型 ID。连接测试只发送一张生成的数字图。点击「启用」后，服务商、模型和密钥保存在当前浏览器的 localStorage，刷新页面后自动恢复。可在设置里点击「停用并清除」删除。密钥随请求发送给同源后端。线上请通过 HTTPS 访问页面。识谱后端不保存密钥。上游接口出错时，页面会显示 HTTP 状态和经脱敏的服务商信息。OpenCode Go 请求使用当前标签页的会话 ID，刷新页面后继续复用。

## 独立服务

```sh
node apps/web/server/recognition/api.mjs
```

独立服务默认监听 `127.0.0.1:4310`，可通过 `JIANPU_RECOGNITION_PORT` 修改，通过 `JIANPU_RECOGNITION_HOST` 指定绑定地址（容器内为 `0.0.0.0`）。静态页面的托管环境需要将同源的 `/api/recognition-lab/` 转发给服务，或让页面直接连接本机服务。直接连接时使用 `JIANPU_RECOGNITION_ALLOWED_ORIGINS` 放行页面来源，多个来源用英文逗号分隔。公开使用时在反向代理配置访问控制和配额，且避免记录请求体。自定义服务默认要求公网 HTTPS。需要访问本机或内网模型时，部署者可在后端的 `JIANPU_REVIEW_TRUSTED_ORIGINS` 中配置精确的可信来源，例如 `http://127.0.0.1:11434`。多个来源用英文逗号分隔。免费手动校谱可以直接使用静态页面。

## 校对流程

本地结果包含源码、原图谱行位置和识别疑点。几何识别会把音符两侧成对的印刷小括号转写为方括号，例如 `(1 2 3 4)` 写作 `[1 2 3 4]`。括住的乐句可跨小节、跨行。组内音符跳过歌词位，上方的圆滑线仍写作 `()`。每行旋律后附相应的歌词行，同段号歌词按顺序关联音符。

点击「修复全部报错」时，页面先应用可验证的本地规则，例如消除脱离音符的减时线空格。配置云端后，剩余可修复的诊断以谱行为单位复核，建议只能修改有诊断的小节并保留小节线。选择部分源码也可生成建议，改动必须位于选区内。批量建议必须减少诊断，两种方式都不能引入新诊断。

检测到原图含当前语法无法表达的连音符时，页面会保留相关小节和诊断，并阻止云端为凑拍数改写该小节。通过检查的建议可预览后应用，源码仍可手动编辑。源码谱行增删或重排会停用旧映射。
