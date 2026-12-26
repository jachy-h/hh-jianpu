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

// 三组自然音，第一、五、九孔吹气分别为 C4、C5、C6。
export const NATURAL_HOLES = [
  [60,62], [64,65], [67,69], [72,71],
  [72,74], [76,77], [79,81], [84,83],
  [84,86], [88,89], [91,93], [96,95],
] as const;
export const NATURAL_NOTES = new Set<number>(NATURAL_HOLES.flat());
export function naturalHole(midi: number) {
  for (let i = NATURAL_HOLES.length - 1; i >= 0; i--) {
    if (NATURAL_HOLES[i][0] === midi) return {hole:i+1, breath:'blow', slide:false};
    if (NATURAL_HOLES[i][1] === midi) return {hole:i+1, breath:'draw', slide:false};
  }
  return null;
}
export const TWELVE_HOLE_EXAMPLE = `标题：认识第 5 孔
调号：C
拍号：4/4
速度：72
Q 1' 2' 1' 0 | 2' 1' 2' 0 ||`;
