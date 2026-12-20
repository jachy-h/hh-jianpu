/** 实测偏差分级：准确 / 轻微 / 明显。 */
export type PitchTier = 'accurate' | 'slight' | 'off';

const TIER_COLORS: Record<PitchTier, string> = {
  accurate: 'var(--hh-success-text)',
  slight: 'var(--hh-warning-text)',
  off: 'var(--hh-error-text)',
};

/** 绿色准确区的半宽：±25 音分（四分之一半音）。 */
export const ACCURATE_CENTS = 25;
/** 轻微偏差上限：±50 音分（半个半音）。 */
const SLIGHT_CENTS = 50;

/** 把半音差映射为偏差分级。 */
export function pitchDeviationTier(diff: number): PitchTier {
  const cents = Math.abs(diff) * 100;
  if (cents <= ACCURATE_CENTS) return 'accurate';
  if (cents <= SLIGHT_CENTS) return 'slight';
  return 'off';
}

/** 返回偏差分级对应的主题色。 */
export function pitchTierColor(tier: PitchTier): string {
  return TIER_COLORS[tier];
}
