import { SAMPLE_RATE, type WorkerRequest, type WorkerResult } from './transcription';
import { formatDurationLimit, MAX_AUDIO_DURATION_SECONDS } from './limits';

export async function decodeClip(file: File, limit = MAX_AUDIO_DURATION_SECONDS, isolate = false) {
  const bytes = await file.arrayBuffer();
  const context = new AudioContext({ sampleRate: SAMPLE_RATE });
  try {
    let buffer: AudioBuffer;
    try {
      buffer = await context.decodeAudioData(bytes);
    } catch {
      throw new Error('无法读取音频。请尝试 MP3、WAV 或浏览器支持的 M4A 文件。');
    }
    if (buffer.duration > limit) throw new Error(`音频超过 ${formatDurationLimit(limit)}，请截短后再试。`);
    if (isolate) {
      if (buffer.numberOfChannels !== 2) throw new Error('中置人声提取需要双声道录音。');
      return centerChannel(buffer.getChannelData(0), buffer.getChannelData(1));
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

  function analyze(
    request: WorkerRequest,
    signal: AbortSignal,
    onProgress: (value: number, stage?: string) => void,
  ) {
    return new Promise<Extract<WorkerResult, { type: 'done' }>['result']>((resolve, reject) => {
      signal.throwIfAborted();
      const current = (worker ??= new Worker(new URL('./transcription.worker.ts', import.meta.url), {
        type: 'module',
      }));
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
      current.onmessage = ({ data }: MessageEvent<WorkerResult & { jobId: number }>) => {
        if (data.jobId !== request.jobId) return;
        if (data.type === 'progress') {
          onProgress(data.value, data.stage);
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
        if (request.separator) transfer.push(request.separator);
        current.postMessage(request, transfer);
      } catch (error) {
        fail(error instanceof Error ? error : new Error('无法读取音频数据。'));
      }
    });
  }

  return { analyze, dispose };
}

// 以左右声道局部相关性衰减非中置声源。只用于实验混音，无法排除中置乐器。
function centerChannel(left: Float32Array, right: Float32Array) {
  const mono = new Float32Array(left.length);
  let mid = 0,
    side = 0;
  for (let i = 0; i < mono.length; i++) {
    const m = (left[i] + right[i]) / 2;
    mid = 0.997 * mid + m * m;
    side = 0.997 * side + ((left[i] - right[i]) / 2) ** 2;
    mono[i] = (m * mid) / (mid + 3 * side + 1e-9);
  }
  return mono;
}

export async function readMidi(file: File) {
  const { Midi } = await import('@tonejs/midi');
  const midi = new Midi(await file.arrayBuffer());
  if (
    !Number.isFinite(midi.duration) ||
    midi.duration > MAX_AUDIO_DURATION_SECONDS ||
    midi.tracks.some((t) => t.notes.length > 5000)
  )
    throw new Error(`MIDI 过长，请截取 ${formatDurationLimit(MAX_AUDIO_DURATION_SECONDS)}以内、每轨不超过 5000 音的片段。`);
  const tempo = Math.round(midi.header.tempos[0]?.bpm ?? 120);
  const meter = midi.header.timeSignatures[0]?.timeSignature.join('/');
  const tracks = midi.tracks
    .filter((t) => !t.instrument.percussion && t.notes.length)
    .map((t, i) => ({
      label: i + 1 + ' · ' + (t.name || t.instrument.name) + ' · ' + t.notes.length + ' 音',
      notes: t.notes.map((n, j) => ({
        id: String(j),
        midi: n.midi,
        start: ((n.ticks / midi.header.ppq) * 60) / tempo,
        end: (((n.ticks + n.durationTicks) / midi.header.ppq) * 60) / tempo,
        strength: n.velocity,
        onset: 1,
      })),
    }));
  if (!tracks.length || !Number.isFinite(tempo) || tempo <= 0) throw new Error('MIDI 没有可用旋律轨。');
  return { tracks, tempo, meter };
}

export function preview(
  tones: { index: number; frequency: number | null; startTime: number; duration: number }[],
  beat: number,
  offset: number,
  rate: number,
  click: boolean,
  done: () => void,
  highlight: (index: number) => void,
) {
  const context = new AudioContext();
  void context.resume();
  const origin = context.currentTime + 0.05;
  function play(hz: number, start: number, length: number) {
    const osc = context.createOscillator();
    const gain = context.createGain();
    osc.frequency.value = hz;
    osc.connect(gain).connect(context.destination);
    const at = origin + start / rate;
    const end = at + length / rate;
    gain.gain.setValueAtTime(0, at);
    gain.gain.linearRampToValueAtTime(0.15, at + Math.min(0.006, length / rate / 3));
    gain.gain.linearRampToValueAtTime(0, end);
    osc.start(at);
    osc.stop(end);
  }
  let end = 0;
  for (const tone of tones) {
    if (tone.frequency) play(tone.frequency, tone.startTime, tone.duration);
    end = Math.max(end, tone.startTime + tone.duration);
  }
  if (click) for (let t = offset; t < end; t += beat) play(1150, t, 0.035);
  let cursor = -1;
  let active = -1;
  const clock = window.setInterval(() => {
    const time = (context.currentTime - origin) * rate;
    while (cursor + 1 < tones.length && tones[cursor + 1].startTime <= time) cursor++;
    const tone = tones[cursor];
    const index = tone && time < tone.startTime + tone.duration ? tone.index : -1;
    if (index !== active) {
      active = index;
      highlight(index);
    }
  }, 30);
  const timer = window.setTimeout(done, 1000 * (end / rate + 0.1));
  return () => {
    window.clearInterval(clock);
    window.clearTimeout(timer);
    void context.close();
  };
}
