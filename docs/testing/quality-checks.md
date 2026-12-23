# 质量检查与回归基准

## 常规检查

在工作区根目录使用 `pnpm lint`、`pnpm build`、`pnpm check:boundaries`、`pnpm test` 和 `pnpm audit:minitool`。也可以在 GitHub Actions 中手动运行同一组质量检查。[质量工作流](../../.github/workflows/quality.yml)

推送 `vX.Y.Z` 格式的分支或标签才会自动构建并部署。推送 `main`、更新 PR 或删除版本引用均不会启动构建。[部署工作流](../../.github/workflows/deploy.yml)

## 图片识谱

安装工作区依赖和 Python Pillow 11.3.0 后，用 `node --import tsx experiments/jianpu-omr/verify-love-score.mjs` 运行固定回归。先构建共享包。使用 `--variants` 生成的低分辨率、旋转和低对比度样本用于调查各组差异。[识谱评测](../../experiments/jianpu-omr/README.md)

## 浏览器与数据库

浏览器回归需要 Playwright Test 1.56.1 和该版本的 Chromium。数据库回归需要 PGlite 0.6.3。可以安装到临时目录，并将该目录下的 `node_modules` 加到 `NODE_PATH`。在项目根目录运行以下命令。

```sh
node scripts/check-browser-flows.mjs
node scripts/check-browser-flows.mjs --native-omr
node scripts/check-community-sql.mjs
```

浏览器脚本通过请求拦截读取 Web 构建文件。需要使用现有 Chrome 时，设置 `JIANPU_BROWSER_EXECUTABLE` 为浏览器可执行文件路径。默认用受控识谱结果验证取消、歌词审阅和保存。加入 `--native-omr` 后运行真实 Worker，报告旋律首稿、完整结果与模型请求数。数据库脚本在内存 PostgreSQL 中应用迁移和回滚用例，使用测试认证角色。

手机真机复核应记录设备、浏览器、网络、首稿和完整结果耗时，以及内存峰值。桌面 Chromium 的手机视口仅覆盖对应的布局与流程。
