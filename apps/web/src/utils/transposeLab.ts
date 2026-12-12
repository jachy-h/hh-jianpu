import {
  calculateSemitoneDistance,
  getScoreVoices,
  midiToNote,
  noteToAbsoluteMidi,
  parse,
  transposeScore,
  type KeyName,
  type Measure,
  type Score,
  KEY_SEMITONE_OFFSET,
} from '@hh-jianpu/core';

export type TransposeDirection = 'up' | 'down';
export type TransposeLabMode = 'transpose' | 'rewrite-key';

/** 两个方向到达相同的目标调号，但跨八度时音域不同。 */
export function getTransposeDistances(from: KeyName, to: KeyName) {
  const up = (calculateSemitoneDistance(from, to) + 12) % 12;
  const down = up === 0 ? 0 : up - 12;
  const preferred: TransposeDirection = up <= Math.abs(down) ? 'up' : 'down';
  return { up, down, preferred };
}

// 相对大调中常见的半音拼写：♭2、♭3、♯4、♭6、♭7。
function spellRelativeMidi(midi: number) {
  const chromaticDegree = ((midi % 12) + 12) % 12;
  return [1, 3, 8, 10].includes(chromaticDegree)
    ? { ...midiToNote(midi + 1), accidental: 'flat' as const }
    : midiToNote(midi);
}

function rewriteMeasures(measures: Measure[], fromOffset: number, toOffset: number): Measure[] {
  if (fromOffset === toOffset) return measures;
  return measures.map(measure => ({
    ...measure,
    notes: measure.notes.map(note => note.type === 'note'
      ? { ...note, ...spellRelativeMidi(noteToAbsoluteMidi(note, fromOffset) - toOffset) }
      : note),
  }));
}

/** 返回独立的预览谱；不写入编辑器或原始曲谱。 */
export function createTransposeLabPreview(
  score: Score,
  targetKey: KeyName,
  mode: TransposeLabMode,
  direction: TransposeDirection,
): Score {
  if (mode === 'transpose') {
    const shifted = transposeScore(score, getTransposeDistances(score.metadata.key, targetKey)[direction]);
    // 核心函数会归一为升号；保留用户点选的等音调号写法。
    return { ...score, ...shifted, metadata: { ...shifted.metadata, key: targetKey } };
  }

  const from = KEY_SEMITONE_OFFSET[score.metadata.key];
  const to = KEY_SEMITONE_OFFSET[targetKey];
  return {
    ...score,
    metadata: { ...score.metadata, key: targetKey },
    measures: rewriteMeasures(score.measures, from, to),
    ...(score.secondaryVoice && {
      secondaryVoice: { ...score.secondaryVoice, measures: rewriteMeasures(score.secondaryVoice.measures, from, to) },
    }),
  };
}

/** 损坏或不含旋律的曲谱不进入预览。 */
export function parseTransposeLabScore(source: string): { score: Score | null; error: string | null } {
  try {
    const { score, errors } = parse(source);
    if (score && getScoreVoices(score).some(voice => voice.measures.some(measure =>
      measure.notes.some(note => note.type === 'note' && !note.isGrace)))) {
      return { score, error: null };
    }
    return { score: null, error: errors[0]?.message ?? '这份曲谱没有可预览的音符。' };
  } catch {
    return { score: null, error: '无法解析这份曲谱。' };
  }
}
