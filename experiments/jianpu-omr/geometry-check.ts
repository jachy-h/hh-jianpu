// 用 Python 几何识别的输出（geometry-dump.py）校验 TypeScript 移植。
//
//   node --import tsx experiments/jianpu-omr/geometry-check.ts <dump-dir>
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { recognizeGeometry } from "../../packages/omr/src/geometry/recognize";

const dir = process.argv[2];
if (!dir) {
  console.error("用法：node --import tsx geometry-check.ts <dump-dir>");
  process.exit(1);
}

const expected = JSON.parse(readFileSync(join(dir, "python.json"), "utf8")) as {
  width: number; height: number; rows: { source: string; flags: string[]; bar_xs: number[]; center_y: number; height: number }[];
};
const gray = new Uint8Array(readFileSync(join(dir, "gray.raw")));
const actual = recognizeGeometry({ data: gray, width: expected.width, height: expected.height });

let mismatches = 0;
const count = Math.max(expected.rows.length, actual.length);
for (let i = 0; i < count; i += 1) {
  const py = expected.rows[i];
  const ts = actual[i];
  if (!py || !ts) {
    mismatches += 1;
    console.log(`#${i + 1} 行数不一致：py=${py ? "有" : "无"} ts=${ts ? "有" : "无"}`);
    continue;
  }
  const same = py.source === ts.source
    && Math.abs(py.center_y - ts.center_y) <= 1.5
    && Math.abs(py.height - ts.height) <= 1.5
    && py.bar_xs.length === ts.bar_xs.length
    && py.bar_xs.every((value, k) => Math.abs(value - ts.bar_xs[k]) <= 1.5);
  if (!same) {
    mismatches += 1;
    console.log(`#${i + 1} 不一致`);
    if (py.source !== ts.source) console.log(`  py: ${py.source}\n  ts: ${ts.source}`);
    if (Math.abs(py.center_y - ts.center_y) > 1.5) console.log(`  center_y py=${py.center_y} ts=${ts.center_y}`);
    if (Math.abs(py.height - ts.height) > 1.5) console.log(`  height py=${py.height} ts=${ts.height}`);
    if (py.bar_xs.length !== ts.bar_xs.length || py.bar_xs.some((value, k) => Math.abs(value - ts.bar_xs[k]) > 1.5)) {
      console.log(`  bars py=${JSON.stringify(py.bar_xs)} ts=${JSON.stringify(ts.bar_xs)}`);
    }
  }
}
console.log(`行：py ${expected.rows.length} / ts ${actual.length}，不一致 ${mismatches}/${count}`);
if (mismatches) process.exitCode = 1;
