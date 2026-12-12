// 浏览器内识谱的客户端：复用同一个 Worker，模型与 ORT session 只建一次。
// 取消时终止 Worker（wasm 推理无法中途停止），下一次识别会重新建。
import type { OmrProgress } from '@hh-jianpu/omr';
import type { RecognitionDraft } from './recognition';

interface WorkerResult {
  readonly type: 'result';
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

export interface BrowserRecognizeOptions {
  readonly signal?: AbortSignal;
  readonly melodyOnly?: boolean;
  readonly onProgress?: (progress: OmrProgress) => void;
}

let sharedWorker: Worker | null = null;
let busy = false;

function createWorker(): Worker {
  return new Worker(new URL('./browser-engine.worker.ts', import.meta.url), { type: 'module' });
}

/** 在浏览器 Worker 里识别一张图。同一时间只允许一个任务。 */
export function recognizeInBrowser(image: Blob, options: BrowserRecognizeOptions = {}): Promise<RecognitionDraft> {
  const { signal, melodyOnly, onProgress } = options;
  if (busy) return Promise.reject(new Error('上一次识别还没结束。'));
  if (signal?.aborted) return Promise.reject(new DOMException('识别已取消。', 'AbortError'));

  const worker = sharedWorker ?? createWorker();
  sharedWorker = worker;
  busy = true;

  return new Promise<RecognitionDraft>((resolve, reject) => {
    const cleanup = (terminate: boolean) => {
      busy = false;
      signal?.removeEventListener('abort', abort);
      worker.onmessage = null;
      worker.onerror = null;
      if (terminate) {
        worker.terminate();
        if (sharedWorker === worker) sharedWorker = null;
      }
    };
    const abort = () => {
      cleanup(true);
      reject(new DOMException('识别已取消。', 'AbortError'));
    };
    signal?.addEventListener('abort', abort);

    worker.onmessage = (event: MessageEvent<WorkerResult | WorkerProgress | WorkerError>) => {
      if (event.data.type === 'progress') {
        onProgress?.(event.data.progress);
        return;
      }
      cleanup(false);
      if (event.data.type === 'result') resolve(event.data.result);
      else reject(new Error(event.data.message));
    };
    worker.onerror = (event) => {
      cleanup(true);
      reject(new Error(event.message || '浏览器内识别失败。'));
    };

    void image.arrayBuffer().then(
      (bytes) => {
        if (signal?.aborted) return;
        worker.postMessage({ bytes, mime: image.type || 'image/png', melodyOnly }, [bytes]);
      },
      (error) => {
        cleanup(true);
        reject(error instanceof Error ? error : new Error('无法读取图片。'));
      },
    );
  });
}
