import React, { useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { KEY_SEMITONE_OFFSET, noteToAbsoluteMidi, timeXAt } from '@hh-jianpu/core';
import type { KeyName, LineLayout, MeasureLayout, Note, NotePosition, Score, ScoreLayout } from '@hh-jianpu/core';
import { describePitchDeviation } from './pitch-deviation.js';
import { ACCURATE_CENTS, pitchDeviationTier, pitchTierColor, type PitchTier } from './pitch-tier.js';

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
  readonly xAt?: (progress: number) => number;
}

interface PerformancePoint {
  readonly x: number;
  readonly y: number;
  readonly correctY: number;
  readonly diff: number;
  readonly tier: PitchTier;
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
  readonly hitRect: HitRect | null;
  readonly points: readonly PerformancePoint[];
}

interface PitchCluster {
  sumX: number;
  sumY: number;
  sumCorrectY: number;
  sumDiff: number;
  count: number;
  firstX: number;
  lastTime: number;
  readonly accuracyOffset: number;
  readonly lineTop: number;
  readonly lineBottom: number;
  readonly cellLeft: number;
  readonly cellRight: number;
}

const TIER_ORDER: readonly PitchTier[] = ['slight', 'off', 'accurate'];
const GREEN = pitchTierColor('accurate');
/** 同一音符内横向间距小于该宽度的相邻采样合并为一个偏差点。 */
const MERGE_PIXELS = 2;
/** 相邻采样间隔超过该秒数时视为断开，不合并。 */
const SAMPLE_GAP_SEC = 0.35;
/** 半透明音高区域的填充透明度；红色偏差区域再淡一些，避免压过谱面。 */
const AREA_FILL_OPACITY: Record<PitchTier, number> = { accurate: 0.24, slight: 0.24, off: 0.16 };
/** 实测音高轮廓的透明度；红色轮廓同步减淡。 */
const CONTOUR_OPACITY: Record<PitchTier, number> = { accurate: 0.9, slight: 0.9, off: 0.55 };
/** 分段判断偏差分级与正负号的半音边界。 */
const DEVIATION_BOUNDARIES = [-0.5, -0.25, 0, 0.25, 0.5] as const;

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

function elasticCellMapping(measure: MeasureLayout, position: NotePosition): NoteCell['xAt'] {
  const time = measure.timeGeometry;
  const { startBeat, durationBeats } = position;
  if (!time?.anchors || startBeat === undefined || durationBeats === undefined) return undefined;
  if (durationBeats === 0) return () => position.x;
  return progress => timeXAt(time, startBeat + progress * durationBeats);
}

/** 每个谱面元素到下一个元素（或小节末）的横向格，自然排版里代表它的时值。 */
function buildNoteCells(layout: ScoreLayout): Map<number, NoteCell> {
  const cells = new Map<number, NoteCell>();
  layout.lines.forEach((line, lineIndex) => {
    for (const measure of line.measures) {
      const positions = measure.notes;
      positions.forEach((position, index) => {
        const xAt = elasticCellMapping(measure, position);
        cells.set(position.index, {
          lineIndex,
          x: position.x,
          nextX: xAt ? xAt(1) : positions[index + 1]?.x ?? measure.x + measure.width,
          xAt,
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
  cells: ReadonlyMap<number, NoteCell>,
): string[] {
  const paths: string[] = [];
  for (const scale of scales) {
    let path = '';
    let previousEndX: number | null = null;
    let previousY: number | null = null;
    let lastPitchY: number | null = null;

    for (const measure of scale.measures) {
      measure.notes.forEach(position => {
        const cell = cells.get(position.index);
        if (!cell) return;
        const fromX = position.x;
        const toX = cell.nextX;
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
 * 用户演奏音高偏差：按采样时高亮的元素索引分组，
 * 把同一音符内的采样从左到右铺满该音符的横向格，再用竖线表示与正确音高的差值。
 * 同一列内间距很小的相邻采样合并为一个平均偏差点，同时保留纵向位置供 hover 偏差提示使用。
 */
function buildPerformanceRuns(
  scales: readonly LineScale[],
  cells: ReadonlyMap<number, NoteCell>,
  correctPitches: ReadonlyMap<number, number>,
  samples: readonly PitchSample[],
  revealTime: number | null,
): PerformanceRun[] {
  const noteRuns: { cell: NoteCell; noteIndex: number; samples: PitchSample[] }[] = [];
  for (const sample of samples) {
    if (revealTime !== null && sample.t > revealTime + 0.05) break;
    if (sample.n === undefined) continue;
    if (!Number.isFinite(sample.m) || sample.m < 0 || sample.m > 127) continue;
    const cell = cells.get(sample.n);
    if (!cell) continue;
    const last = noteRuns[noteRuns.length - 1];
    if (last && last.cell === cell && last.noteIndex === sample.n) last.samples.push(sample);
    else noteRuns.push({ cell, noteIndex: sample.n, samples: [sample] });
  }

  const runs: PerformanceRun[] = [];
  for (const run of noteRuns) {
    const scale = scales[run.cell.lineIndex];
    const correctMidi = correctPitches.get(run.noteIndex);
    if (!scale || correctMidi === undefined) continue;
    const width = Math.max(1e-6, run.cell.nextX - run.cell.x);
    const accuracyOffset = Math.abs(scale.toY(0) - scale.toY(1)) * (ACCURATE_CENTS / 100);
    const correctY = Math.min(scale.bottom, Math.max(scale.top, scale.toY(correctMidi)));
    const count = run.samples.length;
    const points: PerformancePoint[] = [];
    let cluster: PitchCluster | null = null;

    const flush = () => {
      if (!cluster) return;
      const x = cluster.sumX / cluster.count;
      const y = cluster.sumY / cluster.count;
      const pointCorrectY = cluster.sumCorrectY / cluster.count;
      const diff = cluster.sumDiff / cluster.count;
      points.push({
        x,
        y,
        correctY: pointCorrectY,
        diff,
        tier: pitchDeviationTier(diff),
        accuracyTop: pointCorrectY - cluster.accuracyOffset,
        accuracyBottom: pointCorrectY + cluster.accuracyOffset,
        lineTop: cluster.lineTop,
        lineBottom: cluster.lineBottom,
        cellLeft: cluster.cellLeft,
        cellRight: cluster.cellRight,
      });
      cluster = null;
    };

    for (let index = 0; index < count; index += 1) {
      const sample = run.samples[index];
      const progress = count === 1 ? 0.5 : index / (count - 1);
      const x = run.cell.xAt?.(progress) ?? run.cell.x + progress * width;
      // 超出谱行音高范围的演唱也留在本行内，避免压到相邻谱行。
      const y = Math.min(scale.bottom, Math.max(scale.top, scale.toY(sample.m)));
      const canMerge = cluster !== null
        && x - cluster.firstX <= MERGE_PIXELS
        && sample.t - cluster.lastTime <= SAMPLE_GAP_SEC;
      if (canMerge && cluster) {
        cluster.sumX += x;
        cluster.sumY += y;
        cluster.sumCorrectY += correctY;
        cluster.sumDiff += sample.m - correctMidi;
        cluster.count += 1;
        cluster.lastTime = sample.t;
        continue;
      }
      flush();
      cluster = {
        sumX: x,
        sumY: y,
        sumCorrectY: correctY,
        sumDiff: sample.m - correctMidi,
        count: 1,
        firstX: x,
        lastTime: sample.t,
        accuracyOffset,
        lineTop: scale.top,
        lineBottom: scale.bottom,
        cellLeft: run.cell.x,
        cellRight: run.cell.nextX,
      };
    }
    flush();
    if (points.length > 0) runs.push({ hitRect: buildHitRect(points), points });
  }
  return runs;
}

interface PitchShapes {
  readonly area: Record<PitchTier, string>;
  readonly contour: Record<PitchTier, string>;
}

function toFixed(value: number): string {
  return value.toFixed(2);
}

/** 把一条从目标基线到实测曲线的横向连续区间闭合成填充多边形。 */
function areaPolygonPath(baseY: number, points: ReadonlyArray<readonly [number, number]>): string {
  if (points.length === 0) return '';
  const first = points[0];
  const last = points[points.length - 1];
  let d = ` M ${toFixed(first[0])} ${toFixed(baseY)} L ${toFixed(first[0])} ${toFixed(first[1])}`;
  for (let index = 1; index < points.length; index += 1) {
    d += ` L ${toFixed(points[index][0])} ${toFixed(points[index][1])}`;
  }
  return `${d} L ${toFixed(last[0])} ${toFixed(baseY)} Z`;
}

/**
 * 生成目标音高基线与实测曲线之间的半透明填充区域，以及同色实测轮廓。
 * 曲线在分级阈值或正负号处切分，确保每个填充多边形不跨过基线、颜色与当前偏差一致。
 */
function buildPitchShapes(runs: readonly PerformanceRun[]): PitchShapes {
  const area: Record<PitchTier, string> = { accurate: '', slight: '', off: '' };
  const contour: Record<PitchTier, string> = { accurate: '', slight: '', off: '' };

  for (const run of runs) {
    const points = run.points;
    if (points.length === 0) continue;
    const baseY = points[0].correctY;

    if (points.length === 1) {
      const point = points[0];
      const halfWidth = Math.min(2, Math.max(0.5, (point.cellRight - point.cellLeft) / 4));
      const startX = Math.max(point.cellLeft, point.x - halfWidth);
      const endX = Math.min(point.cellRight, point.x + halfWidth);
      area[point.tier] += areaPolygonPath(baseY, [[startX, point.y], [endX, point.y]]);
      if (Math.abs(point.y - baseY) < 0.5) {
        contour[point.tier] += ` M ${toFixed(point.x)} ${toFixed(baseY - 1)} L ${toFixed(point.x)} ${toFixed(baseY + 1)}`;
      } else {
        contour[point.tier] += ` M ${toFixed(point.x)} ${toFixed(baseY)} L ${toFixed(point.x)} ${toFixed(point.y)}`;
      }
      continue;
    }

    let activeTier: PitchTier | null = null;
    let activeKey = '';
    let activePoints: Array<[number, number]> = [];
    let activeEndX = Number.NaN;
    let activeEndY = Number.NaN;

    const flushActive = () => {
      if (activeTier === null || activePoints.length === 0) return;
      area[activeTier] += areaPolygonPath(baseY, activePoints);
      activeTier = null;
      activeKey = '';
      activePoints = [];
      activeEndX = Number.NaN;
      activeEndY = Number.NaN;
    };

    let previousContourTier: PitchTier | null = null;
    let previousContourEndX = Number.NaN;
    let previousContourEndY = Number.NaN;

    for (let index = 0; index < points.length - 1; index += 1) {
      const from = points[index];
      const to = points[index + 1];
      if (to.x <= from.x) continue;
      const cuts: number[] = [];
      const delta = to.diff - from.diff;
      if (Math.abs(delta) > 1e-9) {
        for (const boundary of DEVIATION_BOUNDARIES) {
          const t = (boundary - from.diff) / delta;
          if (t > 1e-6 && t < 1 - 1e-6) cuts.push(t);
        }
      }
      cuts.sort((a, b) => a - b);
      const stops: number[] = [0];
      for (const t of cuts) {
        if (t - stops[stops.length - 1] > 1e-4) stops.push(t);
      }
      stops.push(1);

      const xAt = (t: number) => from.x + (to.x - from.x) * t;
      const yAt = (t: number) => {
        const diff = from.diff + delta * t;
        return Math.abs(diff) < 1e-6 ? baseY : from.y + (to.y - from.y) * t;
      };

      for (let stopIndex = 0; stopIndex < stops.length - 1; stopIndex += 1) {
        const startT = stops[stopIndex];
        const endT = stops[stopIndex + 1];
        if (endT - startT <= 1e-6) continue;
        const startX = xAt(startT);
        const startY = yAt(startT);
        const endX = xAt(endT);
        const endY = yAt(endT);
        const midDiff = from.diff + delta * ((startT + endT) / 2);
        const tier = pitchDeviationTier(midDiff);
        const key = `${tier}:${midDiff >= 0 ? 'high' : 'low'}`;

        if (
          activeTier === tier
          && activeKey === key
          && Math.abs(activeEndX - startX) < 0.01
          && Math.abs(activeEndY - startY) < 0.01
        ) {
          activePoints.push([endX, endY]);
        } else {
          flushActive();
          activeTier = tier;
          activeKey = key;
          activePoints = [[startX, startY], [endX, endY]];
        }
        activeEndX = endX;
        activeEndY = endY;

        if (
          previousContourTier === tier
          && Math.abs(previousContourEndX - startX) < 0.01
          && Math.abs(previousContourEndY - startY) < 0.01
        ) {
          contour[tier] += ` L ${toFixed(endX)} ${toFixed(endY)}`;
        } else {
          contour[tier] += ` M ${toFixed(startX)} ${toFixed(startY)} L ${toFixed(endX)} ${toFixed(endY)}`;
        }
        previousContourTier = tier;
        previousContourEndX = endX;
        previousContourEndY = endY;
      }
    }
    flushActive();
  }

  return { area, contour };
}

/** 谱面上的音高叠加层：绿色虚线为目标音高基线，半透明色带表示实测音高偏差。 */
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
    const cells = buildNoteCells(layout);
    return {
      scales,
      cells,
      correctPaths: buildCorrectPaths(scales, keyOffset, cells),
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

  const pitchShapes = useMemo(() => buildPitchShapes(performanceRuns), [performanceRuns]);

  if (!geometry || !snapshot.active) return null;

  const deviation = hover ? describePitchDeviation(hover.diff) : null;
  const hoverColor = hover ? pitchTierColor(hover.tier) : GREEN;
  const top = hover ? Math.min(hover.y, hover.correctY) : 0;
  const bandHeight = hover ? Math.max(1.5, Math.abs(hover.y - hover.correctY)) : 0;
  const accuracyHeight = hover ? Math.max(4, hover.accuracyBottom - hover.accuracyTop) : 0;
  const accuracyY = hover ? (hover.accuracyTop + hover.accuracyBottom) / 2 - accuracyHeight / 2 : 0;
  const hoverBarTop = hover?.tier === 'accurate' ? hover.correctY - 1 : hover ? hover.correctY : 0;
  const hoverBarBottom = hover?.tier === 'accurate' ? hover.correctY + 1 : hover ? hover.y : 0;
  const tooltipWidth = 190;
  const tooltipHeight = 44;
  const tooltipX = hover ? Math.min(Math.max(4, hover.x + 12), Math.max(4, layout.width - tooltipWidth - 4)) : 0;
  const tooltipY = hover ? Math.max(4, Math.min(top - tooltipHeight - 8, layout.height - tooltipHeight - 4)) : 0;

  return (
    <g ref={overlayRef} className="pitch-overlay" aria-hidden="true" pointerEvents="none">
      {TIER_ORDER.map(tier => {
        const d = pitchShapes.area[tier];
        if (!d) return null;
        return (
          <path
            key={`area-${tier}`}
            data-pitch-role="area"
            data-pitch-tier={tier}
            d={d}
            fill={pitchTierColor(tier)}
            fillOpacity={AREA_FILL_OPACITY[tier]}
            stroke="none"
            pointerEvents="none"
          />
        );
      })}
      {TIER_ORDER.map(tier => {
        const d = pitchShapes.contour[tier];
        if (!d) return null;
        return (
          <path
            key={`contour-${tier}`}
            data-pitch-role="contour"
            data-pitch-tier={tier}
            d={d}
            fill="none"
            stroke={pitchTierColor(tier)}
            strokeWidth={1.5}
            strokeLinecap="round"
            strokeLinejoin="round"
            opacity={CONTOUR_OPACITY[tier]}
            pointerEvents="none"
          />
        );
      })}
      {geometry.correctPaths.map((d, index) => (
        <path key={`correct-${index}`} d={d} fill="none" stroke={GREEN} strokeWidth={3} strokeDasharray="7 6" strokeLinecap="round" strokeLinejoin="round" pointerEvents="none" />
      ))}
      {hover && deviation && (
        <g pointerEvents="none">
          {/* 绿色准确区：±25 音分，用图形代替文字说明。 */}
          <rect x={hover.x - 9} y={accuracyY} width={18} height={accuracyHeight} rx={accuracyHeight / 2} fill={GREEN} opacity={0.18} />
          <line x1={hover.x - 9} x2={hover.x + 9} y1={hover.correctY} y2={hover.correctY} stroke={GREEN} strokeWidth={1.5} />
          <rect x={hover.x - 4} y={top} width={8} height={bandHeight} rx={4} fill={hoverColor} opacity={0.22} />
          <line x1={hover.x} x2={hover.x} y1={hoverBarTop} y2={hoverBarBottom} stroke={hoverColor} strokeWidth={3.4} strokeLinecap="round" />
          <circle cx={hover.x} cy={hover.correctY} r={2.5} fill={GREEN} />
          <circle cx={hover.x} cy={hover.y} r={2.5} fill={hoverColor} />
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
