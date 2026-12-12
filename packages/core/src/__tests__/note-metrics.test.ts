import { describe, expect, it } from 'vitest';
import {
  createNoteMetrics,
  lineCountForBase,
  lineOffset,
  lowOctaveOffset,
} from '../renderer/note-metrics.js';

describe('音符装饰度量', () => {
  it('18px 下保持现有基准值', () => {
    const metrics = createNoteMetrics(18);
    expect(metrics.line.firstOffset).toBeCloseTo(12);
    expect(metrics.line.step).toBeCloseTo(4);
    expect(metrics.line.halfWidth).toBeCloseTo(8);
    expect(metrics.line.strokeWidth).toBeCloseTo(1.5);
    expect(metrics.octaveDot.upOffset).toBeCloseTo(18);
    expect(metrics.octaveDot.downOffset).toBeCloseTo(16);
    expect(metrics.dot.offsetX).toBeCloseTo(12);
    expect(metrics.trill.baseOffset).toBeCloseTo(22);
    expect(metrics.articulation.topOffset).toBeCloseTo(31.5);
    expect(metrics.slur.clearance).toBeCloseTo(5.4);
    expect(metrics.slur.strokeWidth).toBeCloseTo(1.5);
  });

  it('24 / 30 / 36px 下所有装饰符号按比例放大', () => {
    expect(createNoteMetrics(36).line.firstOffset).toBeCloseTo(24);
    expect(createNoteMetrics(36).line.step).toBeCloseTo(8);
    expect(createNoteMetrics(36).line.halfWidth).toBeCloseTo(16);
    expect(createNoteMetrics(36).line.strokeWidth).toBeCloseTo(3);
    expect(createNoteMetrics(36).octaveDot.upOffset).toBeCloseTo(36);
    expect(createNoteMetrics(36).octaveDot.downOffset).toBeCloseTo(32);
    expect(createNoteMetrics(36).octaveDot.radius).toBeCloseTo(4);
    expect(createNoteMetrics(36).dot.offsetX).toBeCloseTo(24);
    expect(createNoteMetrics(36).trill.baseOffset).toBeCloseTo(44);
    expect(createNoteMetrics(36).slur.clearance).toBeCloseTo(10.8);
    expect(createNoteMetrics(36).slur.strokeWidth).toBeCloseTo(3);

    expect(createNoteMetrics(24).line.firstOffset).toBeCloseTo(16);
    expect(createNoteMetrics(30).line.firstOffset).toBeCloseTo(20);
  });

  it('36px 减时线明显低于数字视觉底部', () => {
    const metrics = createNoteMetrics(36);
    expect(metrics.line.firstOffset).toBeGreaterThan(metrics.glyphBottom + 8);
  });

  it('低八度点始终位于最后一条减时线下方', () => {
    const metrics18 = createNoteMetrics(18);
    expect(lowOctaveOffset(metrics18, 0)).toBeCloseTo(16);
    expect(lowOctaveOffset(metrics18, 1)).toBeCloseTo(20);
    expect(lowOctaveOffset(metrics18, 2)).toBeCloseTo(24);

    const metrics36 = createNoteMetrics(36);
    expect(lowOctaveOffset(metrics36, 0)).toBeCloseTo(32);
    expect(lowOctaveOffset(metrics36, 1)).toBeCloseTo(40);
    expect(lowOctaveOffset(metrics36, 2)).toBeCloseTo(48);
    expect(lowOctaveOffset(metrics36, 2) - lineOffset(metrics36, 2)).toBeCloseTo(16);
  });

  it('按基础时值返回正确的减时线数量', () => {
    expect(lineCountForBase(4)).toBe(0);
    expect(lineCountForBase(8)).toBe(1);
    expect(lineCountForBase(16)).toBe(2);
    expect(lineCountForBase(32)).toBe(3);
  });
});
