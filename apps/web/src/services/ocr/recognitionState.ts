import type { OmrProgress } from '@hh-jianpu/omr';
import { recognizeInBrowser } from './browser-engine';
import { loadRecognitionImage } from './recognitionImage';
import { recordTimingSample } from './timing';
import { validateImage } from './preprocessor';
import type { OCRError, OCRResult, OCRStatus } from './types';

export interface RecognitionState {
  ocrStatus: OCRStatus;
  ocrResult: OCRResult | null;
  ocrDraft: OCRResult | null;
  ocrError: OCRError | null;
  /** 当前识别的真实阶段进度，供等待层显示。 */
  ocrProgress: OmrProgress | null;
  /** 预处理后的图片像素数，用于估算识别耗时。 */
  ocrImagePixels: number | null;
  recognizeImage: (file: File) => Promise<{ preview: Blob; name: string } | null>;
  clearOCRState: () => void;
}

const emptyRecognition = {
  ocrStatus: 'idle',
  ocrResult: null,
  ocrDraft: null,
  ocrError: null,
  ocrProgress: null,
  ocrImagePixels: null,
} as const;

/** 单个编辑器识谱任务。取消时关闭 Worker 并丢弃迟到的阶段回调。 */
export function createRecognitionState(set: (patch: Partial<RecognitionState>) => void): RecognitionState {
  let recognitionRequest: AbortController | null = null;
  const clearOCRState = () => {
    recognitionRequest?.abort();
    recognitionRequest = null;
    set(emptyRecognition);
  };
  return {
    ...emptyRecognition,
    clearOCRState,
    recognizeImage: async (file: File) => {
      clearOCRState();
      const invalid = validateImage(file);
      if (invalid) {
        set({ ocrStatus: 'error', ocrError: invalid });
        return null;
      }

      const controller = new AbortController();
      recognitionRequest = controller;
      const { signal } = controller;
      const started = Date.now();
      try {
        set({ ocrStatus: 'preprocessing' });
        const image = await loadRecognitionImage(file);
        if (signal.aborted) return null;
        const pixels = image.canvas.width * image.canvas.height;
        set({ ocrStatus: 'recognizing', ocrImagePixels: pixels });
        const draft = await recognizeInBrowser(image.preview, {
          signal,
          onMelody: (melody) => {
            if (!signal.aborted) set({
              ocrDraft: { source: melody.source, warnings: [...melody.issues], duration: Date.now() - started },
            });
          },
          onProgress: (progress) => {
            if (!signal.aborted) set({ ocrProgress: progress });
          },
        });
        if (signal.aborted) return null;
        set({ ocrStatus: 'postprocessing' });
        recordTimingSample({ pixels, totalMs: Date.now() - started, at: Date.now() });
        const result: OCRResult = {
          source: draft.source,
          warnings: [...draft.issues],
          duration: Date.now() - started,
        };
        set({ ocrStatus: 'done', ocrResult: result, ocrError: null, ocrProgress: null });
        return { preview: image.preview, name: image.name };
      } catch (error) {
        if (signal.aborted) return null;
        set({
          ocrStatus: 'error',
          ocrError: {
            code: 'API_ERROR',
            message: error instanceof Error ? error.message : '识别失败，请重试。',
          } satisfies OCRError,
          ocrResult: null,
          ocrProgress: null,
        });
        return null;
      } finally {
        if (recognitionRequest === controller) recognitionRequest = null;
      }
    },
  };
}
