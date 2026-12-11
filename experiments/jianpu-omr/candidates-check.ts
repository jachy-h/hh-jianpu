// 用 Python 的候选图输出校验 TypeScript 移植。
//
//   node --import tsx experiments/jianpu-omr/candidates-check.ts <dump-dir>
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { faintBarCandidate, printedCandidate } from "../../packages/omr/src/geometry/candidates";

const dir = process.argv[2];
if (!dir) {
  console.error("用法：node --import tsx candidates-check.ts <dump-dir>");
  process.exit(1);
}

const meta = JSON.parse(readFileSync(join(dir, "python.json"), "utf8")) as { width: number; height: number };
const gray = new Uint8Array(readFileSync(join(dir, "gray.raw")));
const input = { data: gray, width: meta.width, height: meta.height };

const expectedPrinted = JSON.parse(readFileSync(join(dir, "printed.json"), "utf8")) as {
  beams: number[][]; edge_curves: unknown[]; parentheses: unknown[];
};
const printed = printedCandidate(input);
const expectedRaw = new Uint8Array(readFileSync(join(dir, "printed.raw")));
let diff = 0;
for (let i = 0; i < expectedRaw.length; i += 1) if (expectedRaw[i] !== printed.image.data[i]) diff += 1;
console.log(`printed 像素差异 ${diff}/${expectedRaw.length}（${(diff / expectedRaw.length * 100).toFixed(2)}%）`);
console.log(`beams py ${expectedPrinted.beams.length} / ts ${printed.beams.length}`);
console.log(`edge_curves py ${expectedPrinted.edge_curves.length} / ts ${printed.edge_curves.length}`);
console.log(`parentheses py ${expectedPrinted.parentheses.length} / ts ${printed.parentheses.length}`);

const faintMeta = JSON.parse(readFileSync(join(dir, "faint.json"), "utf8")) as { present: boolean; curves?: unknown[] };
const faint = faintBarCandidate(input);
console.log(`faint py ${faintMeta.present ? "有" : "无"} / ts ${faint ? "有" : "无"}`);
if (faintMeta.present && faint) {
  const expectedRaw = new Uint8Array(readFileSync(join(dir, "faint.raw")));
  let diff = 0;
  for (let i = 0; i < expectedRaw.length; i += 1) if (expectedRaw[i] !== faint.image.data[i]) diff += 1;
  console.log(`faint 像素差异 ${diff}/${expectedRaw.length}（${(diff / expectedRaw.length * 100).toFixed(2)}%）`);
  console.log(`curves py ${faintMeta.curves?.length ?? 0} / ts ${faint.curves.length}`);
}
