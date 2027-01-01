import { folkLayout } from '../folk.js';
import { NoteElement, BoundingBox, NoteBoundingBox } from '../types/index.js';
import { calculateSymbolWidth } from './symbol-width.js';
import {
  createNoteMetrics,
  dotSpacing,
  lineCountForBase,
  lineOffset,
  lowOctaveOffset,
} from './note-metrics.js';

const boundingBoxCache = new Map<string, NoteBoundingBox>();

function getCacheKey(note: NoteElement, fontSize: number, x: number, y: number): string {
  return JSON.stringify({ note, fontSize, x, y });
}

export function clearBoundingBoxCache(): void {
  boundingBoxCache.clear();
}

export function calculateNoteBoundingBox(
  note: NoteElement,
  fontSize: number,
  x: number,
  y: number,
  compact = false
): NoteBoundingBox {
  const cacheKey = getCacheKey(note, fontSize, x, y) + (compact ? ':compact' : '');
  
  if (boundingBoxCache.has(cacheKey)) {
    return boundingBoxCache.get(cacheKey)!;
  }

  const metrics = createNoteMetrics(fontSize);
  
  // 数字以音符坐标居中，升降号另外占用左上方空间。
  const digitWidth = compact ? fontSize * 0.65 : Math.max(18, fontSize * 0.65);
  const noteWidth = compact && note.type === 'tie' ? fontSize : digitWidth;
  const noteHeight = fontSize;
  
  // 基础边界框（音符数字）
  let left = x - noteWidth / 2;
  let right = x + noteWidth / 2;
  let top = y - noteHeight / 2;
  let bottom = y + noteHeight / 2;
  
  // 处理倚音偏移（与 NoteView 共用同一套比例）
  if (note.type === 'note' && note.isGrace) {
    const graceWidth = compact ? Math.max(10, fontSize - 6) * 0.9
      : calculateSymbolWidth('graceNote', fontSize);
    left = x + metrics.grace.offsetX - graceWidth / 2;
    right = x + metrics.grace.offsetX + graceWidth / 2;
  }

  if (note.type === 'note' && (note.accidental === 'sharp' || note.accidental === 'flat')) {
    const accidental = note.isGrace ? createNoteMetrics(Math.max(10, fontSize - 6)).accidental : metrics.accidental;
    const noteX = x + (note.isGrace ? metrics.grace.offsetX : 0);
    const noteY = y + (note.isGrace ? metrics.grace.offsetY : 0);
    left = Math.min(left, noteX - accidental.leftExtent);
    top = Math.min(top, noteY - accidental.topExtent);
  }
  
  // 处理八度点
  if (note.type === 'note' && note.octave !== 0) {
    const dotCount = Math.abs(note.octave);
    if (note.octave > 0) {
      // 高八度点在上方
      const dotTop = y - metrics.octaveDot.upOffset
        - (dotCount - 1) * metrics.octaveDot.step
        - metrics.octaveDot.radius;
      top = Math.min(top, dotTop);
    } else {
      // 低八度点在最后一条减时线下方
      const lineCount = lineCountForBase(note.duration.base);
      const dotBottom = y + lowOctaveOffset(metrics, lineCount)
        + (dotCount - 1) * metrics.octaveDot.step
        + metrics.octaveDot.radius;
      bottom = Math.max(bottom, dotBottom);
    }
  }
  
  // 处理减时线（音符与休止都可能带减时线）
  if ((note.type === 'note' || note.type === 'rest') && note.duration.base >= 8) {
    const lineCount = lineCountForBase(note.duration.base);
    // 18px 下保持原有 21.6px 的保守宽度，大字号随线段实际长度扩展。
    if (!compact) {
      const beamWidth = Math.max(21.6, metrics.line.halfWidth * 2);
      right = Math.max(right, x + beamWidth / 2);
      left = Math.min(left, x - beamWidth / 2);
    }
    bottom = Math.max(bottom, y + lineOffset(metrics, lineCount) + metrics.line.strokeWidth / 2);
  }
  
  // 处理波音标记
  if (note.type === 'note' && note.trillType) {
    const trillExtent = metrics.trill.doubleHalfWidth + metrics.trill.strokeWidth / 2;
    right = Math.max(right, x + trillExtent);
    left = Math.min(left, x - trillExtent);
    const extra = note.trillType === 'sustained'
      ? (1 + Math.max(0, note.octave)) * metrics.octaveDot.step : 0;
    top = Math.min(top, y - extra - metrics.trill.topOffset - metrics.trill.strokeWidth / 2);
  }

  if (note.type === 'note' && note.articulation === 'staccatissimo') {
    top = Math.min(top, y - metrics.articulation.topOffset);
  }
  
  if (note.type === 'note') {
    for (const mark of folkLayout(note, fontSize)) {
      const radius = mark.size * Math.hypot(mark.name.length, 1) / 2;
      top = Math.min(top, y + mark.y - radius);
      bottom = Math.max(bottom, y + mark.y + radius);
      left = Math.min(left, x + mark.x - radius);
      right = Math.max(right, x + mark.x + radius);
    }
  }
  // 处理附点：第二个附点紧跟第一个，边界与绘制共用同一间距。
  if (note.type === 'note' || note.type === 'rest') {
    const dotCount = Math.min(2, note.duration.dots > 0 ? note.duration.dots : (note.type === 'note' && note.dot ? 1 : 0));
    if (dotCount > 0) {
      const lastDot = metrics.dot.offsetX + (dotCount - 1) * dotSpacing(metrics) + metrics.dot.radius;
      const dotExtent = compact ? lastDot : Math.max(noteWidth / 2 + calculateSymbolWidth('dot', fontSize), lastDot);
      right = Math.max(right, x + dotExtent);
    }
  }
  
  const result: NoteBoundingBox = {
    noteIndex: 0, // 将在调用时设置
    horizontal: {
      left,
      right,
      top: y - noteHeight / 2, // 横向边界框只关心水平方向
      bottom: y + noteHeight / 2,
      width: right - left,
      height: noteHeight,
    },
    vertical: {
      left: x - noteWidth / 2, // 纵向边界框只关心垂直方向
      right: x + noteWidth / 2,
      top,
      bottom,
      width: noteWidth,
      height: bottom - top,
    },
  };
  
  boundingBoxCache.set(cacheKey, result);
  return result;
}

export function checkBoundingBoxOverlap(box1: BoundingBox, box2: BoundingBox): boolean {
  return !(
    box1.right < box2.left ||
    box1.left > box2.right ||
    box1.bottom < box2.top ||
    box1.top > box2.bottom
  );
}
