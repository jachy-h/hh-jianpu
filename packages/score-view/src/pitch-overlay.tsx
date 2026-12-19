import React, { useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { KEY_SEMITONE_OFFSET, noteToAbsoluteMidi } from '@hh-jianpu/core';
import type { KeyName, LineLayout, MeasureLayout, Note, Score, ScoreLayout } from '@hh-jianpu/core';
import { describePitchDeviation } from './pitch-deviation.js';

/** 录音音高轨迹中的一个采样点。 */
export interface PitchSample {
  /** 录音时间（秒，不含暂停），用于试听时逐步显示。 */
  readonly t: number;
  /** 检测到的 MIDI 音高。 */
  readonly m: number;
  /** 对应播放时间轴上的拍点（保留给调试/后续分析）。 */
  readonly b: number;
  /** 采样时高亮的谱面元素索引，用于把轨迹映射到音符横向格。 */
  readonly n?: number;
}

export interface PitchOverlaySnapshot {
  /** 当前是否有可展示的录音/录制。 */
  readonly active: boolean;
  readonly samples: readonly PitchSample[];
  /** 试听进度（秒）；null 表示显示完整轨迹。 */
  readonly revealTime: number | null;
  /** 录音时实际使用的调号；缺省时使用当前曲谱调号。 */
  readonly key?: KeyName;
}

export interface PitchOverlaySource {
  subscribe(listener: () => void): () => void;
  getSnapshot(): PitchOverlaySnapshot;
}

export interface PitchOverlayProps {
  readonly layout: ScoreLayout;
  readonly score: Score;
  readonly noteFontSize: number;
  readonly source: PitchOverlaySource;
}

interface LineScale {
  readonly top: number;
  readonly bottom: number;
  readonly measures: readonly MeasureLayout[];
  readonly toY: (midi: number) => number;
}

interface NoteCell {
  readonly lineIndex: number;
  readonly x: number;
  readonly nextX: number;
}

interface PerformancePoint {
  readonly x: number;
  readonly y: number;
  readonly correctY: number;
  readonly diff: number;
  readonly accuracyTop: number;
  readonly accuracyBottom: number;
  readonly lineTop: number;
  readonly lineBottom: number;
  readonly cellLeft: number;
  readonly cellRight: number;
}

interface HitRect {
  readonly left: number;
  readonly right: number;
  readonly top: number;
  readonly bottom: number;
}

interface PerformanceRun {
  readonly path: string;
  readonly hitRect: HitRect | null;
  readonly points: readonly PerformancePoint[];
}

const GREEN = 'var(--hh-success-text)';
const BLUE = 'var(--hh-link)';
const DEVIATION = 'var(--hh-warning-text)';
/** 绿色准确区的半宽：±25 音分（四分之一半音）。 */
const ACCURATE_CENTS = 25;

function collectPitches(layout: ScoreLayout, keyOffset: number): number[] {
  const pitches: number[] = [];
  for (const position of layout.allNotes) {
    if (position.note.type === 'note') pitches.push(noteToAbsoluteMidi(position.note, keyOffset));
  }
  return pitches;
}

function firstLyricBottom(line: LineLayout, noteFontSize: number): number {
  let firstLyricY: number | null = null;
  for (const measure of line.measures) {
    for (const lyric of measure.lyrics ?? []) {
      if (lyric.isPlaceholder) continue;
      firstLyricY = firstLyricY === null ? lyric.y : Math.min(firstLyricY, lyric.y);
    }
  }
  if (firstLyricY === null) return line.y + line.height - 8;
  return firstLyricY + noteFontSize * 0.85 * 0.4;
}

function buildLineScales(
  layout: ScoreLayout,
  noteFontSize: number,
  minPitch: number,
  maxPitch: number,
): LineScale[] {
  const span = Math.max(1e-6, maxPitch - minPitch);
  return layout.lines.map(line => {
    const top = line.y + 6;
    const bottom = Math.max(top + 10, firstLyricBottom(line, noteFontSize));
    const range = bottom - top;
    return {
      top,
      bottom,
      measures: line.measures,
      toY: (midi: number) => bottom - ((midi - minPitch) / span) * range,
    };
  });
}

/** 每个谱面元素到下一个元素（或小节末）的横向格，自然排版里代表它的时值。 */
function buildNoteCells(layout: ScoreLayout): Map<number, NoteCell> {
  const cells = new Map<number, NoteCell>();
  layout.lines.forEach((line, lineIndex) => {
    for (const measure of line.measures) {
      const positions = measure.notes;
      positions.forEach((position, index) => {
        cells.set(position.index, {
          lineIndex,
          x: position.x,
          nextX: positions[index + 1]?.x ?? measure.x + measure.width,
        });
      });
    }
  });
  return cells;
}

function connectSegment(path: string, fromX: number, toX: number, y: number, previousEndX: number | null, previousY: number | null): string {
  if (previousEndX !== null && previousY !== null && Math.abs(previousEndX - fromX) < 0.75) {
    // 同一行相邻音符之间补一条竖线，形成阶梯线。
    return `${path} L ${fromX.toFixed(2)} ${y.toFixed(2)} L ${toX.toFixed(2)} ${y.toFixed(2)}`;
  }
  return `${path} M ${fromX.toFixed(2)} ${y.toFixed(2)} L ${toX.toFixed(2)} ${y.toFixed(2)}`;
}

/** 正确音高线：逐音符画在各自的横向格内，延音线沿用前一个音高。 */
function buildCorrectPaths(
  scales: readonly LineScale[],
  keyOffset: number,
): string[] {
  const paths: string[] = [];
  for (const scale of scales) {
    let path = '';
    let previousEndX: number | null = null;
    let previousY: number | null = null;
    let lastPitchY: number | null = null;

    for (const measure of scale.measures) {
      const positions = measure.notes;
      positions.forEach((position, index) => {
        const fromX = position.x;
        const toX = positions[index + 1]?.x ?? measure.x + measure.width;
        if (toX <= fromX) return;
        let y: number | null = null;
        if (position.note.type === 'note') {
          const note = position.note as Note;
          y = scale.toY(noteToAbsoluteMidi(note, keyOffset));
          lastPitchY = y;
        } else if (position.note.type === 'tie') {
          y = lastPitchY;
        } else {
          lastPitchY = null;
        }
        if (y === null) {
          if (path) paths.push(path);
          path = '';
          previousEndX = null;
          previousY = null;
          return;
        }
        path = connectSegment(path, fromX, toX, y, previousEndX, previousY);
        previousEndX = toX;
        previousY = y;
      });
      // 小节之间不补竖线，避免跨小节视觉误导。
      if (path) paths.push(path);
      path = '';
      previousEndX = null;
      previousY = null;
    }
  }
  return paths;
}

/** 每个谱面元素对应的正确 MIDI 音高，延音线沿用前一个音。 */
function buildCorrectPitches(scales: readonly LineScale[], keyOffset: number): Map<number, number> {
  const pitches = new Map<number, number>();
  for (const scale of scales) {
    let lastMidi: number | null = null;
    for (const measure of scale.measures) {
      for (const position of measure.notes) {
        if (position.note.type === 'note') {
          lastMidi = noteToAbsoluteMidi(position.note, keyOffset);
          pitches.set(position.index, lastMidi);
        } else if (position.note.type === 'tie' && lastMidi !== null) {
          pitches.set(position.index, lastMidi);
        } else {
          lastMidi = null;
        }
      }
    }
  }
  return pitches;
}

/** 音符所在横向格 × 整行高度，整块区域都可以触发偏差提示。 */
function buildHitRect(points: readonly PerformancePoint[]): HitRect | null {
  if (points.length === 0) return null;
  const padX = 6;
  return {
    left: Math.min(...points.map(point => point.cellLeft)) - padX,
    right: Math.max(...points.map(point => point.cellRight)) + padX,
    top: Math.min(...points.map(point => point.lineTop)),
    bottom: Math.max(...points.map(point => point.lineBottom)),
  };
}

/**
 * 用户演奏音高线：按采样时高亮的元素索引分组，
 * 把同一音符内的采样从左到右铺满该音符的横向格。
 * 同时保留采样点与正确音高的纵向位置，供 hover 偏差提示使用。
 */
function buildPerformanceRuns(
  scales: readonly LineScale[],
  cells: ReadonlyMap<number, NoteCell>,
  correctPitches: ReadonlyMap<number, number>,
  samples: readonly PitchSample[],
  revealTime: number | null,
): PerformanceRun[] {
  const noteRuns: { cell: NoteCell; samples: PitchSample[] }[] = [];
  for (const sample of samples) {
    if (revealTime !== null && sample.t > revealTime + 0.05) break;
    if (sample.n === undefined) continue;
    if (!Number.isFinite(sample.m) || sample.m < 0 || sample.m > 127) continue;
    const cell = cells.get(sample.n);
    if (!cell) continue;
    const last = noteRuns[noteRuns.length - 1];
    if (last && last.cell === cell) last.samples.push(sample);
    else noteRuns.push({ cell, samples: [sample] });
  }

  const runs: PerformanceRun[] = [];
  let path = '';
  let points: PerformancePoint[] = [];
  let previousLine = -1;
  let previousTime = Number.NEGATIVE_INFINITY;
  let previousX = Number.NaN;
  let hasPoint = false;

  const flush = () => {
    if (hasPoint) runs.push({ path, hitRect: buildHitRect(points), points });
    path = '';
    points = [];
    hasPoint = false;
  };

  for (const run of noteRuns) {
    const scale = scales[run.cell.lineIndex];
    if (!scale) continue;
    const width = Math.max(1e-6, run.cell.nextX - run.cell.x);
    const accuracyOffset = Math.abs(scale.toY(0) - scale.toY(1)) * (ACCURATE_CENTS / 100);
    const count = run.samples.length;
    for (let index = 0; index < count; index += 1) {
      const sample = run.samples[index];
      const progress = count === 1 ? 0.5 : index / (count - 1);
      const x = run.cell.x + progress * width;
      // 超出谱行音高范围的演唱也留在本行内，避免压到相邻谱行。
      const y = Math.min(scale.bottom, Math.max(scale.top, scale.toY(sample.m)));
      const breakPath = !hasPoint
        || run.cell.lineIndex !== previousLine
        || x < previousX - 0.75
        || sample.t - previousTime > 0.35;
      if (breakPath) {
        flush();
        path = `M ${x.toFixed(2)} ${y.toFixed(2)}`;
      } else {
        path += ` L ${x.toFixed(2)} ${y.toFixed(2)}`;
      }
      const correctMidi = sample.n === undefined ? undefined : correctPitches.get(sample.n);
      if (correctMidi !== undefined) {
        const correctY = Math.min(scale.bottom, Math.max(scale.top, scale.toY(correctMidi)));
        points.push({
          x, y, correctY, diff: sample.m - correctMidi,
          accuracyTop: correctY - accuracyOffset,
          accuracyBottom: correctY + accuracyOffset,
          lineTop: scale.top,
          lineBottom: scale.bottom,
          cellLeft: run.cell.x,
          cellRight: run.cell.nextX,
        });
      }
      hasPoint = true;
      previousLine = run.cell.lineIndex;
      previousTime = sample.t;
      previousX = x;
    }
  }
  flush();
  return runs;
}

/** 谱面上的音高叠加层：绿色为正确音高，蓝色为用户演奏音高。 */
export const PitchOverlay: React.FC<PitchOverlayProps> = ({ layout, score, noteFontSize, source }) => {
  const snapshot = useSyncExternalStore(source.subscribe, source.getSnapshot, source.getSnapshot);

  const geometry = useMemo(() => {
    if (score.secondaryVoice) return null;
    const keyOffset = KEY_SEMITONE_OFFSET[snapshot.key ?? score.metadata.key] ?? 0;
    const pitches = collectPitches(layout, keyOffset);
    if (pitches.length === 0) return null;
    let minPitch = Math.min(...pitches);
    let maxPitch = Math.max(...pitches);
    if (maxPitch - minPitch < 1) {
      minPitch -= 1;
      maxPitch += 1;
    }
    const scales = buildLineScales(layout, noteFontSize, minPitch, maxPitch);
    return {
      scales,
      cells: buildNoteCells(layout),
      correctPaths: buildCorrectPaths(scales, keyOffset),
      correctPitches: buildCorrectPitches(scales, keyOffset),
    };
  }, [layout, score, noteFontSize, snapshot.key]);

  const performanceRuns = useMemo(() => {
    if (!geometry || !snapshot.active || snapshot.samples.length === 0) return [];
    return buildPerformanceRuns(geometry.scales, geometry.cells, geometry.correctPitches, snapshot.samples, snapshot.revealTime);
  }, [geometry, snapshot]);

  const [hover, setHover] = useState<PerformancePoint | null>(null);
  const overlayRef = useRef<SVGGElement>(null);

  useEffect(() => {
    setHover(null);
    const group = overlayRef.current;
    const svg = group?.ownerSVGElement;
    if (!group || !svg || performanceRuns.length === 0) return;
    // 监听整张谱面但不拦截点击：指针进入某个音符所在的整行区域时显示偏差。
    const handleMove = (event: PointerEvent) => {
      const matrix = group.getScreenCTM();
      if (!matrix) return;
      const cursor = svg.createSVGPoint();
      cursor.x = event.clientX;
      cursor.y = event.clientY;
      const local = cursor.matrixTransform(matrix.inverse());
      let nearest: PerformancePoint | null = null;
      let best = Number.POSITIVE_INFINITY;
      for (const run of performanceRuns) {
        const rect = run.hitRect;
        if (!rect || local.x < rect.left || local.x > rect.right || local.y < rect.top || local.y > rect.bottom) continue;
        for (const point of run.points) {
          const distance = (point.x - local.x) ** 2 + (point.y - local.y) ** 2;
          if (distance < best) {
            best = distance;
            nearest = point;
          }
        }
      }
      setHover(current => current === nearest ? current : nearest);
    };
    const handleLeave = () => setHover(null);
    svg.addEventListener('pointermove', handleMove);
    svg.addEventListener('pointerleave', handleLeave);
    return () => {
      svg.removeEventListener('pointermove', handleMove);
      svg.removeEventListener('pointerleave', handleLeave);
    };
  }, [performanceRuns]);

  if (!geometry || !snapshot.active) return null;

  const deviation = hover ? describePitchDeviation(hover.diff) : null;
  const top = hover ? Math.min(hover.y, hover.correctY) : 0;
  const bandHeight = hover ? Math.max(1.5, Math.abs(hover.y - hover.correctY)) : 0;
  const accuracyHeight = hover ? Math.max(4, hover.accuracyBottom - hover.accuracyTop) : 0;
  const accuracyY = hover ? (hover.accuracyTop + hover.accuracyBottom) / 2 - accuracyHeight / 2 : 0;
  const tooltipWidth = 190;
  const tooltipHeight = 44;
  const tooltipX = hover ? Math.min(Math.max(4, hover.x + 12), Math.max(4, layout.width - tooltipWidth - 4)) : 0;
  const tooltipY = hover ? Math.max(4, Math.min(top - tooltipHeight - 8, layout.height - tooltipHeight - 4)) : 0;

  return (
    <g ref={overlayRef} className="pitch-overlay" aria-hidden="true" pointerEvents="none">
      {geometry.correctPaths.map((d, index) => (
        <path key={`correct-${index}`} d={d} fill="none" stroke={GREEN} strokeWidth={1.8} strokeDasharray="5 3" strokeLinecap="round" strokeLinejoin="round" pointerEvents="none" />
      ))}
      {performanceRuns.map((run, index) => (
        <path key={`performance-${index}`} d={run.path} fill="none" stroke={BLUE} strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round" pointerEvents="none" />
      ))}
      {hover && deviation && (
        <g pointerEvents="none">
          {/* 绿色准确区：±25 音分，用图形代替文字说明。 */}
          <rect x={hover.x - 9} y={accuracyY} width={18} height={accuracyHeight} rx={accuracyHeight / 2} fill={GREEN} opacity={0.18} />
          <line x1={hover.x - 9} x2={hover.x + 9} y1={hover.correctY} y2={hover.correctY} stroke={GREEN} strokeWidth={1.5} />
          <rect x={hover.x - 4} y={top} width={8} height={bandHeight} rx={4} fill={DEVIATION} opacity={0.22} />
          <line x1={hover.x} x2={hover.x} y1={hover.correctY} y2={hover.y} stroke={DEVIATION} strokeWidth={1.5} strokeLinecap="round" />
          <circle cx={hover.x} cy={hover.correctY} r={2.5} fill={GREEN} />
          <circle cx={hover.x} cy={hover.y} r={2.5} fill={BLUE} />
          <g transform={`translate(${tooltipX}, ${tooltipY})`}>
            <rect width={tooltipWidth} height={tooltipHeight} rx={6} fill="var(--hh-tooltip-background)" opacity={0.92} />
            <text x={9} y={17} fill="var(--hh-warning-soft)" fontSize={11} fontWeight={600}>{deviation.value}</text>
            <text x={9} y={32} fill="var(--hh-tooltip-foreground)" fontSize={10}>{deviation.hint}</text>
          </g>
        </g>
      )}
    </g>
  );
};
