// Node 侧 OMR 运行时：onnxruntime-node（原生 CPU 后端）。
//
// **只有这个文件碰 onnxruntime-node 与 fs**，不能进浏览器入口的 import 链。
// 模型目录由 `OMR_MODELS` 指定（含 rec/det/dict 三个文件）。
//
// 线程策略来自上游实测：单张小图开多线程反被调度开销吃掉，成批或整片才填得满多核。
import { readFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import { join } from "node:path";
import type { OmrRunOut, OmrRuntime } from "./runtime";

const REC_FILE = "ch_PP-OCRv6_small_rec_infer.onnx";
const DET_FILE = "ch_PP-OCRv4_det_infer.onnx";
const DICT_FILE = "ppocrv6_dict.txt";

function modelDir(): string {
  const dir = process.env.OMR_MODELS;
  if (!dir) throw new Error(`Node 识谱需要设置 OMR_MODELS，指向含 ${DICT_FILE} 的模型目录。`);
  if (!existsSync(join(dir, DICT_FILE))) throw new Error(`OMR_MODELS 指向的目录缺少 ${DICT_FILE}：${dir}`);
  return dir;
}

const THREADS = Math.max(1, Number(process.env.OMR_THREADS) || 4);
const THREAD_MODE = (() => {
  const value = (process.env.OMR_THREAD_MODE ?? "auto").toLowerCase();
  return value === "always" || value === "single" ? value : "auto";
})();

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Session = any;
const sessions = new Map<string, Promise<Session>>();
// eslint-disable-next-line @typescript-eslint/no-explicit-any
let ortModule: any = null;

async function ort(): Promise<typeof ortModule> {
  if (!ortModule) {
    // tsx / 不同 ESM 互操作下 default 可能不存在，取命名空间本身作为回退。
    const loaded = await import("onnxruntime-node");
    ortModule = (loaded as { default?: unknown }).default ?? loaded;
  }
  return ortModule;
}

function session(model: "rec" | "det", threads: number): Promise<Session> {
  const key = `${model}@${threads}`;
  let promise = sessions.get(key);
  if (!promise) {
    promise = (async () => {
      const runtime = await ort();
      return runtime.InferenceSession.create(join(modelDir(), model === "det" ? DET_FILE : REC_FILE), {
        intraOpNumThreads: threads,
        executionProviders: ["cpu"],
      });
    })();
    sessions.set(key, promise);
  }
  return promise;
}

function pickThreads(dims: number[]): number {
  if (THREADS <= 1 || THREAD_MODE === "single") return 1;
  if (THREAD_MODE === "always") return THREADS;
  const count = dims.reduce((a, b) => a * b, 1);
  return dims[0] > 1 || count >= 1_000_000 ? THREADS : 1;
}

export const nodeRuntime: OmrRuntime = {
  async prepare(model) {
    await session(model, model === "det" ? THREADS : pickThreads([1, 3, 48, 320]));
  },
  async run(model, chw, dims): Promise<OmrRunOut> {
    const runtime = await ort();
    const sess = await session(model, pickThreads(dims));
    const feeds: Record<string, unknown> = {};
    feeds[sess.inputNames[0]] = new runtime.Tensor("float32", chw, dims);
    const out = (await sess.run(feeds))[sess.outputNames[0]];
    return { data: out.data as Float32Array, dims: out.dims as number[] };
  },
  async loadDict() {
    return readFile(join(modelDir(), DICT_FILE), "utf-8");
  },
};
