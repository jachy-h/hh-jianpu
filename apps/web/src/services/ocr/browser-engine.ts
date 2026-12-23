// 浏览器内识谱的客户端：复用同一个 Worker，模型与 ORT session 只建一次。
// 取消时终止 Worker（wasm 推理无法中途停止），下一次识别会重新建。
import type { OmrProgress } from '@hh-jianpu/omr';
import type { RecognitionDraft } from './recognitionTypes';

interface WorkerResult {
  readonly type: 'result' | 'melody';
  readonly result: RecognitionDraft;
}

interface WorkerProgress {
  readonly type: 'progress';
  readonly progress: OmrProgress;
}

interface WorkerError {
  readonly type: 'error';
  readonly message: string;
}

interface WorkerModelCache {
  readonly type: 'model-cache';
  readonly hit: boolean;
}

export interface BrowserRecognizeOptions {
  readonly signal?: AbortSignal;
  readonly melodyOnly?: boolean;
  readonly onMelody?: (draft: RecognitionDraft) => void;
  readonly onProgress?: (progress: OmrProgress) => void;
  readonly onModelCache?: (hit: boolean) => void;
}

let sharedWorker: Worker | null = null;
let busy = false;

function createWorker(): Worker {
  return new Worker(new URL('./browser-engine.worker.ts', import.meta.url), { type: 'module' });
}

/** 在浏览器 Worker 里识别一张图。同一时间只允许一个任务。 */
export function recognizeInBrowser(image: Blob, options: BrowserRecognizeOptions = {}): Promise<RecognitionDraft> {
  const { signal, melodyOnly, onProgress, onMelody, onModelCache } = options;
  if (busy) return Promise.reject(new Error('上一次识别还没结束。'));
  if (signal?.aborted) return Promise.reject(new DOMException('识别已取消。', 'AbortError'));

  const worker = sharedWorker ?? createWorker();
  sharedWorker = worker;
  busy = true;

  return new Promise<RecognitionDraft>((resolve, reject) => {
    let settled = false;
    const cleanup = (terminate: boolean) => {
      if (settled) return false;
      settled = true;
      busy = false;
      signal?.removeEventListener('abort', abort);
      worker.onmessage = null;
      worker.onerror = null;
      if (terminate) {
        worker.terminate();
        if (sharedWorker === worker) sharedWorker = null;
      }
      return true;
    };
    const abort = () => {
      cleanup(true);
      reject(new DOMException('识别已取消。', 'AbortError'));
    };
    signal?.addEventListener('abort', abort);

    worker.onmessage = (event: MessageEvent<WorkerResult | WorkerProgress | WorkerError | WorkerModelCache>) => {
      if (settled) return;
      if (event.data.type === 'model-cache') {
        onModelCache?.(event.data.hit);
        return;
      }
      if (event.data.type === 'progress') {
        onProgress?.(event.data.progress);
        return;
      }
      if (event.data.type === 'melody') {
        onMelody?.(event.data.result);
        return;
      }
      if (!cleanup(false)) return;
      if (event.data.type === 'result') resolve(event.data.result);
      else if (event.data.type === 'error') reject(new Error(event.data.message));
    };
    worker.onerror = (event) => {
      if (!cleanup(true)) return;
      reject(new Error(event.message || '浏览器内识别失败。'));
    };

    void image.arrayBuffer().then(
      (bytes) => {
        if (settled) return;
        try {
          worker.postMessage({ bytes, mime: image.type || 'image/png', melodyOnly, progressive: Boolean(onMelody) }, [bytes]);
        } catch (error) {
          if (cleanup(true)) reject(error);
        }
      },
      (error) => {
        if (!cleanup(true)) return;
        reject(error instanceof Error ? error : new Error('无法读取图片。'));
      },
    );
  });
}
