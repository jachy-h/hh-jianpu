export const names = 'CDEFGAB';
export const offsets = [0, 2, 4, 5, 7, 9, 11];

/** 根据谱表及自然音序号计算琴键、音高和谱位。 */
export function readingNote(treble: boolean, index: number) {
  // 以 C 为每组起点，谱位从第一线向上按线、间计数。
  const step = index + (treble ? 0 : 4);
  const octave = (treble ? 4 : 2) + Math.floor(step / 7);
  const key = step % 7;
  return {
    key, label: names[key] + octave,
    midi: 12 * (octave + 1) + offsets[key],
    position: index - (treble ? 2 : 0),
  };
}
