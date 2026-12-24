export const DASHBOARD_SAMPLE_THRESHOLD = 20;

export function remainingSamples(samples: number): number {
  return Math.max(0, DASHBOARD_SAMPLE_THRESHOLD - samples);
}

/** 悬停说明里的样本缺口文案；无缺口时返回空。 */
export function formatSampleShortfall(remaining?: number | null): string | undefined {
  if (typeof remaining !== 'number' || !Number.isFinite(remaining) || remaining <= 0) return undefined;
  return `还差 ${Math.round(remaining)} 个`;
}
