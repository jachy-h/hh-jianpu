import { env, InferenceSession, Tensor } from 'onnxruntime-web/wasm';
import wasmUrl from 'onnxruntime-web/ort-wasm-simd-threaded.wasm?url';
import loaderUrl from 'onnxruntime-web/ort-wasm-simd-threaded.mjs?url';
import { SAMPLE_RATE, type MelodyNote } from './transcription';

const RATE = 16000;
const WINDOW = 1024;
const HOP = 160;
const MEL_CHANNELS = 128;
const PITCH_BINS = 360;
const WINDOW_BINS = WINDOW / 2 + 1;
const FRAMES_PER_CHUNK = 256;
const CONTEXT = 32;
const melScale = (hz: number) => 2595 * Math.log10(1 + hz / 700);

function createSpectrogram() {
  const low = melScale(30);
  const high = melScale(RATE / 2);
  const edges = Array.from({ length: MEL_CHANNELS + 2 }, (_, i) =>
    700 * (10 ** ((low + i * (high - low) / (MEL_CHANNELS + 1)) / 2595) - 1));
  const bands = Array.from({ length: MEL_CHANNELS }, (_, i) => {
    const [left, center, right] = edges.slice(i, i + 3);
    const from = Math.ceil(left * WINDOW / RATE);
    const to = Math.min(WINDOW_BINS - 1, Math.floor(right * WINDOW / RATE));
    return { from, weights: Float32Array.from({ length: Math.max(0, to - from + 1) }, (_, j) => {
      const hz = (from + j) * RATE / WINDOW;
      return Math.max(0, Math.min((hz - left) / (center - left), (right - hz) / (right - center))) * 2 / (right - left);
    }) };
  });
  const reverse = new Uint16Array(WINDOW);
  const hann = new Float32Array(WINDOW);
  const sine = new Float32Array(WINDOW / 2);
  const cosine = new Float32Array(WINDOW / 2);
  for (let i = 0; i < WINDOW; i += 1) {
    reverse[i] = (reverse[i >> 1] >> 1) | ((i & 1) * WINDOW / 2);
    hann[i] = (1 - Math.cos(2 * Math.PI * i / WINDOW)) / 2;
    if (i < sine.length) {
      sine[i] = Math.sin(-2 * Math.PI * i / WINDOW);
      cosine[i] = Math.cos(2 * Math.PI * i / WINDOW);
    }
  }
  const real = new Float32Array(WINDOW);
  const imag = new Float32Array(WINDOW);
  const magnitude = new Float32Array(WINDOW_BINS);

  return (samples: Float32Array, startFrame: number, count: number) => {
    const padded = Math.ceil(count / 32) * 32;
    const features = new Float32Array(MEL_CHANNELS * padded);
    for (let frame = 0; frame < count; frame += 1) {
      const first = (startFrame + frame) * HOP - WINDOW / 2;
      imag.fill(0);
      for (let i = 0; i < WINDOW; i += 1) {
        const pos = first + i;
        const reflected = pos < 0 ? -pos : pos >= samples.length ? 2 * samples.length - 2 - pos : pos;
        real[reverse[i]] = (samples[reflected] ?? 0) * hann[i];
      }
      for (let width = 2; width <= WINDOW; width *= 2) {
        const half = width / 2;
        for (let block = 0; block < WINDOW; block += width) {
          for (let j = 0; j < half; j += 1) {
            const left = block + j;
            const right = left + half;
            const phase = j * WINDOW / width;
            const r = real[right] * cosine[phase] - imag[right] * sine[phase];
            const im = real[right] * sine[phase] + imag[right] * cosine[phase];
            real[right] = real[left] - r;
            imag[right] = imag[left] - im;
            real[left] += r;
            imag[left] += im;
          }
        }
      }
      for (let i = 0; i < WINDOW_BINS; i += 1) magnitude[i] = Math.sqrt(real[i] ** 2 + imag[i] ** 2);
      bands.forEach(({ from, weights }, channel) => {
        let level = 0;
        for (let i = 0; i < weights.length; i += 1) level += weights[i] * magnitude[from + i];
        features[channel * padded + frame] = Math.log(Math.max(level, 1e-5));
      });
    }
    return features;
  };
}

function resample(samples: Float32Array) {
  return Float32Array.from({ length: Math.floor(samples.length * RATE / SAMPLE_RATE) }, (_, i) => {
    const source = i * SAMPLE_RATE / RATE;
    const index = Math.floor(source);
    const fraction = source - index;
    return samples[index] * (1 - fraction) + (samples[index + 1] ?? samples[index]) * fraction;
  });
}

function decodePitch(salience: Float32Array, frame: number) {
  const offset = frame * PITCH_BINS;
  let best = 0;
  for (let i = 1; i < PITCH_BINS; i += 1) {
    if (salience[offset + i] > salience[offset + best]) best = i;
  }
  const strength = salience[offset + best];
  if (strength < 0.22) return null;
  let sum = 0;
  let weight = 0;
  for (let i = Math.max(0, best - 4); i <= Math.min(PITCH_BINS - 1, best + 4); i += 1) {
    sum += i * salience[offset + i];
    weight += salience[offset + i];
  }
  const hz = 10 * 2 ** ((1997.379408 + 20 * sum / weight) / 1200);
  return { midi: Math.round(69 + 12 * Math.log2(hz / 440)), strength };
}

export async function trackVocals(samples: Float32Array, model: ArrayBuffer, onProgress: (value: number) => void) {
  env.wasm.numThreads = 1;
  env.wasm.wasmPaths = {
    wasm: new URL(wasmUrl, self.location.href).href,
    mjs: new URL(loaderUrl, self.location.href).href,
  };
  const session = await InferenceSession.create(model, { executionProviders: ['wasm'] });
  const spectrogram = createSpectrogram();
  const waveform = resample(samples);
  const frames = Math.floor(waveform.length / HOP);
  const notes: MelodyNote[] = [];
  let current: MelodyNote | undefined;
  try {
    for (let start = 0; start < frames; start += FRAMES_PER_CHUNK) {
      const from = Math.max(0, start - CONTEXT);
      const to = Math.min(frames, start + FRAMES_PER_CHUNK + CONTEXT);
      const features = spectrogram(waveform, from, to - from);
      const input = new Tensor('float32', features, [1, MEL_CHANNELS, features.length / MEL_CHANNELS]);
      const output = (await session.run({ [session.inputNames[0]]: input }))[session.outputNames[0]];
      if (!(output.data instanceof Float32Array) || output.dims[output.dims.length - 1] !== PITCH_BINS) {
        throw new Error('此 ONNX 模型的输出格式与 RMVPE 不匹配。');
      }
      for (let frame = start; frame < Math.min(frames, start + FRAMES_PER_CHUNK); frame += 1) {
        const pitch = decodePitch(output.data, frame - from);
        if (current && pitch?.midi === current.midi) {
          current.end = (frame + 1) / 100;
          continue;
        }
        if (current && current.end - current.start >= 0.08) notes.push(current);
        current = pitch ? { ...pitch, start: frame / 100, end: (frame + 1) / 100 } : undefined;
      }
      output.dispose();
      input.dispose();
      onProgress(Math.min(1, (start + FRAMES_PER_CHUNK) / frames));
    }
    if (current && current.end - current.start >= 0.08) notes.push(current);
    return notes;
  } finally {
    await session.release();
  }
}

/** 本地时域人声分离器。模型契约为单输入单输出 [1,1,44100]，采样率 22050 Hz。 */
export async function separateVocals(samples: Float32Array, model: ArrayBuffer) {
  env.wasm.numThreads = 1;
  env.wasm.wasmPaths = {
    wasm: new URL(wasmUrl, self.location.href).href,
    mjs: new URL(loaderUrl, self.location.href).href,
  };
  const session = await InferenceSession.create(model, { executionProviders: ['wasm'] });
  try {
    if (session.inputNames.length !== 1 || session.outputNames.length !== 1) throw new Error('模型输入输出不匹配');
    const vocals = new Float32Array(samples.length);
    const size = SAMPLE_RATE * 2;
    const overlap = Math.round(SAMPLE_RATE / 10);
    for (let i = 0; i < samples.length; i += size - overlap) {
      const data = new Float32Array(size);
      data.set(samples.subarray(i, i + size));
      const input = new Tensor('float32', data, [1, 1, size]);
      try {
        const output = (await session.run({ [session.inputNames[0]]: input }))[session.outputNames[0]];
        try {
          if (!(output.data instanceof Float32Array) || output.data.length !== size) throw new Error('人声输出长度不匹配');
          for (let j = 0; j < size && i + j < samples.length; j++) {
            const blend = i === 0 ? 1 : Math.min(1, j / overlap);
            vocals[i + j] += (output.data[j] - vocals[i + j]) * blend;
          }
        } finally {
          output.dispose();
        }
      } finally {
        input.dispose();
      }
      if (i + size >= samples.length) break;
    }
    return vocals;
  } finally {
    await session.release();
  }
}
