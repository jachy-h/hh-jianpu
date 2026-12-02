import { describe, expect, it } from 'vitest';
import { shareBeam } from './local.mjs';

const note = x => ({ bbox: { x, y: 100, w: 10, h: 20 } });

describe('减时线分组', () => {
  it('没有减时线几何时按音符间距猜测', () => {
    expect(shareBeam(note(0), note(15), 10)).toBe(true);
    expect(shareBeam(note(0), note(30), 10)).toBe(false);
  });

  it('减时线连续时不受音符间距影响', () => {
    expect(shareBeam(note(0), note(100), 10, [[0, 118, 111]])).toBe(true);
  });

  it('沿倾斜减时线检查两端是否都在对应音符下方', () => {
    const tilted = { bbox: { ...note(65).bbox, y: 106 } };
    expect(shareBeam(note(0), tilted, 10, [[0, 121, 75, 127]])).toBe(true);
    expect(shareBeam(tilted, note(130), 10, [[65, 127, 140, 121]])).toBe(true);
    expect(shareBeam(note(0), tilted, 10, [[0, 122, 75, 116]])).toBe(false);
  });

  it('原图减时线分开时即使音符很近也不合并', () => {
    expect(shareBeam(note(0), note(15), 10, [[0, 118, 9], [15, 118, 25]])).toBe(false);
  });

  it('减时线几何为空时退回间距猜测', () => {
    expect(shareBeam(note(0), note(15), 10, [])).toBe(true);
  });

  it('远离音符底部的横线不算减时线', () => {
    expect(shareBeam(note(0), note(100), 10, [[0, 90, 111]])).toBe(false);
  });
});
