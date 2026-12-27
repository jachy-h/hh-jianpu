import type { Measure, MeasureLayout, NotePosition, Score, ScoreLayout, LineLayout, TimeGeometry } from '../types/index.js';
import { durationInBeats, getMeasureTimeSignatures, getScoreVoices, isLyricNote } from '../music.js';
import { calculateNoteBoundingBox } from './bounding-box.js';
import { groupMeasures } from './line-groups.js';
import type { LayoutConfig } from './layout.js';
import { LAYOUT_TUNING } from './layout-tuning.js';
import { createElasticTimeSpacing, type TimeGroup } from './elastic-time-spacing.js';
import { compactLyricWidth, createCompactTimeSpacing, type TimedMeasure, type TimedNote } from './compact-time-spacing.js';
import { createNoteMetrics } from './note-metrics.js';
import { timeXAt } from './time-cursor.js';

// 时值排版横向宽度调试参数；除歌词字符宽度外，均为音符字号的倍数。
// 实际每拍宽度取各项避碰约束的最大值，调小某一项不一定改变最终结果。
// 默认值见 layout-tuning.ts 的 time.spacing。

/** 按拍点排列单声部或双声部，可选局部弹性间距。 */
export function createTimeLayout(score: Score, cfg: LayoutConfig): ScoreLayout {
  const voices = getScoreVoices(score);
  const font = cfg.noteFontSize;
  const tuning = cfg.tuning ?? LAYOUT_TUNING;
  const spacing = tuning.time.spacing;
  const margin = Math.max(cfg.marginLeft, 18 * spacing.minMargin);
  const available = Math.max(font * spacing.minAvailableWidth, cfg.width - margin * 2);
  const maxMeasures = cfg.measuresPerLine === undefined ? Infinity : Math.max(1, Math.floor(cfg.measuresPerLine));
  const gap = 18 * spacing.noteGap;
  const compact = cfg.timeSpacing === 'uniform-compact';
  const elastic = cfg.timeSpacing === 'elastic';
  const graceLabelOffset = createNoteMetrics(font).grace.offsetX;
  const indices = voices.map(voice => voice.indexOffset);
  const count = Math.max(...voices.map(voice => voice.measures.length));
  let measureBeat = 0;
  const metrics: TimedMeasure[] = Array.from({ length: count }, (_, measureIndex) => {
    const rows = voices.map((voice, voiceIndex) => {
      const measure: Measure = voice.measures[measureIndex] ?? { number: measureIndex + 1, notes: [] };
      let beat = 0;
      let syllableIndex = 0;
      const notes: TimedNote[] = measure.notes.map(note => {
        const duration = durationInBeats(note);
        const lyricNote = isLyricNote(note);
        const lyrics = lyricNote
          ? (measure.lyricLines ?? (measure.lyrics ? [measure.lyrics] : [])).map(row => row.syllables[syllableIndex]) : [];
        if (lyricNote) syllableIndex++;
        const position: NotePosition = { index: indices[voiceIndex]++, x: 0, y: 0, note,
          measureNumber: measure.number, voiceId: voice.id, startBeat: measureBeat + beat, durationBeats: duration,
          beamGroup: note.type === 'note' || note.type === 'rest' ? note.beamGroup : undefined,
          slurGroup: note.type === 'note' ? note.slurGroup : undefined,
          introGroup: note.introGroup };
        const result = { position, beat, offset: 0, lyrics };
        beat += duration;
        return result;
      });
      // 不占拍的装饰音/换气排列在同一拍主音左侧，主音仍保持纵向对齐。
      const timed = notes.map((entry, index) => {
        let remaining = 0;
        let labelClearance = 0;
        let previous = entry.position.note;
        for (let next = index + 1; next < notes.length && notes[next].beat === entry.beat; next++) {
          const nextNote = notes[next].position.note;
          if (nextNote.type === 'breath' && nextNote.barlineSide) continue;
          remaining++;
          if ((elastic || compact) && cfg.timeNoteLabelWidth) {
            const previousWidth = cfg.timeNoteLabelWidth(previous);
            const nextWidth = cfg.timeNoteLabelWidth(nextNote);
            if (previousWidth > 0 && nextWidth > 0) {
              const previousShift = previous.type === 'note' && previous.isGrace ? graceLabelOffset : 0;
              const nextShift = nextNote.type === 'note' && nextNote.isGrace ? graceLabelOffset : 0;
              labelClearance += Math.max(0, (previousWidth + nextWidth) / 2 + gap + previousShift - nextShift - font * spacing.graceStep);
            }
          }
          previous = nextNote;
        }
        return { ...entry, offset: -remaining * font * spacing.graceStep - labelClearance };
      });
      return { measure, notes: timed, duration: beat };
    });
    const duration = Math.max(...rows.map(row => row.duration));
    measureBeat += duration;
    return { index: measureIndex, rows, duration, startBeat: measureBeat - duration };
  });

  // 同拍的倚音和换气符作为一组计算边界，不能漏掉主音或附件。
  const groupsByVoice = compact ? [] : voices.map((_, voiceIndex) => {
    let measureStart = 0;
    return metrics.map(metric => {
      const groups: TimeGroup[] = [];
      for (const entry of metric.rows[voiceIndex].notes) {
        if (entry.position.note.type === 'breath' && entry.position.note.barlineSide) continue;
        const box = calculateNoteBoundingBox(entry.position.note, font, entry.offset, 0).horizontal;
        const lyricWidth = Math.max(0, ...entry.lyrics.map(lyric => lyric && !lyric.isPlaceholder
          ? Array.from(lyric.text).reduce((sum, char) => sum + (char.codePointAt(0)! > 255 ? 1 : spacing.narrowLyricWidth), 0) * font * cfg.lyricsFontSizeRatio : 0));
        const note = entry.position.note;
        const labelWidth = elastic ? cfg.timeNoteLabelWidth?.(note) ?? 0 : 0;
        const labelX = entry.offset + (note.type === 'note' && note.isGrace ? graceLabelOffset : 0);
        const left = Math.max(-box.left, lyricWidth / 2 - entry.offset,
          labelWidth > 0 ? labelWidth / 2 - labelX : 0,
          entry.position.note.type === 'note' && entry.position.note.accidental ? font * spacing.accidentalLeft - entry.offset : 0);
        const right = Math.max(box.right, lyricWidth / 2 + entry.offset, labelWidth > 0 ? labelWidth / 2 + labelX : -Infinity);
        const beat = measureStart + entry.beat;
        const previous = groups[groups.length - 1];
        if (previous && previous.beat === beat) {
          previous.left = Math.max(previous.left, left);
          previous.right = Math.max(previous.right, right);
        } else groups.push({ beat, left, right });
      }
      measureStart += metric.duration;
      return groups;
    });
  });
  const signatures = elastic ? getMeasureTimeSignatures(score.measures, score.metadata.timeSignature) : [];
  const elasticInput = elastic ? metrics.map((metric, index) => ({
    startBeat: metric.startBeat,
    duration: metric.duration,
    beatUnit: 4 / (signatures[Math.min(index, signatures.length - 1)] ?? score.metadata.timeSignature).beatValue,
    voices: metric.rows.map(({ measure }, voiceIndex) => ({
      groups: groupsByVoice[voiceIndex][index],
      repeatStart: measure.repeatStart || metrics[index - 1]?.rows[voiceIndex].measure.combinedRepeat,
      repeatEnd: measure.repeatEnd || measure.combinedRepeat,
    })),
  })) : undefined;
  const elasticMetrics = elasticInput && createElasticTimeSpacing(elasticInput, font, spacing, gap);

  let inset = 0;
  let edgeSpace = font * 0.6;
  let pixelsPerBeat = font * spacing.minPixelsPerBeat;
  if (!elasticMetrics && !compact) {
    const allGroups = groupsByVoice.flat(2);
    // 小节线固定放在起音左侧，给反复记号和最宽附件留空间。
    const repeatInsets = groupsByVoice.flatMap((voiceGroups, voiceIndex) => voiceGroups.flatMap((groups, index) => {
      const first = groups[0];
      const measure = metrics[index].rows[voiceIndex].measure;
      return measure.repeatStart && first && first.beat === metrics[index].startBeat
        ? [first.left + font * spacing.repeatPadding] : [];
    }));
    inset = Math.max(font * spacing.minInset, ...allGroups.map(group => group.left + font * spacing.insetPadding), ...repeatInsets);
    edgeSpace = Math.max(inset, ...allGroups.map(group => group.right + gap));
    for (const [voiceIndex, voiceGroups] of groupsByVoice.entries()) {
      let previous: { beat: number; right: number } | undefined;
      let endBeat = 0;
      for (const [index, groups] of voiceGroups.entries()) {
        for (const group of groups) {
          if (previous && group.beat > previous.beat) {
            pixelsPerBeat = Math.max(pixelsPerBeat, (previous.right + group.left + gap) / (group.beat - previous.beat));
          }
          previous = group;
        }
        endBeat += metrics[index].duration;
        // 反复记号只在实际存在时占用额外空间，普通小节线使用较小留白。
        if (previous && endBeat > previous.beat) {
          const measure = metrics[index].rows[voiceIndex].measure;
          const endPadding = measure.repeatEnd || measure.combinedRepeat ? spacing.repeatPadding : spacing.measureEndPadding;
          pixelsPerBeat = Math.max(pixelsPerBeat, (inset + previous.right + font * endPadding) / (endBeat - previous.beat));
        }
      }
    }
  }

  const lineWidth = Math.max(font * spacing.minAvailableWidth, available - edgeSpace * 2);
  const compactSpacing = compact ? createCompactTimeSpacing(metrics, cfg, spacing, lineWidth, maxMeasures) : undefined;
  pixelsPerBeat = compactSpacing?.pixelsPerBeat ?? pixelsPerBeat;
  const getWidth = (metric: typeof metrics[number]) => compactSpacing?.widthAt(metric)
    ?? elasticMetrics?.[metric.index].width ?? metric.duration * pixelsPerBeat;
  const groups = compactSpacing?.lines ?? groupMeasures(metrics, lineWidth, maxMeasures, getWidth,
    metric => cfg.respectSourceLineBreaks && metric.rows.some(row => Boolean(row.measure.lineBreakBefore)),
    metric => elasticMetrics?.[metric.index].endInset ?? 0);

  const allNotes: NotePosition[] = [];
  const lines: LineLayout[] = [];
  let y = cfg.marginTop;
  let width = cfg.width;
  for (const lineGroup of groups) {
    const geometry = voices.map((_, voiceIndex) => {
      // 行高按本行实际符号范围计算；最小留白避免空行塌陷。
      let top = font * tuning.time.minTopPaddingRatio;
      let bottom = font * tuning.time.minBottomPaddingRatio;
      let hasLyrics = false;
      let lyricRows = 1;
      for (const metric of lineGroup) for (const entry of metric.rows[voiceIndex].notes) {
        const box = calculateNoteBoundingBox(entry.position.note, font, 0, 0).vertical;
        top = Math.max(top, -box.top + (entry.position.slurGroup !== undefined ? font * tuning.time.slurHeadroomRatio : font * tuning.time.notePaddingRatio));
        bottom = Math.max(bottom, box.bottom + font * tuning.time.notePaddingRatio);
        hasLyrics ||= entry.lyrics.some(lyric => lyric && !lyric.isPlaceholder);
        lyricRows = Math.max(lyricRows, entry.lyrics.length);
      }
      const lyricY = top + bottom + font * cfg.lyricsFontSizeRatio;
      // 无歌词时不预留歌词区，避免两行之间出现整块空白；有歌词时仍按歌词行数扩展。
      const height = hasLyrics
        ? lyricY + font * tuning.time.lyricClearanceRatio + (lyricRows - 1) * font * cfg.lyricsFontSizeRatio * tuning.time.lyricRowGapRatio
        : top + bottom;
      return { top, lyricY, height };
    });
    const rowY = [y, y + geometry[0].height + font * tuning.time.duetRowGapRatio];
    const measures: MeasureLayout[][] = voices.map(() => []);
    let x = margin + edgeSpace;
    for (const metric of lineGroup) {
      const local = elasticMetrics?.[metric.index];
      const compactMeasure = compactSpacing?.measures[metric.index];
      const measureWidth = getWidth(metric);
      const originX = x + (compactMeasure?.inset ?? local?.inset ?? inset);
      const endBeat = metric.startBeat + metric.duration;
      const tailAnchors = compactMeasure?.tailDelta ? [
        { beat: metric.startBeat, x: originX },
        ...(compactMeasure.lastBeat > 0 ? [{
          beat: metric.startBeat + compactMeasure.lastBeat, x: originX + compactMeasure.lastBeat * pixelsPerBeat,
        }] : []),
        { beat: endBeat, x: originX + metric.duration * pixelsPerBeat + compactMeasure.tailDelta },
      ] : undefined;
      const timeGeometry: TimeGeometry = local ? {
        startBeat: metric.startBeat, endBeat, originX,
        pixelsPerBeat: metric.duration > 0 ? local.anchors[local.anchors.length - 1].x / metric.duration : 0,
        anchors: local.anchors.map(anchor => ({ beat: anchor.beat, x: originX + anchor.x })),
      } : { startBeat: metric.startBeat, endBeat, originX, pixelsPerBeat, anchors: tailAnchors };
      metric.rows.forEach((row, voiceIndex) => {
        const geo = geometry[voiceIndex];
        const notes = row.notes.map(entry => {
          const attachmentOffset = metric.duration > 0 && entry.beat === metric.duration
            ? compactMeasure?.endAttachmentOffset ?? local?.endAttachmentOffset ?? 0 : 0;
          const position: NotePosition = { ...entry.position,
            x: (timeGeometry.anchors ? timeXAt(timeGeometry, entry.position.startBeat!) : originX + entry.beat * pixelsPerBeat)
              + entry.offset - attachmentOffset,
            y: rowY[voiceIndex] + geo.top };
          const note = position.note;
          if (note.type === 'breath' && note.barlineSide) {
            position.x = note.barlineSide === 'start' ? x : x + measureWidth;
            position.y = rowY[voiceIndex] + 16 - font * 0.65;
          }
          allNotes.push(position);
          return position;
        });
        if (compactSpacing) notes.forEach((position, index) => {
          const size = compactSpacing.displaySize(row.notes[index]);
          const previous = notes[index - 1];
          const next = notes[index + 1];
          const clearance = Math.min(position.x - (previous?.x ?? x), (next?.x ?? x + measureWidth) - position.x);
          position.compact = {
            fontSize: size,
            highlightWidth: Math.max(0, Math.min(size * 1.16, clearance - 1)),
            raisedLabel: compactSpacing.raisedLabels.has(position.index),
          };
        });
        const lyrics = row.notes.flatMap((entry, index) => entry.lyrics.flatMap((lyric, verse) => lyric ? [{ ...lyric, x: notes[index].x,
          y: rowY[voiceIndex] + geo.lyricY + verse * font * cfg.lyricsFontSizeRatio * tuning.time.lyricRowGapRatio, noteIndex: notes[index].index,
          ...(compact && { punctuationSpacing: compactLyricWidth(lyric.text, font, cfg.lyricsFontSizeRatio, spacing.narrowLyricWidth).punctuationSpacing }),
        }] : []));
        measures[voiceIndex].push({ measure: row.measure, voiceId: voices[voiceIndex].id, x, y: rowY[voiceIndex],
          width: measureWidth, height: geo.height, notes, lyrics,
          timeGeometry });
      });
      x += measureWidth;
    }
    const height = geometry[0].height + (geometry[1] ? font * tuning.time.duetRowGapRatio + geometry[1].height : 0);
    lines.push({ measures: measures[0], secondaryMeasures: measures[1], y, height });
    const last = lineGroup[lineGroup.length - 1].index;
    width = Math.max(width, x + edgeSpace + margin + (compactSpacing?.measures[last].endInset ?? elasticMetrics?.[last].endInset ?? 0));
    y += height + Math.max(cfg.lineGap, tuning.time.minLineGap);
  }
  // 全曲索引按声部连续排列，和调度、编辑器源码映射共享同一规则。
  allNotes.sort((a, b) => a.index - b.index);
  return { width, height: y, lines, allNotes };
}
