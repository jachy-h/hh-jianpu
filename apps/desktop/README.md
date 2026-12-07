# 哈哈简谱 Windows 客户端

[v0.9.0 版本计划](../../docs/v0.9.0-plan.md)包含本地曲谱持久化、自动更新和私有仓库分发。当前原型复用现有编辑器及其 WebView 本地存储，安装程序用于验证 Windows 打包和离线运行。

## 开发与构建

本地调试支持 macOS 和 Windows。macOS 需要 Rust 和 Xcode 命令行工具。Windows 需要 Rust MSVC 工具链、Visual Studio C++ Build Tools 与 WebView2。桌面调试使用 4002 端口，可以与 4000 端口的普通 Web 开发服务器同时运行。[Tauri 环境要求](https://v2.tauri.app/start/prerequisites/)

```powershell
pnpm install --frozen-lockfile
pnpm dev:desktop
```

在 Windows x64 上可使用 `pnpm build:desktop` 构建普通 NSIS 安装程序，输出到 `src-tauri/target/x86_64-pc-windows-msvc/release/bundle/nsis/`。

在任意开发平台运行 `pnpm build:desktop:frontend`，可单独检查桌面资源。产物位于 `apps/web/desktop-dist`，包括内置音色、转写 Prompt 和三维微缩世界。

## Gitee 预览通道

从仓库根目录运行，传入高于线上预览版的版本号。发布使用 Gitee SSH 写权限和发布机器的 Git 提交身份。

```bash
pnpm release:desktop 0.9.0-alpha.3 --build-only
pnpm release:desktop 0.9.0-alpha.3
```

- 本机产物位于 `artifacts/windows-preview/`。发布命令先构建和验签，再上传 `.exe` 与 `.sig`。匿名下载比对通过后，更新下载页与 `latest.json`。同版本制品已上传、但清单尚未更新时，可以用原命令继续发布。[Gitee 制品仓库](https://gitee.com/mammoth777/hh-jianpu-artifacts)
- 命令默认读取用户配置目录 `~/.config/hh-jianpu/signing/gitee-preview.key`，也可以通过 `TAURI_SIGNING_PRIVATE_KEY` 指定私钥文件。若私钥受密码保护，通过 `TAURI_SIGNING_PRIVATE_KEY_PASSWORD` 传入密码。私钥须与 `tauri.gitee-preview.conf.json` 的预览公钥配对。
- Windows 使用 MSVC 工具链直接构建。macOS 或 Linux 交叉构建需要 Windows Rust target、cargo-xwin、LLVM 工具、LLD 和 NSIS。将这些工具放入 `PATH` 后运行发布命令。[Tauri 交叉打包说明](https://v2.tauri.app/distribute/windows-installer/#build-windows-apps-on-linux-and-macos)

安装旧版后，在曲谱首页点击“检查更新”，下载完成后点击安装。升级后检查桌面版本号和安装前创建的曲谱。

## 原型验收

1. 在 Windows 10、Windows 11 各用普通用户运行 NSIS 安装器，从开始菜单启动。另测一台缺少 WebView2 的环境，确认可在联网时完成引导安装。
2. 安装完成后断网，打开示例并听测钢琴长音、双声部及连续重播。检查谱面、简谱帮助和“复制 Prompt”。
3. 新建或导入曲谱，刷新并退出重开，确认原型存储可继续读取。再试卸载与重装，记录数据保留行为。
