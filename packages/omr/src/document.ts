// 识别结果 → 页面可直接使用的整页初稿：源码、逐行文本、行坐标与疑点。
//
// 编排顺序对齐 experiments/jianpu-omr/eval/local.mjs 的 recognize()：
//   jpeditor 初稿 → 几何复核 → 淡小节线对比度候选（条件重跑）→ 印刷谱候选（条件重跑）
//   → 括号乐句修复 → 序列化。
import type { EngineOptions } from "./recognize";
import { decodeToImage } from "./engine/decode";
import { rgbaToBinary, toGray } from "./engine/preprocess";
import { recognizeJianpu } from "./engine/jianpu";
import { omrProfile, omrProfileReset, paddleOcrBackend } from "./engine/paddleocr";
import { melodyOnly } from "./melody";
import type { OcrBackend } from "./engine/ocr";
import type { RecognizedScore, StaffRow } from "./engine/types";
import { recognizeGeometry, type GeometryRow } from "./geometry/recognize";
import { maskFingeringCards } from "./geometry/fingering";
import { faintBarCandidate, printedCandidate, type ContrastCandidate, type PrintedCandidate } from "./geometry/candidates";
import { pairedSamePitchArches, recheckPrintedText, serializeScore } from "./fuse/serialize";
import { protectedMeasureIndexes, recognizePrintedGroups } from "./fuse/printed-repair";
import { createProgressReporter } from "./progress";

export interface DocumentRow {
  /** 行框上沿，按图片高度归一化到 0–1。 */
  readonly top: number;
  /** 行框下沿。 */
  readonly bottom: number;
  readonly issues: readonly string[];
  /** 当前语法无法表达的连音符等，供页面保留对应小节。 */
  readonly protectedMeasures?: { readonly count: number; readonly indexes: readonly number[] };
}

export interface DocumentResult {
  readonly source: string;
  readonly rows: DocumentRow[];
  readonly issues: string[];
  readonly engine: { readonly omr: string; readonly rules: string; readonly geometry: boolean; readonly model: string | null };
  readonly timings: {
    decode: number;
    recognize: number;
    infer: number;
    ctc: number;
    geometry: number;
    calls: number;
    /** 候选图筛选（只跑旋律）的耗时。 */
    screening?: number;
  };
}

const keyMark = /^1\s*[=＝]\s*([A-G])\s*([#♯b♭]?)$/i;

const headerTexts = (score: RecognizedScore) => (score.headerRegions ?? []).map((region) => region.text.trim());

function interiorBars(rows: StaffRow[]): number {
  let count = 0;
  for (const row of rows) {
    if (row.nums.length < 2) continue;
    const first = row.nums[0].bbox.x + row.nums[0].bbox.w / 2;
    const lastNote = row.nums[row.nums.length - 1];
    const last = lastNote.bbox.x + lastNote.bbox.w / 2;
    count += row.barlineXs.filter((x) => x > first && x < last).length;
  }
  return count;
}

/** 图片字节 → 整页初稿。 */
export async function recognizeDocument(
  bytes: Uint8Array,
  mime?: string,
  options: EngineOptions = {},
): Promise<DocumentResult> {
  const backend: OcrBackend = options.backend ?? paddleOcrBackend();
  const report = createProgressReporter(options.onProgress);
  report('decode', 0.01, '正在读取图片');
  const decodeStart = performance.now();
  const rgba = maskFingeringCards(await decodeToImage(bytes, mime));
  const bin = rgbaToBinary(rgba.data, rgba.width, rgba.height);
  const gray = { data: toGray(rgba.data, rgba.width, rgba.height), width: rgba.width, height: rgba.height };
  const decodeMs = performance.now() - decodeStart;
  report('decode', 0.06, '正在准备谱面');

  // 几何复核：与 jpeditor 独立的一条识别路径。
  report('geometry', 0.08, '正在分析谱行');
  const geometry: GeometryRow[] = recognizeGeometry(gray);
  report('geometry', 0.14, '谱行分析完成');

  // 候选图筛选只跑旋律：行数与内小节线都不依赖歌词，选完只跑一遍完整识别。
  const screenBackend = melodyOnly(backend);
  const screenStart = performance.now();
  report('screening', 0.15, '正在筛选旋律');
  const baseScreen = await recognizeJianpu(bin, screenBackend, (fraction) => {
    report('screening', 0.15 + fraction * 0.1, '正在筛选旋律');
  });
  const contrast = faintBarCandidate(gray);
  let chosen = bin;
  let usedContrast: ContrastCandidate | undefined;
  if (contrast) {
    report('screening', 0.26, '正在对比淡小节线');
    const alternate = await recognizeJianpu(contrast.image, screenBackend, (fraction) => {
      report('screening', 0.26 + fraction * 0.06, '正在对比淡小节线');
    }).catch(() => null);
    if (alternate && alternate.rows.length >= baseScreen.rows.length
        && interiorBars(alternate.rows) > interiorBars(baseScreen.rows)) {
      chosen = contrast.image;
      usedContrast = contrast;
    }
  }
  const screeningMs = performance.now() - screenStart;
  report('screening', 0.33, '旋律筛选完成');

  omrProfileReset();
  const recognizeStart = performance.now();
  report('recognize', 0.34, '正在识别音符与歌词');
  const score = await recognizeJianpu(chosen, backend, (fraction, label) => {
    report('recognize', 0.34 + fraction * 0.42, label);
  });
  const recognizeMs = performance.now() - recognizeStart;
  report('recognize', 0.76, '正在复核');
  const profile = omrProfile();
  const timings = {
    decode: decodeMs,
    recognize: recognizeMs,
    infer: profile.infer,
    ctc: profile.ctc,
    geometry: Math.max(0, recognizeMs - profile.infer - profile.ctc),
    calls: profile.calls,
    screening: screeningMs,
  };

  const detectedRows = score.rows.filter((row) => row.nums.length);
  if (!detectedRows.length) {
    throw new Error("没有找到清晰的简谱行。请裁去边框或换一张清晰图片。");
  }

  // 印刷谱候选：自适应阈值那一路。减时线/括号始终可用；文字复核通过后才采用它的调号/歌词。
  const preparedPrinted = printedCandidate(gray);
  let printed: PrintedCandidate | undefined;
  let alternateRows: StaffRow[] | undefined;
  report('verify', 0.77, '正在复核印刷谱');
  if (!usedContrast && !score.tempo && headerTexts(score).some((text) => keyMark.test(text))) {
    const alternate = await recognizeJianpu(preparedPrinted.image, backend, (fraction, label) => {
      report('verify', 0.77 + fraction * 0.07, `复核：${label}`);
    }).catch(() => null);
    if (alternate && recheckPrintedText(score, alternate)) {
      printed = preparedPrinted;
      alternateRows = alternate.rows.filter((row) => row.nums.length);
    }
  }
  report('verify', 0.85, '复核完成');

  report('assemble', 0.86, '正在整理初稿');
  const rows = recognizePrintedGroups(detectedRows, preparedPrinted.parentheses, { alternateRows, geometry });
  const pairedTies = pairedSamePitchArches(rows, printed?.edge_curves);
  const serialized = serializeScore({ ...score, rows }, {
    geometry,
    contrast: usedContrast,
    printed: printed ?? preparedPrinted,
    pairedTies,
  });
  report('assemble', 0.94, '正在生成简谱');

  // 非谱面图片（照片、图表）常被切出若干“音符”但没有小节线，给一条明确提示而不是让用户面对乱码。
  if (!detectedRows.some((row) => row.barlineXs.length)) {
    serialized.issues.push("没有检测到小节线，图片可能不是简谱，请核对。");
  }

  const height = Math.max(1, bin.h);
  report('assemble', 0.97, '正在校准谱行位置');
  const documentRows = serialized.rows.map((row, index) => {
    const nums = rows[index]?.nums ?? [];
    if (!nums.length) return { top: 0, bottom: 1, issues: row.issues };
    const noteHeight = Math.max(...nums.map((note) => note.bbox.h));
    const top = Math.min(...nums.map((note) => note.bbox.y));
    const bottom = Math.max(...nums.map((note) => note.bbox.y + note.bbox.h));
    const previous = rows[index - 1]?.bottomY ?? 0;
    const next = rows[index + 1]?.topY ?? height;
    return {
      top: Math.max(0, Math.min(top, Math.max(previous, top - 2.4 * noteHeight))) / height,
      bottom: Math.min(height, Math.max(bottom, Math.min(next, bottom + 1.5 * noteHeight))) / height,
      issues: row.issues,
      protectedMeasures: protectedMeasureIndexes(rows[index]),
    };
  });

  report('assemble', 0.99, '识别完成');
  return {
    source: serialized.source,
    rows: documentRows,
    issues: serialized.issues,
    engine: { omr: "jpeditor@4147f58", rules: "browser-p2", geometry: true, model: null },
    timings,
  };
}
