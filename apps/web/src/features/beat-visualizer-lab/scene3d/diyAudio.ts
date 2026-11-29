/** DIY 录音的裁剪、归一化、淡入淡出与 WAV 编解码。 */

export const DIY_MAX_RECORD_SECONDS = 1;
export const DIY_ACCENT_SECONDS = 0.4;
export const DIY_WEAK_SECONDS = 0.3;
export const DIY_SAMPLE_RATE = 44100;

const TARGET_PEAK = Math.pow(10, -3 / 20);
const MAX_NORMALIZE_GAIN = 8;

export interface RecordedAudio {
  readonly samples: Float32Array;
  readonly sampleRate: number;
  readonly duration: number;
}

export const createRecordedAudio = (
  samples: Float32Array,
  sampleRate: number,
): RecordedAudio => ({
  samples,
  sampleRate,
  duration: sampleRate > 0 ? samples.length / sampleRate : 0,
});

const clamp = (value: number, min: number, max: number): number =>
  Math.min(max, Math.max(min, value));

const resampleLinear = (
  samples: Float32Array,
  sourceRate: number,
  targetRate: number,
): Float32Array => {
  if (samples.length === 0 || sourceRate <= 0 || targetRate <= 0) return new Float32Array(0);
  if (sourceRate === targetRate) return samples.slice();
  const length = Math.max(1, Math.floor(samples.length * targetRate / sourceRate));
  const result = new Float32Array(length);
  const ratio = sourceRate / targetRate;
  for (let index = 0; index < length; index += 1) {
    const position = index * ratio;
    const left = Math.floor(position);
    const right = Math.min(samples.length - 1, left + 1);
    const fraction = position - left;
    result[index] = samples[left] + (samples[right] - samples[left]) * fraction;
  }
  return result;
};

const normalize = (samples: Float32Array): void => {
  let peak = 0;
  for (let index = 0; index < samples.length; index += 1) {
    peak = Math.max(peak, Math.abs(samples[index]));
  }
  if (peak < 1e-4) return;
  const gain = Math.min(MAX_NORMALIZE_GAIN, TARGET_PEAK / peak);
  for (let index = 0; index < samples.length; index += 1) {
    samples[index] = clamp(samples[index] * gain, -1, 1);
  }
};

const applyFades = (samples: Float32Array, sampleRate: number): void => {
  const length = samples.length;
  const fadeIn = Math.min(Math.floor(sampleRate * 0.003), length);
  const fadeOut = Math.min(Math.floor(sampleRate * 0.03), Math.floor(length * 0.35));
  for (let index = 0; index < fadeIn; index += 1) {
    samples[index] *= index / fadeIn;
  }
  for (let index = 0; index < fadeOut; index += 1) {
    samples[length - 1 - index] *= index / fadeOut;
  }
};

export interface SoundBounds {
  readonly start: number;
  readonly end: number;
}

/**
 * 找到片段中有效声音的起止样本位置。
 *
 * 以片段峰值的一定比例作为门限，并要求连续几毫秒超过门限；
 * 两个方向都保留很短的起音前摇和尾音余量，避免裁掉瞬态。
 */
export const findSoundBounds = (
  samples: Float32Array,
  sampleRate: number,
): SoundBounds => {
  const length = samples.length;
  if (length === 0 || sampleRate <= 0) return { start: 0, end: length };
  let peak = 0;
  for (let index = 0; index < length; index += 1) {
    peak = Math.max(peak, Math.abs(samples[index]));
  }
  if (peak < 1e-4) return { start: 0, end: length };
  const threshold = Math.max(0.004, peak * 0.05);
  const minRun = Math.max(2, Math.floor(sampleRate * 0.0005));
  const preRoll = Math.floor(sampleRate * 0.002);
  const tailRoll = Math.floor(sampleRate * 0.02);

  let start = 0;
  let run = 0;
  for (let index = 0; index < length; index += 1) {
    if (Math.abs(samples[index]) > threshold) {
      run += 1;
      if (run >= minRun) {
        start = Math.max(0, index - minRun + 1 - preRoll);
        break;
      }
    } else {
      run = 0;
    }
  }

  let end = length;
  run = 0;
  for (let index = length - 1; index >= 0; index -= 1) {
    if (Math.abs(samples[index]) > threshold) {
      run += 1;
      if (run >= minRun) {
        end = Math.min(length, index + minRun + tailRoll);
        break;
      }
    } else {
      run = 0;
    }
  }

  return end > start ? { start, end } : { start: 0, end: length };
};

/** 找到截取片段的第一个有效声音，返回需要裁掉的样本数。 */
export const findLeadingSilenceSamples = (
  samples: Float32Array,
  sampleRate: number,
): number => findSoundBounds(samples, sampleRate).start;

/** 截取、重采样到 44.1k，裁掉开头静音，再做峰值归一化和首尾淡入淡出。 */
export const trimDiyAudio = (
  recording: RecordedAudio,
  startSeconds: number,
  durationSeconds: number,
): Float32Array => {
  const { samples, sampleRate, duration } = recording;
  if (samples.length === 0 || sampleRate <= 0) return new Float32Array(0);
  const start = clamp(startSeconds, 0, duration);
  const lengthSeconds = Math.min(durationSeconds, Math.max(0, duration - start));
  if (lengthSeconds <= 0) return new Float32Array(0);
  const startIndex = clamp(Math.floor(start * sampleRate), 0, samples.length - 1);
  const endIndex = clamp(
    startIndex + Math.max(1, Math.round(lengthSeconds * sampleRate)),
    startIndex + 1,
    samples.length,
  );
  const trimmed = samples.slice(startIndex, endIndex);
  const resampled = resampleLinear(trimmed, sampleRate, DIY_SAMPLE_RATE);
  const lead = findLeadingSilenceSamples(resampled, DIY_SAMPLE_RATE);
  const processed = lead > 0 ? resampled.slice(lead) : resampled;
  normalize(processed);
  applyFades(processed, DIY_SAMPLE_RATE);
  return processed;
};

const bytesToBase64 = (bytes: Uint8Array): string => {
  let binary = '';
  const chunk = 0x2000;
  for (let index = 0; index < bytes.length; index += chunk) {
    const part = bytes.subarray(index, index + chunk);
    binary += String.fromCharCode(...Array.from(part));
  }
  return btoa(binary);
};

const base64ToBytes = (base64: string): Uint8Array => {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index += 1) {
    bytes[index] = binary.charCodeAt(index);
  }
  return bytes;
};

const writeAscii = (view: DataView, offset: number, text: string): void => {
  for (let index = 0; index < text.length; index += 1) {
    view.setUint8(offset + index, text.charCodeAt(index));
  }
};

/** 16-bit PCM mono WAV data URL。 */
export const encodeWavDataUrl = (
  samples: Float32Array,
  sampleRate = DIY_SAMPLE_RATE,
): string => {
  const dataSize = samples.length * 2;
  const buffer = new ArrayBuffer(44 + dataSize);
  const view = new DataView(buffer);
  writeAscii(view, 0, 'RIFF');
  view.setUint32(4, 36 + dataSize, true);
  writeAscii(view, 8, 'WAVE');
  writeAscii(view, 12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  writeAscii(view, 36, 'data');
  view.setUint32(40, dataSize, true);
  let offset = 44;
  for (let index = 0; index < samples.length; index += 1) {
    const value = clamp(samples[index], -1, 1);
    view.setInt16(offset, value < 0 ? value * 0x8000 : value * 0x7fff, true);
    offset += 2;
  }
  return `data:audio/wav;base64,${bytesToBase64(new Uint8Array(buffer))}`;
};

export interface DecodedWav {
  readonly samples: Float32Array;
  readonly sampleRate: number;
}

/** 解析本页保存的 16-bit PCM mono WAV data URL；格式不符时返回 null。 */
export const decodeWavDataUrl = (dataUrl: string): DecodedWav | null => {
  const comma = dataUrl.indexOf(',');
  if (comma < 0) return null;
  try {
    const bytes = base64ToBytes(dataUrl.slice(comma + 1));
    if (bytes.length < 44) return null;
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    const readAscii = (offset: number, length: number): string =>
      String.fromCharCode(...Array.from(bytes.subarray(offset, offset + length)));
    if (readAscii(0, 4) !== 'RIFF' || readAscii(8, 4) !== 'WAVE') return null;
    let offset = 12;
    let sampleRate = 0;
    let channels = 0;
    let bits = 0;
    let dataOffset = -1;
    let dataSize = 0;
    while (offset + 8 <= bytes.length) {
      const id = readAscii(offset, 4);
      const size = view.getUint32(offset + 4, true);
      if (id === 'fmt ') {
        channels = view.getUint16(offset + 10, true);
        sampleRate = view.getUint32(offset + 12, true);
        bits = view.getUint16(offset + 22, true);
      } else if (id === 'data') {
        dataOffset = offset + 8;
        dataSize = Math.min(size, bytes.length - dataOffset);
        break;
      }
      offset += 8 + size + (size % 2);
    }
    if (dataOffset < 0 || channels !== 1 || bits !== 16 || sampleRate <= 0) return null;
    const count = Math.floor(dataSize / 2);
    const samples = new Float32Array(count);
    for (let index = 0; index < count; index += 1) {
      samples[index] = view.getInt16(dataOffset + index * 2, true) / 0x8000;
    }
    return { samples, sampleRate };
  } catch {
    return null;
  }
};

/** 把采样压成每桶峰值，供 canvas 画波形。 */
export const waveformPeaks = (
  samples: Float32Array,
  buckets: number,
): Float32Array => {
  const result = new Float32Array(Math.max(1, buckets));
  if (samples.length === 0) return result;
  const size = samples.length / result.length;
  for (let bucket = 0; bucket < result.length; bucket += 1) {
    const start = Math.floor(bucket * size);
    const end = Math.max(start + 1, Math.floor((bucket + 1) * size));
    let peak = 0;
    for (let index = start; index < Math.min(end, samples.length); index += 1) {
      peak = Math.max(peak, Math.abs(samples[index]));
    }
    result[bucket] = peak;
  }
  return result;
};
