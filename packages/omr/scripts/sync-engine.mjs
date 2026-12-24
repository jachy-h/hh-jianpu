#!/usr/bin/env node
// 从固定版本的 jpeditor 同步识别主链到 packages/omr/src/engine/。
//
// 只覆盖「原样保留」的文件。本地维护的识别规则和平台适配见 NOTICE.md。
import { copyFileSync, existsSync, readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const root = resolve(here, "../../..");
const vendor = join(root, "experiments/jianpu-omr/vendor/jpeditor");
const target = join(root, "packages/omr/src/engine");

/** 上游固定版本，改动它需要在 NOTICE.md 里同步记录。 */
const COMMIT = "4147f58f3a09e7d8656bb14e028d0daa4e51620a";

const FILES = [
  "accidental.ts", "ccl.ts", "chordline.ts", "decode.ts", "geom.ts", "hanvariant.ts",
  "header.ts", "ocr.ts", "paddleocr.ts", "preprocess.ts",
  "probe.ts", "recognize.ts", "repeats.ts", "runtime.ts", "segno.ts",
  "stanzas.ts", "surface.ts", "types.ts",
];
const LOCAL_RULE_FILES = ["jianpu.ts", "lyrics.ts", "slur.ts"];

if (!existsSync(join(vendor, "src/omr"))) {
  console.error("找不到 vendor/jpeditor，请先按 experiments/jianpu-omr/README.md 克隆。");
  process.exit(1);
}

let current = "";
try {
  current = execFileSync("git", ["rev-parse", "HEAD"], { cwd: vendor, encoding: "utf8" }).trim();
} catch {
  console.error("无法读取 vendor/jpeditor 的 commit。");
  process.exit(1);
}
if (current !== COMMIT) {
  console.error(`vendor/jpeditor 当前是 ${current}，脚本固定为 ${COMMIT}。`);
  console.error("如需升级，请改 COMMIT 并与 NOTICE.md 一起提交，再重新验证识别回归。");
  process.exit(1);
}

for (const file of FILES) {
  const from = join(vendor, "src/omr", file);
  if (!existsSync(from)) {
    console.error(`上游缺文件：${file}`);
    process.exit(1);
  }
  copyFileSync(from, join(target, file));
  console.log(`同步 ${file}`);
}

// 记录上游版本，便于排查「本地改了什么」。
const header = readFileSync(join(target, "runtime.ts"), "utf8").split("\n").slice(0, 3).join("\n");
console.log(`完成：${FILES.length} 个文件，上游 ${COMMIT.slice(0, 12)}。`);
console.log(`本地规则需手动合并上游更新：${LOCAL_RULE_FILES.join("、")}。`);
console.log(header);
