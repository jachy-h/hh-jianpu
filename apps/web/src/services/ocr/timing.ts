// 识谱等待时间估算：只在本机记录"图片像素数 → 实际耗时"的匿名样本，
// 用于给出预计总时长与剩余时间；不保存图片、源码或任何可识别内容。
export interface RecognitionTimingSample {
  readonly pixels: number;
  readonly totalMs: number;
  readonly at: number;
}

export interface TimingStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

export const TIMING_SAMPLES_KEY = 'hh-jianpu:omr:timing-samples:v1';

const MAX_SAMPLES = 12;
const FALLBACK_BASE_MS = 3800;
const FALLBACK_MS_PER_MEGAPIXEL = 1300;
const MIN_ESTIMATE_MS = 1500;
const MAX_ESTIMATE_MS = 90000;

const clamp = (value: number, min: number, max: number): number => Math.min(max, Math.max(min, value));

function median(values: readonly number[]): number {
  if (!values.length) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const middle = sorted.length >> 1;
  return sorted.length % 2 ? sorted[middle]! : (sorted[middle - 1]! + sorted[middle]!) / 2;
}

function isSample(value: unknown): value is RecognitionTimingSample {
  if (!value || typeof value !== 'object') return false;
  const sample = value as Partial<RecognitionTimingSample>;
  return Number.isFinite(sample.pixels) && Number(sample.pixels) > 0
    && Number.isFinite(sample.totalMs) && Number(sample.totalMs) > 0
    && Number.isFinite(sample.at) && Number(sample.at) > 0;
}

/** 从 localStorage 内容解析历史样本，坏数据直接忽略。 */
export function parseTimingSamples(raw: string | null): RecognitionTimingSample[] {
  if (!raw) return [];
  try {
    const parsed: unknown = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter(isSample).slice(-MAX_SAMPLES) : [];
  } catch {
    return [];
  }
}

function defaultStorage(): TimingStorage | null {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage;
  } catch {
    return null;
  }
}

/** 读取本机历史耗时样本；隐私模式或存储异常时返回空数组。 */
export function readTimingSamples(storage: TimingStorage | null = defaultStorage()): RecognitionTimingSample[] {
  try {
    return parseTimingSamples(storage?.getItem(TIMING_SAMPLES_KEY) ?? null);
  } catch {
    return [];
  }
}

/** 识别成功后追加一条耗时样本，最多保留 12 条。 */
export function recordTimingSample(
  sample: RecognitionTimingSample,
  storage: TimingStorage | null = defaultStorage(),
): RecognitionTimingSample[] {
  if (!isSample(sample)) return readTimingSamples(storage);
  try {
    const next = [...readTimingSamples(storage), sample].slice(-MAX_SAMPLES);
    storage?.setItem(TIMING_SAMPLES_KEY, JSON.stringify(next));
    return next;
  } catch {
    return readTimingSamples(storage);
  }
}

/** 无历史样本时的保守估计：以像素数为主，限制在 2.6–30 秒。 */
export function fallbackRecognitionMs(pixels: number): number {
  const area = Number.isFinite(pixels) && pixels > 0 ? pixels : 1_000_000;
  return clamp(FALLBACK_BASE_MS + (area / 1_000_000) * FALLBACK_MS_PER_MEGAPIXEL, 2600, 30000);
}

/** 按图片像素数选取最接近的历史样本，估算本次识别总耗时。 */
export function estimateRecognitionMs(
  pixels: number,
  samples: readonly RecognitionTimingSample[],
): number {
  const area = Number.isFinite(pixels) && pixels > 0 ? pixels : 1_000_000;
  const valid = samples.filter(isSample);
  if (!valid.length) return fallbackRecognitionMs(area);

  const nearest = valid
    .map((sample) => ({ sample, distance: Math.abs(Math.log2(area / sample.pixels)) }))
    .sort((a, b) => a.distance - b.distance)
    .slice(0, 3)
    .map(({ sample }) => sample);
  const samplePixels = median(nearest.map((sample) => sample.pixels));
  const sampleMs = median(nearest.map((sample) => sample.totalMs));
  // 耗时随面积增长但通常慢于线性；0.3 次幂只做温和修正。
  const scaled = sampleMs * Math.pow(area / Math.max(1, samplePixels), 0.3) * 1.06;
  return clamp(scaled, MIN_ESTIMATE_MS, MAX_ESTIMATE_MS);
}

/** 根据已用时间和真实进度修正总时长；进度不足 10% 时保留历史先验。 */
export function refineEstimate(priorMs: number, elapsedMs: number, fraction: number): number {
  const prior = clamp(Number.isFinite(priorMs) ? priorMs : fallbackRecognitionMs(0), MIN_ESTIMATE_MS, MAX_ESTIMATE_MS);
  const elapsed = Math.max(0, Number.isFinite(elapsedMs) ? elapsedMs : 0);
  const progress = Number.isFinite(fraction) ? clamp(fraction, 0, 1) : 0;
  if (progress < 0.1) return prior;
  const observed = elapsed / Math.min(0.97, progress);
  // 进度越靠后越相信实测速度；前段仍保留历史先验，避免解码/几何这类快阶段把总时长压得过低。
  const weight = clamp(progress, 0.15, 0.85);
  const blended = observed * weight + prior * (1 - weight);
  const lower = Math.max(800, elapsed + 400);
  return clamp(blended, lower, Math.max(lower, prior * 4, observed * 0.9));
}

/** 把毫秒格式化成等待层使用的短文案。 */
export function formatDuration(ms: number): string {
  if (!Number.isFinite(ms) || ms <= 0) return '少于 1 秒';
  const seconds = Math.max(1, Math.ceil(ms / 1000));
  if (seconds < 60) return `${seconds} 秒`;
  const minutes = Math.floor(seconds / 60);
  const rest = seconds % 60;
  return rest ? `${minutes} 分 ${String(rest).padStart(2, '0')} 秒` : `${minutes} 分钟`;
}
