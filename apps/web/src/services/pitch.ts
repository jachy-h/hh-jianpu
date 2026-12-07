/**
 * 录音时的实时音高检测。
 *
 * 只用于绘制练习反馈曲线：窗口内做归一化自相关，取第一个足够强的周期峰，
 * 静音或噪声返回 null。检测结果再转换为 MIDI 交给录音状态机保存。
 */

const MIN_FREQUENCY = 60;
const MAX_FREQUENCY = 1500;
const MIN_RMS = 0.008;
const MIN_CORRELATION = 0.55;
const SAMPLE_INTERVAL_MS = 60;

/** 用归一化自相关检测一帧时域数据的基频，返回 MIDI；无清晰音高时返回 null。 */
export function detectPitchMidi(samples: Float32Array, sampleRate: number): number | null {
  if (samples.length < 64 || !Number.isFinite(sampleRate) || sampleRate <= 0) return null;

  const prefixEnergy = new Float32Array(samples.length + 1);
  for (let index = 0; index < samples.length; index += 1) {
    prefixEnergy[index + 1] = prefixEnergy[index] + samples[index] * samples[index];
  }
  const totalEnergy = prefixEnergy[samples.length];
  const rms = Math.sqrt(totalEnergy / samples.length);
  if (rms < MIN_RMS) return null;

  const minLag = Math.max(2, Math.floor(sampleRate / MAX_FREQUENCY));
  const maxLag = Math.min(samples.length - 2, Math.floor(sampleRate / MIN_FREQUENCY));
  if (maxLag <= minLag) return null;

  const correlations = new Float32Array(maxLag + 2);
  for (let lag = minLag; lag <= maxLag; lag += 1) {
    let cross = 0;
    const end = samples.length - lag;
    for (let index = 0; index < end; index += 1) {
      cross += samples[index] * samples[index + lag];
    }
    const leftEnergy = prefixEnergy[end];
    const rightEnergy = totalEnergy - prefixEnergy[lag];
    correlations[lag] = leftEnergy > 0 && rightEnergy > 0
      ? cross / Math.sqrt(leftEnergy * rightEnergy)
      : 0;
  }

  // 跳过零延迟附近的主峰，取第一个局部最大作为基频周期。
  let bestLag = -1;
  for (let lag = minLag + 1; lag < maxLag; lag += 1) {
    if (correlations[lag] > correlations[lag - 1]
      && correlations[lag] >= correlations[lag + 1]
      && correlations[lag] >= MIN_CORRELATION) {
      bestLag = lag;
      break;
    }
  }
  if (bestLag < 0) return null;

  // 抛物线插值细化周期，减少高音区的量化误差。
  const left = correlations[bestLag - 1];
  const center = correlations[bestLag];
  const right = correlations[bestLag + 1];
  const denominator = left - 2 * center + right;
  const shift = Math.abs(denominator) > 1e-6 ? (left - right) / (2 * denominator) : 0;
  const period = bestLag + Math.max(-0.5, Math.min(0.5, shift));
  const frequency = sampleRate / period;
  if (!Number.isFinite(frequency) || frequency < MIN_FREQUENCY || frequency > MAX_FREQUENCY) return null;
  return 69 + 12 * Math.log2(frequency / 440);
}

export interface PitchSampler {
  start(): void;
  pause(): void;
  resume(): void;
  stop(): void;
}

type AudioContextConstructor = new () => AudioContext;

/**
 * 从麦克风流创建音高采样器。
 * 不支持 Web Audio 时返回 null，录音功能本身不受影响。
 */
export function createPitchSampler(
  stream: MediaStream,
  onSample: (midi: number) => void,
): PitchSampler | null {
  const globalWindow = window as Window & { webkitAudioContext?: AudioContextConstructor };
  const Constructor = window.AudioContext ?? globalWindow.webkitAudioContext;
  if (!Constructor) return null;

  let context: AudioContext;
  try {
    context = new Constructor();
  } catch {
    return null;
  }

  const source = context.createMediaStreamSource(stream);
  const analyser = context.createAnalyser();
  analyser.fftSize = 4096;
  analyser.smoothingTimeConstant = 0;
  source.connect(analyser);
  const buffer = new Float32Array(analyser.fftSize);
  // 两两平均降采样到约 22kHz：保留足够长的分析窗，同时把自相关计算量减半。
  const downsampled = new Float32Array(analyser.fftSize / 2);
  let timer: number | null = null;
  let disposed = false;

  const sample = () => {
    if (disposed) return;
    analyser.getFloatTimeDomainData(buffer);
    for (let index = 0; index < downsampled.length; index += 1) {
      downsampled[index] = (buffer[index * 2] + buffer[index * 2 + 1]) / 2;
    }
    const midi = detectPitchMidi(downsampled, context.sampleRate / 2);
    if (midi !== null) onSample(midi);
  };

  const startTimer = () => {
    if (timer !== null || disposed) return;
    void context.resume().catch(() => undefined);
    timer = window.setInterval(sample, SAMPLE_INTERVAL_MS);
  };

  const stopTimer = () => {
    if (timer !== null) {
      window.clearInterval(timer);
      timer = null;
    }
  };

  return {
    start: startTimer,
    pause: stopTimer,
    resume: startTimer,
    stop: () => {
      disposed = true;
      stopTimer();
      try {
        source.disconnect();
        analyser.disconnect();
      } catch {
        // 已断开时忽略
      }
      void context.close().catch(() => undefined);
    },
  };
}
