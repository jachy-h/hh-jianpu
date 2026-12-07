import { describe, it, expect, beforeEach } from 'vitest';
import { calculateNoteBoundingBox, clearBoundingBoxCache } from '../renderer/bounding-box.js';
import { NoteElement } from '../types/index.js';

describe('BoundingBox Cache', () => {
  beforeEach(() => {
    clearBoundingBoxCache();
  });

  it('should cache bounding box calculations', () => {
    const note: NoteElement = {
      type: 'note',
      pitch: 5,
      octave: 0,
      duration: { base: 4, dots: 0 },
      dot: false,
    };
    
    const bbox1 = calculateNoteBoundingBox(note, 18, 0, 0);
    const bbox2 = calculateNoteBoundingBox(note, 18, 0, 0);

    // 缓存命中时应直接返回同一个对象，而不是重新计算。
    expect(bbox2).toBe(bbox1);
    expect(bbox1).toEqual(bbox2);
  });

  it('should clear cache correctly', () => {
    const note: NoteElement = {
      type: 'note',
      pitch: 5,
      octave: 0,
      duration: { base: 4, dots: 0 },
      dot: false,
    };
    
    const beforeClear = calculateNoteBoundingBox(note, 18, 0, 0);
    clearBoundingBoxCache();

    // 缓存清空后应重新计算并创建新对象。
    const afterClear = calculateNoteBoundingBox(note, 18, 0, 0);
    expect(afterClear).not.toBe(beforeClear);
    expect(afterClear).toEqual(beforeClear);
  });

  it('should cache different notes separately', () => {
    const note1: NoteElement = {
      type: 'note',
      pitch: 5,
      octave: 0,
      duration: { base: 4, dots: 0 },
      dot: false,
    };
    
    const note2: NoteElement = {
      type: 'note',
      pitch: 6,
      octave: 2, // 高八度，有不同的边界框
      duration: { base: 4, dots: 0 },
      dot: false,
    };
    
    const bbox1 = calculateNoteBoundingBox(note1, 18, 0, 0);
    const bbox2 = calculateNoteBoundingBox(note2, 18, 0, 0);
    
    // 不同的音符应该有不同的边界框
    expect(bbox1).not.toEqual(bbox2);
    
    // 再次调用应该使用缓存
    const bbox1Cached = calculateNoteBoundingBox(note1, 18, 0, 0);
    const bbox2Cached = calculateNoteBoundingBox(note2, 18, 0, 0);
    
    expect(bbox1Cached).toEqual(bbox1);
    expect(bbox2Cached).toEqual(bbox2);
  });
});