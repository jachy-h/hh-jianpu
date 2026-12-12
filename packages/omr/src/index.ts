// 简谱图片识别：共享入口。浏览器宿主先 `installBrowser()` + `configureAssets(...)`，
// 再调 `recognizeDocument(bytes, mime)` 拿到可直接填进编辑器的源码与行坐标。
//
// 目前只把 jpeditor 的识别主链与序列化搬了过来；OpenCV 几何复核与融合仍在服务端，
// P2 会把它们移植进同一包。
import { setOmrRuntime } from "./engine/runtime";
import { browserRuntime } from "./engine/runtime.browser";
import { installBrowserDecoder } from "./engine/decode.browser";

export { configureAssets } from "./assets";
export type { OmrAssetUrls } from "./assets";

/** 装配浏览器运行时与解码器。应用启动或首次进入识谱时调用一次。 */
export function installBrowser(): void {
  installBrowserDecoder();
  setOmrRuntime(browserRuntime);
}

/** 预热模型。 */
export async function warmup(models: ("rec" | "det")[] = ["rec", "det"]): Promise<void> {
  await Promise.all(models.map((model) => browserRuntime.prepare(model)));
}

export { recognizeEngine } from "./recognize";
export type { EngineOptions, EngineResult } from "./recognize";
export type { OmrProgress, OmrProgressListener, OmrStage } from "./progress";
export { recognizeDocument } from "./document";
export type { DocumentResult, DocumentRow } from "./document";
export { serializeScore } from "./fuse/serialize";
export type { SerializedRow, SerializedScore } from "./fuse/serialize";
export { melodyOnlyBackend } from "./melody";
export { paddleOcrBackend, omrProfile, omrProfileReset } from "./engine/paddleocr";
export type { OcrBackend } from "./engine/ocr";
export type { RecognizedScore, Binary } from "./engine/types";
