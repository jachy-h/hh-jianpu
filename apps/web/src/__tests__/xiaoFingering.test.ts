import { describe, expect, it } from 'vitest';
import { findFollowNote, prepareFollowScore } from '../utils/instrumentFollow';
import { getXiaoFingering, XIAO_EXAMPLE, XIAO_PREVIEW_NOTES } from '../utils/xiaoFingering';

describe('八孔 G 调洞箫指法', () => {
  it('显示全按筒音 D4 和开下手孔的 G4', () => {
    expect(getXiaoFingering(62)).toEqual({ openHoles: [], overblow: false });
    expect(getXiaoFingering(67)).toEqual({ openHoles: [1, 3, 4], overblow: false });
  });
  it('正确区分背孔打开的叉指与同指法的八度超吹', () => {
    expect(getXiaoFingering(72)).toEqual({ openHoles: [1, 4, 8], overblow: false });
    expect(getXiaoFingering(74)).toEqual({ openHoles: [], overblow: true });
    expect(getXiaoFingering(79)).toEqual({ openHoles: [1, 3, 4], overblow: true });
  });
  it('未核对的半音和高音不套用近似指法，查表选项只列收录音', () => {
    for (const midi of [60, 63, 94, 100]) {
      expect(getXiaoFingering(midi)).toBeNull();
      expect(XIAO_PREVIEW_NOTES).not.toContain(midi);
    }
    expect(XIAO_PREVIEW_NOTES.every(midi => getXiaoFingering(midi) !== null)).toBe(true);
  });
  it('拓展常用超吹音，并标注来自实测箫型的高音参考指法', () => {
    expect(getXiaoFingering(77)).toEqual({ openHoles: [1, 2], overblow: true });
    expect(getXiaoFingering(84)).toEqual({ openHoles: [1, 2, 7], overblow: true, reference: true });
    expect(getXiaoFingering(98)).toEqual({ openHoles: [1, 2, 3, 5, 8], overblow: true, reference: true });
  });
  it('示例从实际 D4 起，能演示叉指、超吹与休止', () => {
    const { frames } = prepareFollowScore(XIAO_EXAMPLE);
    expect([0.2, 3.2, 6.2, 7.2, 8.2].map(beat => findFollowNote(frames, beat)?.midi ?? null))
      .toEqual([62, 67, 72, 74, null]);
  });
});
