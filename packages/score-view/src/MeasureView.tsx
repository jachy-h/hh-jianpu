import React, { useEffect, useRef } from 'react';
import { compactBeamOverhang, createNoteMetrics } from '@hh-jianpu/core';
import type { MeasureLayout, TimeSignature } from '@hh-jianpu/core';
import NoteView from './NoteView.js';
import { currentMeasureHighlightHeight } from './measure-highlight.js';
import { SCORE_COLORS } from './score-colors.js';

const LONG_PRESS_MS = 480;
const LONG_PRESS_MOVE_PX = 8;

interface MeasureViewProps {
  selectedSourceRange?: { from: number; to: number } | null;
  layout: MeasureLayout;
  currentNoteIndex: number;
  noteFontSize?: number;
  /** 本小节实际生效的拍号；只在变拍处或换行后的行首显示。 */
  timeSignature?: TimeSignature;
  showTimeSignature?: boolean;
  timeSignatureYOffset?: number;
  onNoteClick?: (index: number) => void;
  onMeasureClick?: (measureNumber: number, voiceId?: 'upper' | 'lower') => void;
  onMeasureLongPress?: (measureNumber: number, voiceId?: 'upper' | 'lower') => void;
  isLoopSelected?: boolean;
  isCurrentMeasure?: boolean;
  joinedRepeatStart?: boolean;
  joinedRepeatEnd?: boolean;
  /** 自然排版合并进度框开启时，原蓝色高亮框由进度框替代。 */
  suppressActiveHighlight?: boolean;
  /** 当前小节背景已由外层画在进度框下方时，跳过此处重复绘制。 */
  hideCurrentMeasureBackground?: boolean;
}

const MeasureView: React.FC<MeasureViewProps> = ({ layout, selectedSourceRange, currentNoteIndex, noteFontSize = 18, timeSignature, showTimeSignature = false, timeSignatureYOffset, onNoteClick, onMeasureClick, onMeasureLongPress, isLoopSelected = false, isCurrentMeasure = false, joinedRepeatStart = false, joinedRepeatEnd = false, suppressActiveHighlight = false, hideCurrentMeasureBackground = false }) => {
  const { measure, x, y, width, notes } = layout;
  const metrics = createNoteMetrics(noteFontSize);
  const beamOverhang = (position: MeasureLayout['notes'][number]) => position.compact
    ? compactBeamOverhang(position.compact.fontSize) : metrics.line.halfWidth;
  const longPressRef = useRef<{ timer: number; startX: number; startY: number; fired: boolean } | null>(null);

  const clearLongPress = () => {
    const state = longPressRef.current;
    if (!state) return;
    window.clearTimeout(state.timer);
    // 已触发的长按要保留到 click 阶段，避免抬手后又补一次普通点击。
    if (!state.fired) longPressRef.current = null;
  };

  useEffect(() => () => clearLongPress(), []);

  const handlePointerDown = (event: React.PointerEvent) => {
    if (!onMeasureLongPress || event.button !== 0) return;
    clearLongPress();
    const timer = window.setTimeout(() => {
      const state = longPressRef.current;
      if (!state) return;
      state.fired = true;
      onMeasureLongPress(measure.number, layout.voiceId);
    }, LONG_PRESS_MS);
    longPressRef.current = { timer, startX: event.clientX, startY: event.clientY, fired: false };
  };

  const handlePointerMove = (event: React.PointerEvent) => {
    const state = longPressRef.current;
    if (!state) return;
    if (Math.hypot(event.clientX - state.startX, event.clientY - state.startY) > LONG_PRESS_MOVE_PX) clearLongPress();
  };

  const handlePointerUp = () => {
    const state = longPressRef.current;
    if (!state) return;
    window.clearTimeout(state.timer);
    if (!state.fired) longPressRef.current = null;
  };

  const handleClick = (event: React.MouseEvent) => {
    const state = longPressRef.current;
    if (state?.fired) {
      longPressRef.current = null;
      event.stopPropagation();
      return;
    }
    longPressRef.current = null;
    onMeasureClick?.(measure.number, layout.voiceId);
  };
  const measureHeight = layout.height ?? Math.max(60, noteFontSize * 3.3);
  const highlightHeight = isCurrentMeasure
    ? currentMeasureHighlightHeight(layout, noteFontSize)
    : measureHeight;
  // 每个连续选区只绘制一次。相邻未选音符的中点限制局部选区。
  const selections: { left: number; right: number; count: number }[] = [];
  if (selectedSourceRange) {
    const { from, to } = selectedSourceRange;
    let run: typeof selections[number] | undefined;
    const radius = noteFontSize * 0.65;
    notes.forEach(({ note, x: center }, i) => {
      const range = note.sourceRange;
      const selected = range && (from === to
        ? from >= range.from && from < range.to
        : from < range.to && to > range.from);
      if (!selected) {
        run = undefined;
        return;
      }
      if (!run) {
        const left = Math.max(center - radius, i ? (notes[i - 1].x + center) / 2 : x);
        run = { left, right: left, count: 0 };
        selections.push(run);
      }
      run.count++;
      run.right = Math.min(center + radius, i + 1 < notes.length ? (center + notes[i + 1].x) / 2 : x + width);
      if (run.count === notes.length && run.count > 1) {
        run.left = x;
        run.right = x + width;
      }
    });
  }
  const barTop = y + 8;
  const barBottom = y + measureHeight - 8;
  const repeatCenter = notes.find(position => position.note.type === 'note')?.y ?? (barTop + barBottom) / 2;

  // 收集连音组（beamGroup）并渲染连音线
  const beamGroups = new Map<number, typeof notes>();
  notes.forEach((note) => {
    if (note.beamGroup !== undefined) {
      if (!beamGroups.has(note.beamGroup)) {
        beamGroups.set(note.beamGroup, []);
      }
      beamGroups.get(note.beamGroup)!.push(note);
    }
  });

  return (
    <g
      onClick={handleClick}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      onPointerCancel={clearLongPress}
      onPointerLeave={clearLongPress}
      onContextMenu={(event) => { if (onMeasureLongPress) event.preventDefault(); }}
      onKeyDown={(event) => {
        if (event.target !== event.currentTarget) return;
        if (event.key === 'Enter' || event.key === ' ') {
          event.preventDefault();
          if (onMeasureClick) onMeasureClick(measure.number, layout.voiceId);
          else onMeasureLongPress?.(measure.number, layout.voiceId);
        }
      }}
      role={onMeasureClick || onMeasureLongPress ? 'button' : undefined}
      tabIndex={onMeasureClick || onMeasureLongPress ? 0 : undefined}
      aria-label={onMeasureLongPress
        ? onMeasureClick
          ? `第 ${measure.number} 小节：点击设置循环终点，长按重新设起点`
          : `长按第 ${measure.number} 小节设置循环起点`
        : onMeasureClick ? `选择第 ${measure.number} 小节` : undefined}
      className={onMeasureClick || onMeasureLongPress ? 'score-measure cursor-pointer' : undefined}
    >
      {isLoopSelected && (
        <g pointerEvents="none">
          <rect x={x} y={y} width={width} height={measureHeight} fill={SCORE_COLORS.outline} opacity={0.12} />
          <line x1={x} x2={x + width} y1={y + measureHeight} y2={y + measureHeight} stroke={SCORE_COLORS.outline} strokeWidth={2} />
        </g>
      )}
      {isCurrentMeasure && !hideCurrentMeasureBackground && (
        <rect data-current-measure={measure.number} x={x + 1} y={y} width={Math.max(0, width - 2)} height={highlightHeight}
          rx={4} fill={SCORE_COLORS.currentMeasure} pointerEvents="none" />
      )}
      {(onMeasureClick || isLoopSelected) && (
        <rect x={x} y={y} width={width} height={measureHeight} rx={4} fill="transparent" pointerEvents={onMeasureClick ? undefined : "none"}
        />
      )}
      {/* 小节线（右侧） */}
      <line
        x1={x + width}
        y1={y + 8}
        x2={x + width}
        y2={barBottom}
        stroke={measure.finalBarline ? SCORE_COLORS.ink : SCORE_COLORS.barline}
        strokeWidth={measure.finalBarline ? 3 : 1}
      />

      {/* 反复点与双线位于布局专门保留的左右边距内。 */}
      {([
        { visible: measure.repeatStart && !joinedRepeatStart, edge: x, direction: 1, label: '前反复记号' },
        { visible: measure.repeatEnd && !joinedRepeatEnd, edge: x + width, direction: -1, label: '后反复记号' },
      ]).map(({ visible, edge, direction, label }) => visible && (
        <g key={label} aria-label={label} fill={SCORE_COLORS.ink} stroke={SCORE_COLORS.ink}>
          <line x1={edge} x2={edge} y1={barTop} y2={barBottom} strokeWidth={3} />
          <line x1={edge + direction * noteFontSize * 0.3} x2={edge + direction * noteFontSize * 0.3} y1={barTop} y2={barBottom} strokeWidth={1.2} />
          {[-1, 1].map(offset => <circle key={offset} cx={edge + direction * noteFontSize * 0.65} cy={repeatCenter + offset * noteFontSize * 0.22} r={noteFontSize * 0.09} stroke="none" />)}
        </g>
      ))}

      {joinedRepeatEnd && (
        <g aria-label="前后反复记号" fill={SCORE_COLORS.ink} stroke={SCORE_COLORS.ink}>
          <line x1={x + width} x2={x + width} y1={barTop} y2={barBottom} strokeWidth={3} />
          {[-1, 1].flatMap(side => [-1, 1].map(offset => (
            <circle key={`${side}-${offset}`} cx={x + width + side * noteFontSize * 0.65}
              cy={repeatCenter + offset * noteFontSize * 0.22} r={noteFontSize * 0.09} stroke="none" />
          )))}
        </g>
      )}

      {showTimeSignature && timeSignature && (
        <text
          data-time-signature="true"
          x={x + (measure.repeatStart && !joinedRepeatStart ? noteFontSize * 1.1 : noteFontSize * 0.2)}
          y={y + (timeSignatureYOffset ?? noteFontSize * 0.24)}
          fontSize={noteFontSize * 0.5}
          fill={SCORE_COLORS.muted}
          fontFamily="'JetBrains Mono', monospace"
          aria-label={`拍号变为 ${timeSignature.beats}/${timeSignature.beatValue}`}
        >
          {timeSignature.beats}/{timeSignature.beatValue}
        </text>
      )}


      {/* 连音线（beam） */}
      {Array.from(beamGroups.values()).map((group, idx) => {
        if (group.length < 2) return null;
        const firstNote = group[0];
        const lastNote = group[group.length - 1];
        const beamY = firstNote.y + metrics.line.firstOffset;
        
        // 判断是否有高亮/已播放状态
        const hasActive = group.some((n) => n.index === currentNoteIndex);
        const hasPlayed = group.some((n) => currentNoteIndex >= 0 && n.index < currentNoteIndex);
        
        const strokeColor = hasActive ? SCORE_COLORS.active : hasPlayed ? SCORE_COLORS.played : SCORE_COLORS.ink;

        // 找出需要绘制次级 beam（第二条减时线）的连续段
        // base >= 16 的音符或休止符需要次级 beam
        const secondaryRuns: (typeof notes)[] = [];
        let currentRun: typeof notes = [];
        for (const notePos of group) {
          if ((notePos.note.type === 'note' || notePos.note.type === 'rest') && notePos.note.duration.base >= 16) {
            currentRun.push(notePos);
          } else {
            if (currentRun.length > 0) {
              secondaryRuns.push([...currentRun]);
              currentRun = [];
            }
          }
        }
        if (currentRun.length > 0) secondaryRuns.push(currentRun);

        // 找出需要绘制三级 beam（第三条减时线）的连续段
        // base >= 32 的音符或休止符需要三级 beam
        const tertiaryRuns: (typeof notes)[] = [];
        let currentTertiaryRun: typeof notes = [];
        for (const notePos of group) {
          if ((notePos.note.type === 'note' || notePos.note.type === 'rest') && notePos.note.duration.base >= 32) {
            currentTertiaryRun.push(notePos);
          } else {
            if (currentTertiaryRun.length > 0) {
              tertiaryRuns.push([...currentTertiaryRun]);
              currentTertiaryRun = [];
            }
          }
        }
        if (currentTertiaryRun.length > 0) tertiaryRuns.push(currentTertiaryRun);
        
        return (
          <g key={`beam-group-${idx}`}>
            {/* 主 beam：连接所有音符 */}
            <line
              x1={firstNote.x - beamOverhang(firstNote)}
              y1={beamY}
              x2={lastNote.x + beamOverhang(lastNote)}
              y2={beamY}
              stroke={strokeColor}
              strokeWidth={metrics.line.strokeWidth}
            />
            {/* 次级 beam（十六分音符段） */}
            {secondaryRuns.map((run, runIdx) => {
              const rx1 = run[0].x - beamOverhang(run[0]);
              const rx2 = run[run.length - 1].x + beamOverhang(run[run.length - 1]);
              return (
                <line
                  key={`beam2-${runIdx}`}
                  x1={rx1}
                  y1={beamY + metrics.line.step}
                  x2={rx2}
                  y2={beamY + metrics.line.step}
                  stroke={strokeColor}
                  strokeWidth={metrics.line.strokeWidth}
                />
              );
            })}
            {/* 三级 beam（三十二分音符段） */}
            {tertiaryRuns.map((run, runIdx) => {
              const rx1 = run[0].x - beamOverhang(run[0]);
              const rx2 = run[run.length - 1].x + beamOverhang(run[run.length - 1]);
              return (
                <line
                  key={`beam3-${runIdx}`}
                  x1={rx1}
                  y1={beamY + metrics.line.step * 2}
                  x2={rx2}
                  y2={beamY + metrics.line.step * 2}
                  stroke={strokeColor}
                  strokeWidth={metrics.line.strokeWidth}
                />
              );
            })}
          </g>
        );
      })}

      {/* 编辑选区与播放状态独立，支持跨小节、双声部。 */}
      {selections.map(({ left, right, count }, i) => <rect key={i} data-source-selected="true" data-note-count={count}
        x={left} y={y + 4} width={Math.max(0, right - left)} height={measureHeight - 8}
        rx={4} fill={SCORE_COLORS.outline} opacity={0.16} pointerEvents="none" />)}
      {/* 音符 */}
      {notes.map((notePos, position) => (
        <NoteView
          trillWidth={(() => {
            const continuation = position === 0 && notePos.note.type === 'tie' && notePos.note.continuesTrill;
            if (!continuation && (notePos.note.type !== 'note' || notePos.note.trillType !== 'sustained')) return undefined;
            let last = position;
            while (notes[last + 1]?.note.type === 'tie') last++;
            const limit = (notes[last + 1]?.x ?? x + width) - noteFontSize * 0.55;
            return Math.max(0, Math.min(limit, notes[last].x + noteFontSize * 1.35) - notePos.x);
          })()}
          key={notePos.index}
          note={notePos.note}
          x={notePos.x}
          y={notePos.y}
          index={notePos.index}
          isActive={notePos.index === currentNoteIndex}
          isPlayed={currentNoteIndex >= 0 && notePos.index < currentNoteIndex}
          suppressActiveHighlight={suppressActiveHighlight}
          beamGroup={notePos.beamGroup}
          noteFontSize={noteFontSize}
          compact={notePos.compact}
          folkOffsetY={notePos.folkOffsetY}
          onClick={onNoteClick}
        />
      ))}

      {/* 歌词 */}
      {layout.lyrics?.map((lyricsPos, idx) => {
        if (lyricsPos.isPlaceholder) {
          return null; // 占位符不显示
        }
        
        const isHighlight = lyricsPos.noteIndex === currentNoteIndex;
        const isPlayed = currentNoteIndex >= 0 && lyricsPos.noteIndex < currentNoteIndex;
        const punctuation = lyricsPos.punctuationSpacing;
        const bodyX = punctuation ? lyricsPos.x - punctuation.markWidth / 2 : lyricsPos.x;
        
        return (
          <text
            key={idx}
            x={bodyX}
            y={lyricsPos.y}
            textAnchor="middle"
            fontSize={noteFontSize * 0.85}
            fill={isHighlight ? SCORE_COLORS.active : isPlayed ? SCORE_COLORS.played : SCORE_COLORS.ink}
            fontWeight={isHighlight ? 650 : undefined}
          >
            {punctuation ? <>
              <tspan>{lyricsPos.text.slice(0, -1)}</tspan>
              <tspan x={bodyX + punctuation.bodyWidth / 2} textAnchor="start"
                style={{ fontFeatureSettings: '"halt" 1' }}>{lyricsPos.text.slice(-1)}</tspan>
            </> : lyricsPos.text}
          </text>
        );
      })}
    </g>
  );
};

export default React.memo(MeasureView);
