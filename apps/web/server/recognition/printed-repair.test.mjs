import { describe, expect, it } from 'vitest';
import { recognizePrintedGroups } from './printed-repair.mjs';

const note = (digit, x, y) => ({ digit, bbox: { x, y, w: 10, h: 20 } });
const row = (nums, barlineXs) => ({ nums, barlineXs });

describe('印刷谱的前奏、过门与尾奏括号', () => {
  it('保留括号内的音符 1 和圆滑线，移除被识别成小节线的括号', () => {
    const notes = [note(1, 20, 10), note(2, 45, 10), note(3, 70, 10), note(4, 95, 10), note(5, 135, 10)];
    notes[0].slurStart = 1;
    notes[1].slurStop = 1;
    const page = [row(notes, [10, 62, 113, 122])];
    const [result] = recognizePrintedGroups(page, [[6, 5, 8, 30, true], [109, 5, 8, 30, false]]);
    expect(result.barlineXs).toEqual([62, 122]);
    expect(result.nums.map(n => n.digit)).toEqual([1, 2, 3, 4, 5]);
    expect(result.nums.map(n => Boolean(n.inIntro))).toEqual([true, true, true, true, false]);
    expect(result.nums[0]).toMatchObject({ introStart: true, slurStart: 1 });
    expect(result.nums[1].slurStop).toBe(1);
    expect(result.nums[3].introEnd).toBe(true);
  });

  it('跨行配对括号，保留末音的延长线并排除误读为数字的括号', () => {
    const marks = [[8, 5, 8, 30, true], [100, 65, 8, 30, false]];
    const opening = { digit: 1, bbox: { x: 8, y: 5, w: 8, h: 30 } };
    const closing = { digit: 1, bbox: { x: 100, y: 65, w: 8, h: 30 } };
    const sustained = { ...note(3, 20, 70), augment: 2, augmentRects: [{ x: 54, w: 9 }, { x: 80, w: 9 }] };
    const page = [row([opening, note(1, 25, 10), note(2, 55, 10)], [95]),
      row([sustained, closing, note(4, 125, 70)], [115])];
    const [first, last] = recognizePrintedGroups(page, marks);
    expect(first.nums.map(n => n.digit)).toEqual([1, 2]);
    expect(first.nums[0].introStart).toBe(true);
    expect(last.nums.map(n => n.digit)).toEqual([3, 4]);
    expect(last.nums[0]).toMatchObject({ augment: 2, introEnd: true });
    expect(last.nums[1].inIntro).toBeUndefined();
  });

  it('高括号遮蔽小节线检测时从匹配的几何谱行找回小节线', () => {
    const page = [row([note(1, 20, 10), note(2, 45, 10), note(3, 90, 10)], [10, 65])];
    const marks = [[6, -10, 8, 60, true], [61, -10, 8, 60, false]];
    const geometry = [{ source: '1 2 | 3 |', flags: [], center_y: 20, bar_xs: [10, 65, 76, 112] }];
    const [result] = recognizePrintedGroups(page, marks, { geometry });
    expect(result.barlineXs).toEqual([76, 112]);
    expect(result.nums.map(n => Boolean(n.inIntro))).toEqual([true, true, false]);
  });

  it('忽略未配对的括号以及谱行上下方的标点', () => {
    const page = [row([note(1, 20, 10), note(2, 45, 10)], [10, 65])];
    expect(recognizePrintedGroups(page, [[6, 5, 8, 30, true], [61, 45, 8, 30, false]])).toBe(page);
  });
});
