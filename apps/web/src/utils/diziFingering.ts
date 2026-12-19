// 六孔小G调笛子（筒音作 5，筒音 D4）；孔号 1–6 从笛尾向膜孔数，6 孔靠近膜孔。
// 基础与第二音区参考《笛子指法大全》筒音作 5（含半音）与 The Laptop 六孔笛 12 音指法表。
export interface DiziFingering {
  readonly openHoles: readonly number[];
  readonly halfHoles: readonly number[];
  readonly overblow: boolean;
}

interface DiziEntry {
  readonly midi: number;
  readonly open: readonly number[];
  readonly half?: readonly number[];
  readonly overblow?: boolean;
}

const BASIC_AND_SECOND_REGISTER: readonly DiziEntry[] = [
  { midi: 62, open: [] }, // 低音 5，全按筒音 D4
  { midi: 63, open: [], half: [1] }, // 低音 #5
  { midi: 64, open: [1] }, // 低音 6
  { midi: 65, open: [2] }, // 低音 #6
  { midi: 66, open: [1, 2] }, // 低音 7
  { midi: 67, open: [1, 2, 3] }, // 中音 1
  { midi: 68, open: [1, 2, 3], half: [4] }, // 中音 #1
  { midi: 69, open: [1, 2, 3, 4] }, // 中音 2
  { midi: 70, open: [1, 2, 3, 4], half: [5] }, // 中音 #2 / 降 3
  { midi: 71, open: [1, 2, 3, 4, 5] }, // 中音 3
  { midi: 72, open: [1, 2, 3, 6] }, // 中音 4，叉口指法
  { midi: 73, open: [1, 2, 3, 4, 5, 6] }, // 中音 #4
  { midi: 74, open: [], overblow: true }, // 中音 5，全按超吹
  { midi: 75, open: [], half: [1], overblow: true }, // 中音 #5
  { midi: 76, open: [1], overblow: true }, // 中音 6
  { midi: 77, open: [2], overblow: true }, // 中音 #6
  { midi: 78, open: [1, 2], overblow: true }, // 中音 7
  { midi: 79, open: [1, 2, 3], overblow: true }, // 高音 1
  { midi: 80, open: [1, 2, 3], half: [4], overblow: true }, // 高音 #1
  { midi: 81, open: [1, 2, 3, 4], overblow: true }, // 高音 2
  { midi: 82, open: [1, 2, 3, 4], half: [5], overblow: true }, // 高音 #2
  { midi: 83, open: [1, 2, 3, 4, 5], overblow: true }, // 高音 3
  { midi: 84, open: [1, 6], overblow: true }, // 高音 4
  { midi: 85, open: [1, 2, 3, 4, 5, 6], overblow: true }, // 高音 #4
  { midi: 86, open: [6], overblow: true }, // 高音 5
];

const fingerings = new Map<number, DiziFingering>();
for (const { midi, open, half = [], overblow = false } of BASIC_AND_SECOND_REGISTER) {
  fingerings.set(midi, { openHoles: open, halfHoles: half, overblow });
}

/** 已收录的指法。没收录的音不回落到其他音或八度。 */
export function getDiziFingering(midi: number): DiziFingering | null {
  return fingerings.get(midi) ?? null;
}

export const DIZI_MIN_PRACTICE_MIDI = 62;
export const DIZI_MAX_PRACTICE_MIDI = 86;
export const DIZI_PRACTICE_NOTES = Array.from(
  { length: DIZI_MAX_PRACTICE_MIDI - DIZI_MIN_PRACTICE_MIDI + 1 },
  (_, index) => DIZI_MIN_PRACTICE_MIDI + index,
);
export const DIZI_PREVIEW_NOTES = [...fingerings.keys()].sort((a, b) => a - b);
export const DIZI_EXAMPLE = `标题：笛子基础练习
调号：G
拍号：4/4
速度：72
Q 5, 6, 7, 1 | 2 b3 4 5 | 6 5 - 0 ||`;
