#!/usr/bin/env node
// 启动 P0 识谱原型：复用 apps/web 里已安装的 Vite，不额外引入依赖。
// 用法：pnpm omr:probe
import { spawn } from "node:child_process";
import { dirname, join, resolve } from "node:path";
import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const vite = join(root, "apps/web/node_modules/vite/bin/vite.js");
const vendor = join(root, "experiments/jianpu-omr/vendor/jpeditor");

if (!existsSync(vite)) {
  console.error("找不到 apps/web 里的 Vite，请先在仓库根目录执行 pnpm install。");
  process.exit(1);
}
if (!existsSync(join(vendor, "src/omr"))) {
  console.error("找不到 jpeditor 源码。先按 experiments/jianpu-omr/README.md 克隆并安装 vendor/jpeditor。");
  process.exit(1);
}

const child = spawn(
  process.execPath,
  [vite, "experiments/jianpu-omr/browser-probe", ...process.argv.slice(2)],
  { cwd: root, stdio: "inherit" },
);
child.on("exit", (code) => process.exit(code ?? 0));
