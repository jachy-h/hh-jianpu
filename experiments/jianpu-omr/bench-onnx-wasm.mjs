// 在 Node 里用 onnxruntime-web 的**单线程 wasm**后端量模型耗时，作为浏览器侧的下界估计。
//
//   node experiments/jianpu-omr/bench-onnx-wasm.mjs <rec.onnx> [标签]
//
// 依次跑：歌词条 48×320、数字批 16×48×48、长条 48×2048。每组预热一次，取 3 次最优。
import { readFileSync, statSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const vendor = join(here, "vendor/jpeditor");
const dist = join(vendor, "node_modules/onnxruntime-web/dist");

const model = process.argv[2];
if (!model) {
  console.error("用法：node bench-onnx-wasm.mjs <rec.onnx> [标签]");
  process.exit(1);
}
const file = resolve(process.cwd(), model);
const label = process.argv[3] ?? file.split("/").pop();

const ort = await import(pathToFileURL(join(dist, "ort.wasm.bundle.min.mjs")).href);
ort.env.logLevel = "error";
ort.env.wasm.numThreads = 1;
ort.env.wasm.wasmPaths = pathToFileURL(dist + "/").href;

const session = await ort.InferenceSession.create(readFileSync(file), { executionProviders: ["wasm"] });
const input = session.inputNames[0];
const size = (statSync(file).size / 1048576).toFixed(1);
console.log(`${label}: ${size} MiB`);

async function bench(dims, warm = 1, times = 3) {
  const count = dims.reduce((a, b) => a * b, 1);
  const feeds = {};
  feeds[input] = new ort.Tensor("float32", new Float32Array(count), dims);
  for (let i = 0; i < warm; i += 1) await session.run(feeds);
  let best = Infinity;
  for (let i = 0; i < times; i += 1) {
    const started = performance.now();
    await session.run(feeds);
    best = Math.min(best, performance.now() - started);
  }
  console.log(`  ${dims.join("×")}: ${best.toFixed(0)} ms（${(best / dims[0]).toFixed(1)} ms/条）`);
}

await bench([1, 3, 48, 320]);
await bench([16, 3, 48, 48], 1, 2);
await bench([1, 3, 48, 2048], 1, 2);
