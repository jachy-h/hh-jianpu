import type { OmrProgress } from '@hh-jianpu/omr';
import { recognizeInBrowser } from './browser-engine';
import { loadRecognitionImage } from './recognitionImage';
import { recordTimingSample } from './timing';
import { validateImage } from './preprocessor';
import type { OCRError, OCRResult, OCRStatus } from './types';
import { beginProductTask, finishProductTask, recordProductRecognitionApplied, type ProductAttempt } from '../productAnalytics';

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
  recordOCRApplied: () => void;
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
  let recognitionAttempt: ProductAttempt | undefined;
  const clearOCRState = () => {
    recognitionRequest?.abort();
    recognitionRequest = null;
    finishProductTask(recognitionAttempt, 'cancel');
    recognitionAttempt = undefined;
    set(emptyRecognition);
  };
  return {
    ...emptyRecognition,
    clearOCRState,
    recordOCRApplied: () => recordProductRecognitionApplied(recognitionAttempt),
    recognizeImage: async (file: File) => {
      clearOCRState();
      const attempt = beginProductTask('recognition');
      recognitionAttempt = attempt;
      const invalid = validateImage(file);
      if (invalid) {
        finishProductTask(attempt, 'failure', { reason: 'invalid_image' });
        set({ ocrStatus: 'error', ocrError: invalid });
        return null;
      }

      const controller = new AbortController();
      recognitionRequest = controller;
      const { signal } = controller;
      const started = Date.now();
      let cache: 'warm' | 'cold' | 'unknown' = 'unknown';
      let loadingModel = false;
      try {
        set({ ocrStatus: 'preprocessing' });
        const image = await loadRecognitionImage(file);
        if (signal.aborted) return null;
        const pixels = image.canvas.width * image.canvas.height;
        set({ ocrStatus: 'recognizing', ocrImagePixels: pixels });
        const draft = await recognizeInBrowser(image.preview, {
          signal,
          onMelody: (melody) => {
            if (signal.aborted) return;
            set({ ocrDraft: { source: melody.source, warnings: [...melody.issues], duration: Date.now() - started } });
            if (melody.source.trim()) finishProductTask(attempt, 'success', { cache });
          },
          onModelCache: hit => {
            if (cache !== 'cold') cache = hit ? 'warm' : 'cold';
            loadingModel = true;
          },
          onProgress: (progress) => {
            if (progress.stage === 'verify' || progress.stage === 'assemble') loadingModel = false;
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
        if (result.source.trim()) finishProductTask(attempt, 'success', { cache });
        else finishProductTask(attempt, 'failure', { reason: 'processing', cache });
        return { preview: image.preview, name: image.name };
      } catch (error) {
        if (signal.aborted) return null;
        const reason = error instanceof DOMException && error.name === 'TimeoutError' ? 'timeout'
          : loadingModel ? 'model' : 'processing';
        finishProductTask(attempt, 'failure', { reason, cache });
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
