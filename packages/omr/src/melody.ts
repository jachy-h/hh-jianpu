// 只走旋律的后端：去掉歌词、和弦、页眉文字识别。
// 用于「先出可播放的旋律初稿、歌词稍后补齐」的两阶段流程，或在低端设备上省掉约 90% 的 OCR。
import type { OcrBackend } from "./engine/ocr";
import { paddleOcrBackend } from "./engine/paddleocr";

/** 去掉任意后端上的文本能力，保留数字、小节线等结构识别。 */
export function melodyOnly(backend: OcrBackend): OcrBackend {
  const rest: Record<string, unknown> = { ...backend };
  for (const key of ["recognizeTexts", "recognizeTextsPos", "recognizeRegion", "rankTextChars"]) delete rest[key];
  return rest as unknown as OcrBackend;
}

export function melodyOnlyBackend(): OcrBackend {
  return melodyOnly(paddleOcrBackend());
}
