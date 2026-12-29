const SIZE = 1024;
const HOP = SIZE / 2;
const windowFn = Float64Array.from({ length: SIZE }, (_, i) => Math.sin(Math.PI * i / SIZE));
const cos = Float64Array.from({ length: HOP }, (_, i) => Math.cos(2 * Math.PI * i / SIZE));
const sin = Float64Array.from({ length: HOP }, (_, i) => Math.sin(2 * Math.PI * i / SIZE));

// 原地基 2 FFT。逆变换的归一化合并到重叠相加步骤。
function transform(real: Float64Array, imag: Float64Array, inverse: boolean) {
  for (let i = 1, j = 0; i < SIZE; i++) {
    let bit = HOP;
    while (j & bit) { j ^= bit; bit >>= 1; }
    j ^= bit;
    if (i < j) {
      [real[i], real[j]] = [real[j], real[i]];
      [imag[i], imag[j]] = [imag[j], imag[i]];
    }
  }
  for (let half = 1; half < SIZE; half *= 2) {
    for (let start = 0; start < SIZE; start += half * 2) {
      for (let i = start; i < start + half; i++) {
        const k = (i - start) * HOP / half;
        const s = inverse ? sin[k] : -sin[k];
        const j = i + half;
        const x = cos[k] * real[j] - s * imag[j];
        const y = cos[k] * imag[j] + s * real[j];
        real[j] = real[i] - x;
        imag[j] = imag[i] - y;
        real[i] += x;
        imag[i] += y;
      }
    }
  }
}

/** 用邻域频谱估计宽带气噪，保留突出的谐波和瞬态，保持采样点数不变。 */
export function cleanChannel(input: Float32Array, rate: number): Float32Array {
  const output = new Float32Array(input.length);
  const real = new Float64Array(SIZE);
  const imag = new Float64Array(SIZE);
  const magnitude = new Float64Array(HOP + 1);
  const prefix = new Float64Array(HOP + 2);
  const gain = new Float64Array(HOP + 1).fill(1);
  let previousEnergy = 0;
  for (let start = -HOP; start < input.length; start += HOP) {
    imag.fill(0);
    for (let i = 0; i < SIZE; i++) real[i] = (input[start + i] ?? 0) * windowFn[i];
    transform(real, imag, false);
    for (let k = 0; k <= HOP; k++) {
      magnitude[k] = Math.sqrt(real[k] ** 2 + imag[k] ** 2);
      prefix[k + 1] = prefix[k] + magnitude[k];
    }
    const energy = prefix[HOP + 1];
    const attack = energy > previousEnergy * 1.8;
    previousEnergy = energy;
    for (let k = 0; k <= HOP; k++) {
      const lo = Math.max(0, k - 10);
      const hi = Math.min(HOP + 1, k + 11);
      const floor = (prefix[hi] - prefix[lo]) / (hi - lo);
      const peak = Math.max(magnitude[k], magnitude[k - 1] ?? 0, magnitude[k + 1] ?? 0);
      const tonal = Math.min(1, Math.max(0, (peak / (floor + 1e-10) - 1.3) / 2.5));
      const hz = k * rate / SIZE;
      // 高频宽带气流衰减较多，低频基音区和强起音保守处理。
      const reduction = (0.24 + 0.29 * Math.min(1, hz / 3500)) * (attack ? 0.2 : 1);
      const target = hz < 20 ? 0.2 : 1 - reduction * (1 - tonal);
      gain[k] += (target - gain[k]) * (target > gain[k] ? 0.85 : 0.32);
      real[k] *= gain[k];
      imag[k] *= gain[k];
      if (k > 0 && k < HOP) {
        real[SIZE - k] = real[k];
        imag[SIZE - k] = -imag[k];
      }
    }
    transform(real, imag, true);
    for (let i = Math.max(0, -start); i < SIZE && start + i < input.length; i++) {
      output[start + i] += real[i] * windowFn[i] / SIZE;
    }
  }
  return output;
}

/** 以原声道布局写入 16 位 PCM WAV，统一限制峰值以避免削波。 */
export function renderRecording(channels: Float32Array[], rate: number): ArrayBuffer {
  const stride = channels.length * 2;
  const bytes = channels[0].length * stride;
  const buffer = new ArrayBuffer(44 + bytes);
  const view = new DataView(buffer);
  const tag = (offset: number, text: string) => {
    for (let i = 0; i < text.length; i++) view.setUint8(offset + i, text.charCodeAt(i));
  };
  tag(0, 'RIFF');
  view.setUint32(4, bytes + 36, true);
  tag(8, 'WAVEfmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, channels.length, true);
  view.setUint32(24, rate, true);
  view.setUint32(28, rate * stride, true);
  view.setUint16(32, stride, true);
  view.setUint16(34, 16, true);
  tag(36, 'data');
  view.setUint32(40, bytes, true);
  let peak = 1;
  const cleaned = channels.map(channel => {
    const samples = cleanChannel(channel, rate);
    for (const sample of samples) peak = Math.max(peak, Math.abs(sample));
    return samples;
  });
  cleaned.forEach((channel, c) => {
    for (let i = 0; i < channel.length; i++) {
      view.setInt16(44 + i * stride + c * 2, Math.round(channel[i] * 32767 / peak), true);
    }
  });
  return buffer;
}

/** 每个声道抽取连续窗口对，避免跨越较长时间计算音色稳定性。 */
export function spectrum(channels: Float32Array[], rate: number, gate: number) {
  const edges = [250, 500, 1000, 2000, 4000, 8000, Infinity];
  const energy = edges.map(() => 0);
  const harmonics = Array<number>(HOP + 1).fill(0);
  const real = new Float64Array(SIZE);
  const imag = new Float64Array(SIZE);
  const power = new Float64Array(HOP + 1);
  const mask = new Uint8Array(HOP + 1);
  let tonal = 0;
  let overlap = 0;
  let pairs = 0;
  for (const channel of channels) {
    const step = Math.max(2 * SIZE, Math.ceil(channel.length / 300));
    for (let start = 0; start < channel.length; start += step) {
      let previous: number[] | undefined;
      let lastDb = 0;
      for (const offset of [start, start + SIZE]) {
        if (offset + SIZE > channel.length) break;
        imag.fill(0);
        let sum = 0;
        for (let i = 0; i < SIZE; i++) {
          const x = channel[offset + i];
          sum += x * x;
          real[i] = x * windowFn[i];
        }
        const level = 10 * Math.log10(sum / SIZE);
        if (level <= gate) continue;
        transform(real, imag, false);
        const frame = edges.map(() => 0);
        let total = 0;
        let band = 0;
        let peak = 1;
        for (let k = 1; k <= HOP; k++) {
          while (k * rate / SIZE >= edges[band]) band++;
          power[k] = real[k] ** 2 + imag[k] ** 2;
          if (power[k] > power[peak]) peak = k;
          frame[band] += power[k];
          energy[band] += power[k];
          total += power[k];
        }
        if (!total) continue;
        mask.fill(0);
        for (let k = 1; k < HOP; k++) {
          if (power[k] < power[k - 1] || power[k] <= power[k + 1]) continue;
          const background = (power[k > 3 ? k - 3 : k + 3] + power[Math.min(HOP, k + 3)]) / 2;
          if (power[k] < background * 8 || power[k] < total * 0.001) continue;
          mask.fill(1, k - 1, k + 2);
          // 以最强峰近似基频，仅统计二至八次倍频附近的显著谱峰。
          const n = Math.round(k / peak);
          if (peak >= 3 && n >= 2 && n <= 8 && Math.abs(k - n * peak) <= 1) harmonics[k] += power[k];
        }
        for (let k = 1; k <= HOP; k++) if (mask[k]) tonal += power[k];
        const distribution = frame.map(v => v / total);
        if (previous && Math.abs(level - lastDb) <= 3) {
          for (let j = 0; j < frame.length; j++) overlap += Math.min(previous[j], distribution[j]);
          pairs++;
        }
        previous = distribution;
        lastDb = level;
      }
    }
  }
  const total = energy.reduce((a, b) => a + b, 0);
  return {
    bands: energy.map(v => total ? 100 * v / total : 0),
    clarity: total ? 100 * tonal / total : 0,
    stability: pairs ? Math.min(100, 100 * overlap / pairs) : null,
    harmonics,
  };
}
