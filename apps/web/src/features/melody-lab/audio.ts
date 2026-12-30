import { SAMPLE_RATE, type WorkerRequest, type WorkerResult } from './transcription';

export async function decodeClip(file: File) {
  const bytes = await file.arrayBuffer();
  const context = new AudioContext({ sampleRate: SAMPLE_RATE });
  try {
    let buffer: AudioBuffer;
    try {
      buffer = await context.decodeAudioData(bytes);
    } catch {
      throw new Error('无法读取音频。请尝试 MP3、WAV 或浏览器支持的 M4A 文件。');
    }
    const mono = new OfflineAudioContext(1, buffer.length, SAMPLE_RATE);
    const source = mono.createBufferSource();
    source.buffer = buffer;
    source.connect(mono.destination);
    source.start();
    return (await mono.startRendering()).getChannelData(0);
  } finally {
    await context.close();
  }
}

export function createClipAnalyzer() {
  let worker: Worker | undefined;
  const dispose = () => {
    worker?.terminate();
    worker = undefined;
  };

  function analyze(request: WorkerRequest, signal: AbortSignal, onProgress: (value: number) => void) {
    return new Promise<Extract<WorkerResult, { type: 'done' }>['result']>((resolve, reject) => {
      signal.throwIfAborted();
      const current = worker ??= new Worker(new URL('./transcription.worker.ts', import.meta.url), { type: 'module' });
      const cleanup = () => {
        current.onmessage = null;
        current.onerror = null;
        signal.removeEventListener('abort', cancel);
      };
      const cancel = () => {
        cleanup();
        dispose();
        reject(signal.reason);
      };
      const fail = (error: Error) => {
        cleanup();
        dispose();
        reject(error);
      };
      current.onmessage = ({ data }: MessageEvent<WorkerResult>) => {
        if (data.type === 'progress') {
          onProgress(data.value);
          return;
        }
        if (data.type === 'error') {
          fail(new Error(data.message));
          return;
        }
        cleanup();
        resolve(data.result);
      };
      current.onerror = () => fail(new Error('无法启动本地识谱。请重新加载实验页后重试。'));
      signal.addEventListener('abort', cancel, { once: true });
      try {
        const transfer = request.model ? [request.samples.buffer, request.model] : [request.samples.buffer];
        current.postMessage(request, transfer);
      } catch (error) {
        fail(error instanceof Error ? error : new Error('无法读取音频数据。'));
      }
    });
  }

  return { analyze, dispose };
}
