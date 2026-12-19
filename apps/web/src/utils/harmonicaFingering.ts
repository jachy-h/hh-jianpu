export const HOLE_TUNING = [
  // 顺序：吹、吸、按键吹、按键吸；第 12 孔按键吸为 D7。
  [60, 62, 61, 63], [64, 65, 65, 66], [67, 69, 68, 70], [72, 71, 73, 72],
  [72, 74, 73, 75], [76, 77, 77, 78], [79, 81, 80, 82], [84, 83, 85, 84],
  [84, 86, 85, 87], [88, 89, 89, 90], [91, 93, 92, 94], [96, 95, 97, 98],
] as const;
export const HARMONICA_PRACTICE_NOTES = [...new Set<number>(HOLE_TUNING.flat())].sort((a, b) => a - b);

interface HarmonicaFingering {
  readonly hole: number;
  readonly breath: 'blow' | 'draw';
  readonly slide: boolean;
}

/** 优先不用推键。同为吹音的 4/5、8/9 孔优先取下一组的起点。 */
export function getHarmonicaFingering(midi: number): HarmonicaFingering | null {
  for (const mode of [0, 1, 2, 3] as const) {
    for (let hole = HOLE_TUNING.length; hole >= 1; hole--) {
      if (HOLE_TUNING[hole - 1][mode] === midi) return { hole, breath: mode % 2 === 0 ? 'blow' : 'draw', slide: mode >= 2 };
    }
  }
  return null;
}

export const HARMONICA_EXAMPLE = `标题：认识第 5 孔
调号：C
拍号：4/4
速度：72
Q 1' 2' #2' 0 | 3' 4' #4' 0 ||`;
