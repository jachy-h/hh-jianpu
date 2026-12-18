import { describe, expect, it } from 'vitest';
import { createLayout, durationInBeats, parse } from '@hh-jianpu/core';
import { STAFF_LANE_GAP, applyCombinedLayout, applyStaffOnlyLayout, combinedStaffNoteX, combinedStaffRegions } from './combined-layout';
import { readStaffModel } from './model';

const source = `调号: C
拍号: 4/4
Q 1 1 5 5 | 6 6 5 - | 4 4 3 3 | 2 2 1 - |`;

function fixture() {
  const { score } = parse(source);
  if (!score) throw new Error('测试曲谱解析失败');
  const { model } = readStaffModel(score);
  if (!model) throw new Error('测试五线谱转换失败');
  const base = createLayout(score, { layoutMode: 'time', width: 800, respectSourceLineBreaks: true });
  return { base, model, combined: applyCombinedLayout(base, model) };
}

describe('五线谱+简谱时值对齐', () => {
  it('在简谱行上方预留五线谱行，不改变横向坐标与原始布局', () => {
    const { base, model, combined } = fixture();
    expect(combined.lines).toHaveLength(base.lines.length);
    const regions = combinedStaffRegions(combined, model);
    expect(regions).toHaveLength(base.lines.length);
    let accumulated = 0;
    for (const [index, baseLine] of base.lines.entries()) {
      const combinedLine = combined.lines[index];
      const region = regions[index];
      const delta = region.height + STAFF_LANE_GAP;
      expect(combinedLine.y).toBe(baseLine.y + accumulated);
      expect(combinedLine.height).toBe(baseLine.height + delta);
      expect(combinedLine.measures[0].y).toBe(baseLine.measures[0].y + accumulated + delta);
      expect(combinedLine.measures[0].notes[0].x).toBe(baseLine.measures[0].notes[0].x);
      expect(combinedLine.measures[0].notes[0].y).toBe(baseLine.measures[0].notes[0].y + accumulated + delta);
      accumulated += delta;
    }
    expect(combined.height).toBeGreaterThan(base.height);
    // 原始布局不被修改，便于其他消费者继续复用。
    expect(base.lines[0].measures[0].y).toBeLessThan(combined.lines[0].measures[0].y);
  });

  it('单独五线谱时值视图与对照模式使用相同的行高和小节横向坐标', () => {
    const { base, model, combined } = fixture();
    const staffOnly = applyStaffOnlyLayout(base, model);
    expect(staffOnly.lines).toHaveLength(combined.lines.length);
    for (const [index, combinedLine] of combined.lines.entries()) {
      const staffLine = staffOnly.lines[index];
      expect(staffLine.measures.map(measure => measure.x)).toEqual(combinedLine.measures.map(measure => measure.x));
      expect(staffLine.measures.map(measure => measure.width)).toEqual(combinedLine.measures.map(measure => measure.width));
      expect(staffLine.measures[0].timeGeometry).toEqual(combinedLine.measures[0].timeGeometry);
      expect(staffLine.height).toBeLessThan(combinedLine.height);
    }
    expect(staffOnly.lines[0].y).toBe(base.lines[0].y);
  });

  it('五线谱音符按拍点对齐到简谱音符的 X 坐标', () => {
    const { combined } = fixture();
    const measure = combined.lines[0].measures[0];
    for (const [index, note] of measure.notes.entries()) {
      const beat = measure.notes.slice(0, index).reduce((sum, item) => sum + durationInBeats(item.note), 0);
      expect(combinedStaffNoteX(measure, beat)).toBeCloseTo(note.x, 5);
    }
  });
});
