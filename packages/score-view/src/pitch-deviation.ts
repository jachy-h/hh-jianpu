const INTERVAL_NAMES = ['', '小二度', '大二度', '小三度', '大三度', '纯四度', '三全音', '纯五度', '小六度', '大六度', '小七度', '大七度'] as const;

export interface PitchDeviationText {
  /** 偏高为正、偏低为负，单位为音分。 */
  readonly cents: number;
  /** 第一行：具体偏差值。 */
  readonly value: string;
  /** 第二行：更专业的音程/音准描述。 */
  readonly hint: string;
}

/** 将半音差转成“音分 + 音程”的专业偏差描述。 */
export function describePitchDeviation(diff: number): PitchDeviationText {
  if (!Number.isFinite(diff)) return { cents: 0, value: '无法判断偏差', hint: '音高数据不完整' };
  const cents = Math.round(diff * 100);
  const abs = Math.abs(cents);
  const high = cents > 0;
  if (abs <= 10) return { cents, value: `偏差 ${abs} 音分`, hint: '音准良好（±10 音分内）' };
  if (abs <= 25) return { cents, value: `${high ? '偏高' : '偏低'} ${abs} 音分`, hint: '音准尚可（±25 音分内）' };
  if (abs < 50) return { cents, value: `${high ? '偏高' : '偏低'} ${abs} 音分`, hint: '轻微偏差（未超过四分之一音）' };
  if (abs < 100) return { cents, value: `${high ? '偏高' : '偏低'} ${abs} 音分`, hint: '明显偏差（接近半个半音）' };
  const semitones = abs / 100;
  const nearest = Math.round(semitones);
  const nearExact = Math.abs(semitones - nearest) <= 0.1;
  const interval = nearExact
    ? `${high ? '高' : '低'}了${intervalName(nearest)}`
    : `${high ? '高' : '低'}约 ${semitones.toFixed(1)} 个半音`;
  return {
    cents,
    value: `${high ? '偏高' : '偏低'} ${semitones.toFixed(1).replace(/\.0$/, '')} 个半音`,
    hint: `${interval}（${abs} 音分）`,
  };
}

function intervalName(semitones: number): string {
  if (semitones === 12) return '一个八度';
  if (semitones > 12) {
    const octaves = Math.floor(semitones / 12);
    const rest = semitones % 12;
    const octaveText = octaves === 1 ? '一个八度' : `${octaves} 个八度`;
    return rest === 0 ? octaveText : `${octaveText}加${INTERVAL_NAMES[rest] ?? `${rest} 个半音`}`;
  }
  return INTERVAL_NAMES[semitones] ?? `${semitones} 个半音`;
}
