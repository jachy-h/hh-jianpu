// 识别主链的浏览器入口：图片字节 → jpeditor 的 RecognizedScore + 灰度图 + 分段耗时。
// 平台能力通过 runtime/ 注入；宿主先调用 installBrowser() 与 configureAssets()。
import { decodeToImage } from "./engine/decode";
import { recognizeJianpu } from "./engine/jianpu";
import { omrProfile, omrProfileReset, paddleOcrBackend } from "./engine/paddleocr";
import { rgbaToBinary, toGray } from "./engine/preprocess";
import type { OcrBackend } from "./engine/ocr";
import type { Binary, RecognizedScore } from "./engine/types";
import { createProgressReporter, type OmrProgressListener } from "./progress";

export interface EngineResult {
  /** 二值图（宽高已按 2200 上限缩放）。 */
  bin: Binary;
  /** 灰度图，供几何复核使用。 */
  gray: { data: Uint8Array; width: number; height: number };
  /** jpeditor 的识别结果。 */
  score: RecognizedScore;
  /** 分段耗时（毫秒）。 */
  timings: { decode: number; recognize: number; infer: number; ctc: number; geometry: number; calls: number };
}

export interface EngineOptions {
  /** 自定义 OCR 后端；默认 PaddleOCR。 */
  backend?: OcrBackend;
  /** 可选的识别进度回调；不传时行为与旧版完全一致。 */
  onProgress?: OmrProgressListener;
}

/** 图片字节 → 识别结果（不含几何复核与融合）。 */
export async function recognizeEngine(
  bytes: Uint8Array,
  mime?: string,
  options: EngineOptions = {},
): Promise<EngineResult> {
  const report = createProgressReporter(options.onProgress);
  report('decode', 0.01, '正在读取图片');
  const startDecode = performance.now();
  const rgba = await decodeToImage(bytes, mime);
  const bin = rgbaToBinary(rgba.data, rgba.width, rgba.height);
  const gray = { data: toGray(rgba.data, rgba.width, rgba.height), width: rgba.width, height: rgba.height };
  const decode = performance.now() - startDecode;
  report('decode', 0.06, '正在准备谱面');

  omrProfileReset();
  const startRecognize = performance.now();
  report('recognize', 0.08, '正在识别谱面');
  const score = await recognizeJianpu(bin, options.backend ?? paddleOcrBackend(), (fraction, label) => {
    report('recognize', 0.08 + fraction * 0.9, label);
  });
  const recognize = performance.now() - startRecognize;
  const profile = omrProfile();
  report('assemble', 0.99, '识别完成');

  return {
    bin,
    gray,
    score,
    timings: {
      decode,
      recognize,
      infer: profile.infer,
      ctc: profile.ctc,
      geometry: Math.max(0, recognize - profile.infer - profile.ctc),
      calls: profile.calls,
    },
  };
}
