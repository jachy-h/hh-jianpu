// 八孔 G 调洞箫（筒音 D4）；孔号自下往上，8 是背面的拇指孔。
// 基础音区使用 Scott August《The Xiao》第 3 页指法的 G 调对应音；
// Lan/Waltham 实测：第二音区多数同指法超吹，C6 例外。本表仅列已核对音位。
const BASIC_OPEN_HOLES = [
  [62, []],                     // D4
  [64, [1]],                    // E4
  [65, [1, 2]],                 // F4
  [66, [1, 3]],                 // F♯4
  [67, [1, 3, 4]],              // G4，2 孔可继续按住
  [69, [1, 3, 4, 5]],           // A4
  [70, [1, 2, 4, 5, 6]],        // B♭4
  [71, [1, 3, 4, 5, 7]],        // B4
  [72, [1, 4, 8]],              // C5，叉指
  [73, [1, 3, 4, 5, 7, 8]],     // C♯5
] as const satisfies readonly (readonly [number, readonly number[]])[];
const OVERBLOW_NOTES = new Set<number>([62, 64, 66, 67, 69, 71]);

interface XiaoFingering {
  readonly openHoles: readonly number[];
  readonly overblow: boolean;
}

const fingerings = new Map<number, XiaoFingering>();
for (const [midi, openHoles] of BASIC_OPEN_HOLES) {
  fingerings.set(midi, { openHoles, overblow: false });
  if (OVERBLOW_NOTES.has(midi)) fingerings.set(midi + 12, { openHoles, overblow: true });
}

/** 已核对的基础指法。没收录的音不回落到其他音或八度。 */
export function getXiaoFingering(midi: number): XiaoFingering | null {
  return fingerings.get(midi) ?? null;
}

export const XIAO_PREVIEW_NOTES = [...fingerings.keys()].sort((a, b) => a - b);
export const XIAO_EXAMPLE = `标题：洞箫基础练习
调号：G
拍号：4/4
速度：72
Q 5, 6, 7, 1 | 2 3 4 5 | 0 1' 6 5 ||`;
