import {
  estimateGrid,
  estimateKey,
  SAMPLE_RATE,
  selectMelody,
  type WorkerRequest,
  type WorkerResult,
} from './transcription';
import { trackMono } from './monophonic';

self.onmessage = async ({ data }: MessageEvent<WorkerRequest>) => {
  const send = (message: WorkerResult) => self.postMessage({ ...message, jobId: data.jobId });
  const report = (stage: string, value = 0) => send({ type: 'progress', stage, value });
  if (data.separator) {
    report('分离人声');
    try {
      data.samples = await (await import('./rmvpe')).separateVocals(data.samples, data.separator);
    } catch {
      send({ type: 'error', message: '人声分离失败，请检查模型格式或取消分离后重试。' });
      return;
    }
  }
  try {
    send({ type: 'progress', value: 0, stage: data.fast ? '识别单音' : '加载本地模型' });
    const candidates = data.model
      ? await (
          await import('./rmvpe')
        ).trackVocals(data.samples, data.model, (value) => send({ type: 'progress', value }))
      : data.fast
        ? trackMono(data.samples, (value) => report('识别单音', value))
        : await (await import('./basicPitch')).transcribeBasicPitch(data.samples, report);
    send({ type: 'progress', value: 0, stage: '整理节奏' });
    const grid = estimateGrid(data.samples);
    const notes = selectMelody(candidates, data.samples.length / SAMPLE_RATE, data.mode);
    send({ type: 'done', result: { mode: data.mode, candidates, notes, grid, key: estimateKey(notes) } });
  } catch (error) {
    send({
      type: 'error',
      message:
        data.model && error instanceof Error
          ? error.message
          : '模型加载或识别失败，请检查网络或缩短录音后重试。',
    });
  }
};
