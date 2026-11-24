export const BPM_MIN = 40;
export const BPM_MAX = 240;
export const DEFAULT_BPM = 120;

/** 120 BPM 时的基准平台间距（世界单位）。 */
export const PLATFORM_SPACING = 4.2;
export const BALL_RADIUS = 0.5;

/**
 * BPM 越高，平台之间越近；BPM 越低，平台之间越远。
 * 高 BPM 时单位时间内经过更多平台，画面自然更快。
 */
export const platformSpacingForBpm = (bpm: number): number =>
  PLATFORM_SPACING * Math.pow(DEFAULT_BPM / clampBpm(bpm), 0.45);


export const clamp = (value: number, min: number, max: number): number =>
  Math.min(max, Math.max(min, value));

export const clampBpm = (value: number): number => clamp(Math.round(value), BPM_MIN, BPM_MAX);

export const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;

export const smoothstep = (t: number): number => {
  const x = clamp(t, 0, 1);
  return x * x * (3 - 2 * x);
};

/** 帧率无关的指数平滑。 */
export const damp = (current: number, target: number, lambda: number, dt: number): number =>
  lerp(current, target, 1 - Math.exp(-lambda * dt));

const smoothNoiseFade = (t: number): number => t * t * t * (t * (t * 6 - 15) + 10);

const hash1D = (value: number, seed: number): number => {
  const hashed = Math.sin(value * 127.1 + seed * 311.7) * 43758.5453123;
  return hashed - Math.floor(hashed);
};

/** 一维平滑值噪声，返回约 [-1, 1]。 */
export const noise1D = (x: number, seed = 0): number => {
  const base = Math.floor(x);
  const fraction = x - base;
  const a = hash1D(base, seed) * 2 - 1;
  const b = hash1D(base + 1, seed) * 2 - 1;
  return lerp(a, b, smoothNoiseFade(fraction));
};

/** 多倍频一维噪声，近似 Perlin 噪声的稳定起伏。 */
export const fbm1D = (x: number, seed = 0, octaves = 3): number => {
  let amplitude = 1;
  let frequency = 1;
  let sum = 0;
  let normalizer = 0;
  for (let octave = 0; octave < octaves; octave += 1) {
    sum += noise1D(x * frequency, seed + octave * 37) * amplitude;
    normalizer += amplitude;
    amplitude *= 0.5;
    frequency *= 2.07;
  }
  return normalizer > 0 ? sum / normalizer : 0;
};

/** 一拍的秒数。 */
export const secondsPerBeat = (bpm: number): number => 60 / clampBpm(bpm);

/**
 * 跳跃高度随速度变化：慢速更高、更从容，快速更矮、更紧凑。
 * 返回的是球心额外抬升的世界单位。
 */
export const jumpHeightForBpm = (bpm: number): number => {
  const normalized = clamp((bpm - BPM_MIN) / (BPM_MAX - BPM_MIN), 0, 1);
  return lerp(3.1, 1.35, normalized);
};

/** 拍内抛物线偏移：phase 0 与 1 均为 0。 */
export const jumpOffset = (phase: number, height: number): number => {
  const t = clamp(phase, 0, 1);
  return 4 * t * (1 - t) * height;
};

/** 拍内竖直速度的归一化近似，用于拉伸/挤压。 */
export const jumpVelocity = (phase: number, height: number): number => {
  const t = clamp(phase, 0, 1);
  return (4 - 8 * t) * height;
};

/** 由平台索引派生的确定性伪随机数。 */
export const seededRandom = (seed: number): (() => number) => {
  let state = (seed ^ 0x9e3779b9) >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let value = state;
    value = Math.imul(value ^ (value >>> 15), value | 1);
    value ^= value + Math.imul(value ^ (value >>> 7), value | 61);
    return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
  };
};

/** 让角度保持在 [-PI, PI]，避免插值时绕远路。 */
export const shortestAngle = (angle: number): number => {
  let value = angle;
  while (value > Math.PI) value -= Math.PI * 2;
  while (value < -Math.PI) value += Math.PI * 2;
  return value;
};
