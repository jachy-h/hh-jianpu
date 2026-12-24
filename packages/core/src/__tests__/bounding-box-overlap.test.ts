import { describe, it, expect } from 'vitest';
import { calculateNoteBoundingBox } from '../renderer/bounding-box.js';
import {
  createNoteMetrics,
  lineCountForBase,
  lineOffset,
  lowOctaveOffset,
} from '../renderer/note-metrics.js';
import { NoteElement } from '../types/index.js';
import { parse } from '../parser/parser.js';
import { createLayout } from '../renderer/layout.js';

describe('BoundingBox Overlap Check', () => {
  it('should place low octave dots below the second beam line for 6,//', () => {
    // 音符 "6,//"：低八度（octave = -1）+ 十六分音符（base = 16）
    const note: NoteElement = {
      type: 'note',
      pitch: 6,
      octave: -1, // 低八度
      duration: { base: 16, dots: 0 }, // 十六分音符
      dot: false,
    };

    const fontSize = 18;
    const x = 100;
    const y = 100;
    const metrics = createNoteMetrics(fontSize);
    const lineCount = lineCountForBase(note.duration.base);
    const lastLineY = y + lineOffset(metrics, lineCount);
    const lowOctaveDotY = y + lowOctaveOffset(metrics, lineCount);

    // 低音点要在最后一条减时线下方，且留出点为半径的空间。
    expect(lowOctaveDotY - lastLineY).toBeGreaterThanOrEqual(metrics.octaveDot.radius * 2);

    const bbox = calculateNoteBoundingBox(note, fontSize, x, y);
    expect(bbox.vertical.bottom).toBeGreaterThanOrEqual(
      lowOctaveDotY + metrics.octaveDot.radius,
    );
  });

  it('should calculate correct bounding box for low octave with multiple beam lines', () => {
    const note: NoteElement = {
      type: 'note',
      pitch: 5,
      octave: -2, // 两个低八度点
      duration: { base: 32, dots: 0 }, // 三十二分音符，三条减时线
      dot: false,
    };

    const fontSize = 18;
    const x = 100;
    const y = 100;
    const metrics = createNoteMetrics(fontSize);
    const lineCount = lineCountForBase(note.duration.base);
    const lastLineY = y + lineOffset(metrics, lineCount);
    const bbox = calculateNoteBoundingBox(note, fontSize, x, y);

    expect(lineCount).toBe(3);
    expect(bbox.vertical.height).toBeGreaterThan(fontSize);
    expect(bbox.vertical.bottom).toBeGreaterThanOrEqual(
      y + lowOctaveOffset(metrics, lineCount)
        + (2 - 1) * metrics.octaveDot.step
        + metrics.octaveDot.radius,
    );
    expect(lastLineY).toBeLessThan(y + lowOctaveOffset(metrics, lineCount));
  });

  it('should keep low octave dots clear of lyrics in 24px natural layout', () => {
    const { score, errors } = parse('Q 5,/ 6,/ 5,/ 6,/ 5,/ 6,/ 5,/ 6,/ |\nC 摆 好 啊 啊 啊 啊 啊 啊');
    expect(errors).toEqual([]);

    const fontSize = 24;
    const layout = createLayout(score!, { width: 800, noteFontSize: fontSize, layoutMode: 'natural' });
    const measure = layout.lines[0].measures[0];
    const notePosition = measure.notes[0];
    const lyric = measure.lyrics![0];
    const metrics = createNoteMetrics(fontSize);
    const lineCount = lineCountForBase(notePosition.note.type === 'note' || notePosition.note.type === 'rest'
      ? notePosition.note.duration.base
      : 4);
    const dotOffset = lowOctaveOffset(metrics, lineCount);
    const dotBottom = notePosition.y + dotOffset + metrics.octaveDot.radius;
    // 中文字形顶部按保守比例估算，低音点下缘需留在歌词字形上方。
    const lyricTop = lyric.y - fontSize * 0.85 * 0.95;

    expect(lineCount).toBe(1);
    expect(dotOffset - lineOffset(metrics, lineCount)).toBeGreaterThanOrEqual(metrics.octaveDot.radius * 2);
    expect(dotBottom).toBeLessThan(lyricTop - 2);
  });

  it('scales decorations with font size instead of keeping old pixel offsets', () => {
    const note: NoteElement = {
      type: 'note',
      pitch: 5,
      octave: -1,
      duration: { base: 16, dots: 0 },
      dot: true,
    };

    const bbox18 = calculateNoteBoundingBox(note, 18, 100, 100);
    const bbox36 = calculateNoteBoundingBox({ ...note }, 36, 100, 100);

    // 36px 下的纵向与横向边界都应比 18px 更宽，而不是继续使用固定像素。
    expect(bbox36.vertical.height).toBeGreaterThan(bbox18.vertical.height * 1.8);
    expect(bbox36.horizontal.width).toBeGreaterThan(bbox18.horizontal.width * 1.4);
  });
});
