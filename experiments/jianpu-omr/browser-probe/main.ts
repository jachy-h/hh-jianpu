// P0 原型：浏览器内跑共享包 @hh-jianpu/omr 的识别主链，量耗时/内存。
import {
  configureAssets,
  installBrowser,
  melodyOnlyBackend,
  paddleOcrBackend,
  recognizeEngine,
} from "../../../packages/omr/src/index";
import { browserRuntime } from "../../../packages/omr/src/engine/runtime.browser";
import { setOmrRuntime, type OmrRuntime } from "../../../packages/omr/src/engine/runtime";
import type { OcrBackend } from "../../../packages/omr/src/engine/ocr";
import type { RecognizedScore } from "../../../packages/omr/src/engine/types";
import sampleUrl from "../因为爱情-简谱.png?url";

installBrowser();
// 原型直接复用 vendored jpeditor 的 public 目录。
configureAssets({
  rec: "/redist/ocr/ch_PP-OCRv6_small_rec_infer.onnx",
  det: "/redist/ocr/ch_PP-OCRv4_det_infer.onnx",
  dict: "/redist/ocr/ppocrv6_dict.txt",
});

// 记录每次推理的模型与形状：判断整页耗时到底是 det 还是 rec 花掉的。
const inferences: { model: string; ms: number; dims: number[] }[] = [];
const traced: OmrRuntime = {
  prepare: (model) => browserRuntime.prepare(model),
  run: async (model, chw, dims) => {
    const started = performance.now();
    const out = await browserRuntime.run(model, chw, dims);
    inferences.push({ model, ms: performance.now() - started, dims });
    return out;
  },
  loadDict: () => browserRuntime.loadDict(),
};
setOmrRuntime(traced);

const $ = <T extends HTMLElement>(id: string): T => {
  const node = document.getElementById(id);
  if (!node) throw new Error(`缺少元素 #${id}`);
  return node as T;
};

const fileInput = $<HTMLInputElement>("file");
const preview = $<HTMLImageElement>("preview");
const empty = $<HTMLParagraphElement>("empty");
const status = $<HTMLParagraphElement>("status");
const result = $<HTMLPreElement>("result");
const json = $<HTMLPreElement>("json");
const buttons = {
  sample: $<HTMLButtonElement>("sample"),
  warm: $<HTMLButtonElement>("warm"),
  run: $<HTMLButtonElement>("run"),
  repeat: $<HTMLButtonElement>("repeat"),
  copy: $<HTMLButtonElement>("copy"),
};
const skipLyrics = $<HTMLInputElement>("skip-lyrics");

interface Sample {
  name: string;
  mime: string;
  bytes: Uint8Array;
  url: string;
}

interface Report {
  env: Record<string, unknown>;
  image: { name: string; mime: string; bytes: number } | null;
  timings: { decode: number; recognize: number; infer: number; ctc: number; geometry: number; calls: number } | null;
  memory: { before: number | null; after: number | null } | null;
  score: Record<string, unknown> | null;
  inferences: { model: string; ms: number; dims: number[] }[];
  repeats?: { total: number }[];
  error?: string;
}

let sample: Sample | null = null;
let busy = false;
let lastReport: Report | null = null;
let previewUrl: string | null = null;

const setStatus = (text: string, error = false) => {
  status.textContent = text;
  status.classList.toggle("error", error);
};

const fmt = (ms: number) => `${Math.round(ms)} ms`;
const heap = (): number | null => {
  const memory = (performance as unknown as { memory?: { usedJSHeapSize?: number } }).memory;
  return typeof memory?.usedJSHeapSize === "number" ? memory.usedJSHeapSize : null;
};
const mb = (bytes: number | null) => (bytes == null ? "—" : `${(bytes / 1048576).toFixed(1)} MB`);

const env = () => ({
  userAgent: navigator.userAgent,
  hardwareConcurrency: navigator.hardwareConcurrency,
  deviceMemory: (navigator as unknown as { deviceMemory?: number }).deviceMemory ?? null,
  crossOriginIsolated: (globalThis as { crossOriginIsolated?: boolean }).crossOriginIsolated ?? false,
  sharedArrayBuffer: typeof SharedArrayBuffer !== "undefined",
  offscreenCanvas: typeof OffscreenCanvas !== "undefined",
  createImageBitmap: typeof createImageBitmap !== "undefined",
});

$("env").textContent = [
  `${navigator.hardwareConcurrency ?? "?"} 核`,
  `跨源隔离 ${env().crossOriginIsolated ? "是" : "否（单线程）"}`,
  `${navigator.userAgent.replace(/^Mozilla\/5\.0 /, "").slice(0, 96)}`,
].join(" · ");

function showSample(next: Sample) {
  sample = next;
  preview.hidden = false;
  empty.hidden = true;
  if (previewUrl) URL.revokeObjectURL(previewUrl);
  previewUrl = next.url;
  preview.src = next.url;
  buttons.run.disabled = false;
  buttons.repeat.disabled = false;
  setStatus(`已载入 ${next.name}（${(next.bytes.length / 1024).toFixed(0)} KB）。点「开始识别」。`);
}

async function loadFile(file: File) {
  const bytes = new Uint8Array(await file.arrayBuffer());
  showSample({
    name: file.name,
    mime: file.type || "image/png",
    bytes,
    url: URL.createObjectURL(file),
  });
}

async function loadBuiltIn() {
  setStatus("下载内置样本…");
  const res = await fetch(sampleUrl);
  if (!res.ok) throw new Error(`内置样本加载失败：HTTP ${res.status}`);
  const blob = await res.blob();
  showSample({
    name: "因为爱情-简谱.png",
    mime: blob.type || "image/png",
    bytes: new Uint8Array(await blob.arrayBuffer()),
    url: URL.createObjectURL(blob),
  });
}

async function warm() {
  const t0 = performance.now();
  await Promise.all([browserRuntime.prepare("rec"), browserRuntime.prepare("det")]);
  setStatus(`模型已就绪（${fmt(performance.now() - t0)}，含 wasm 编译与 session 建立）。`);
}

function summarize(score: RecognizedScore) {
  const rows = score.rows.map((row, index) => {
    const digits = row.nums.map((note) => {
      const octave = note.octave > 0 ? "'".repeat(note.octave) : ",".repeat(-note.octave);
      const div = "/".repeat(Math.min(note.div, 2));
      return `${note.digit}${octave}${div}`;
    }).join(" ");
    return `#${index + 1}  y=${Math.round(row.topY)}..${Math.round(row.bottomY)}  notes=${row.nums.length}  bars=${row.barlineXs.length}\n  ${digits}`;
  });
  return {
    title: score.title ?? null,
    key: score.key,
    beats: score.beats,
    beatType: score.beatType,
    tempo: score.tempo ?? null,
    header: (score.headerRegions ?? []).map((region) => region.text.trim()).filter(Boolean),
    rows: score.rows.length,
    notes: score.rows.reduce((sum, row) => sum + row.nums.length, 0),
    text: rows.join("\n"),
  };
}

function activeBackend(): OcrBackend {
  return skipLyrics.checked ? melodyOnlyBackend() : paddleOcrBackend();
}

async function recognizeOnce(): Promise<Report> {
  if (!sample) throw new Error("请先选择图片。");
  const before = heap();
  inferences.length = 0;

  const { bin, score, timings } = await recognizeEngine(sample.bytes, sample.mime, { backend: activeBackend() });
  const after = heap();

  const summary = summarize(score);

  $("t-decode").textContent = fmt(timings.decode);
  $("t-total").textContent = fmt(timings.recognize);
  $("t-infer").textContent = fmt(timings.infer);
  $("t-ctc").textContent = fmt(timings.ctc);
  $("t-geom").textContent = fmt(timings.geometry);
  $("calls").textContent = String(timings.calls);
  $("heap").textContent = mb(after);
  $("pixels").textContent = `${bin.w}×${bin.h}`;
  result.textContent = summary.text;

  return {
    env: env(),
    image: { name: sample.name, mime: sample.mime, bytes: sample.bytes.length },
    timings,
    memory: { before, after },
    score: { ...summary, text: undefined },
    inferences: [...inferences],
  };
}

async function run(times = 1) {
  if (busy || !sample) return;
  busy = true;
  buttons.run.disabled = true;
  buttons.repeat.disabled = true;
  buttons.sample.disabled = true;
  fileInput.disabled = true;
  const started = performance.now();
  const ticker = window.setInterval(() => {
    setStatus(`识别中… ${((performance.now() - started) / 1000).toFixed(1)} s`);
  }, 200);
  try {
    const reports: Report[] = [];
    for (let i = 0; i < times; i += 1) {
      reports.push(await recognizeOnce());
    }
    lastReport = reports.length === 1
      ? reports[0]
      : { ...reports[reports.length - 1], repeats: reports.map((report) => ({ total: (report.timings?.decode ?? 0) + (report.timings?.recognize ?? 0) })) };
    json.textContent = JSON.stringify(lastReport, null, 2);
    buttons.copy.disabled = false;
    const total = (lastReport.timings?.decode ?? 0) + (lastReport.timings?.recognize ?? 0);
    setStatus(`完成：整页 ${fmt(total)}（识别 ${fmt(lastReport.timings?.recognize ?? 0)}）。`);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    setStatus(`识别失败：${message}`, true);
    json.textContent = JSON.stringify({ error: message, env: env() }, null, 2);
  } finally {
    window.clearInterval(ticker);
    busy = false;
    buttons.run.disabled = !sample;
    buttons.repeat.disabled = !sample;
    buttons.sample.disabled = false;
    fileInput.disabled = false;
  }
}

fileInput.addEventListener("change", () => {
  const file = fileInput.files?.[0];
  if (!file) return;
  void loadFile(file).catch((error) => setStatus(`读取失败：${error instanceof Error ? error.message : error}`, true));
});

buttons.sample.addEventListener("click", () => {
  void loadBuiltIn().catch((error) => setStatus(String(error instanceof Error ? error.message : error), true));
});
buttons.warm.addEventListener("click", () => {
  buttons.warm.disabled = true;
  void warm().catch((error) => setStatus(String(error), true)).finally(() => { buttons.warm.disabled = false; });
});
buttons.run.addEventListener("click", () => void run(1));
buttons.repeat.addEventListener("click", () => void run(3));
buttons.copy.addEventListener("click", () => {
  if (!lastReport) return;
  void navigator.clipboard.writeText(JSON.stringify(lastReport, null, 2))
    .then(() => setStatus("报告已复制到剪贴板。"))
    .catch((error) => setStatus(`复制失败：${error instanceof Error ? error.message : error}`, true));
});
