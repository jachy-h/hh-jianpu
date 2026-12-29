import { describe, expect, it } from 'vitest';
import { parse } from '../parser/index.js';
import { createLayout, type LayoutConfig } from '../renderer/layout.js';
import { resolveTimeCursor, timeXAt } from '../renderer/time-cursor.js';
import { calculateNoteBoundingBox } from '../renderer/bounding-box.js';
import { compactLyricWidth } from '../renderer/compact-time-spacing.js';
import { LAYOUT_TUNING } from '../renderer/layout-tuning.js';

const options = { width: 4000, noteFontSize: 24, layoutMode: 'time', timeSpacing: 'elastic' } as const;
const layoutOf = (source: string, config?: Partial<LayoutConfig>) => createLayout(parse(source).score!, { ...options, ...config });
const measuresOf = (source: string, config?: Partial<LayoutConfig>) => layoutOf(source, config).lines.flatMap(line => line.measures);
const sixteenths = Array(16).fill('1//').join(' ');

describe('时值排版v2', () => {
  it('孤立短音在拍内借空间，原版仍会拉宽全曲', () => {
    const source = `Q 1/ 5/// 6//. 2 3 4 | ${sixteenths} | ${sixteenths} |`;
    const even = source.replace('5/// 6//.', '5// 6//');
    const [changed, regular] = measuresOf(source);
    const [evenFirst, evenRegular] = measuresOf(even);
    expect(changed.width).toBeCloseTo(evenFirst.width);
    expect(regular.width).toBeCloseTo(evenRegular.width);
    const [a, b, c, d] = changed.notes;
    expect(c.x - b.x).toBeCloseTo(25.2);
    expect(b.x - a.x).toBeGreaterThan(d.x - c.x);
    expect(d.x - a.x).toBeCloseTo(100.8);
    const legacy = measuresOf(source, { timeSpacing: undefined });
    expect(legacy.every(measure => measure.timeGeometry?.pixelsPerBeat === legacy[0].timeGeometry?.pixelsPerBeat)).toBe(true);
    expect(legacy[1].width).toBeGreaterThan(regular.width * 1.9);
  });

  it('密集拍单独扩宽，其余无冲突拍保持时值比例', () => {
    const short = Array(8).fill('2///').join(' ');
    const [dense, regular] = measuresOf(`Q ${short} 3/ 4/ 5 6 | ${sixteenths} |`);
    const time = dense.timeGeometry!;
    const xAt = (beat: number) => timeXAt(time, beat);
    expect(xAt(1) - xAt(0)).toBeGreaterThan(195);
    expect(xAt(2) - xAt(1)).toBeCloseTo(100.8);
    expect(xAt(1.5) - xAt(1)).toBeCloseTo(50.4);
    expect(timeXAt(time, 4)).toBeCloseTo(regular.timeGeometry!.originX);
  });

  it('反复小节线与多段歌词避碰，极宽小节可横向滚动', () => {
    const firstLyric = '很长的字组反复演唱这里';
    const score = `Q 1/ 2/ 3 4 5/ 6// 7// :|| 1 2 3 4 |\nC 我 你 春 夏 秋 冬 歌 书 风 乐 雨\nC2 山 河 红 黄 蓝 绿 (${firstLyric}) 今 天 明 天`;
    const layout = layoutOf(score, { width: 230 });
    const first = layout.lines[0].measures[0];
    const end = first.x + first.width;
    const last = first.notes.at(-1)!;
    const lyricHalf = [...firstLyric].length * 24 * 0.85 / 2;
    const previous = first.notes.at(-2)!;
    expect(end - last.x - lyricHalf).toBeGreaterThan(24 * 0.74);
    expect(last.x - previous.x).toBeGreaterThanOrEqual(lyricHalf + 10.2);
    expect(layout.width).toBeGreaterThan(230);
    expect(first.lyrics?.find(lyric => lyric.text === firstLyric)?.x).toBeCloseTo(last.x);
  });

  it('上下声部共用拍点，跨拍长音和快速声部各自满足避碰', () => {
    const score = "Q[upper] 1. 2/ 3 4 |\nQ[lower] #1//2///3//. 4// 5 6 7 |";
    const layout = layoutOf(score);
    const [line] = layout.lines;
    const upper = line.measures[0];
    const lower = line.secondaryMeasures![0];
    expect(lower.timeGeometry).toBe(upper.timeGeometry);
    expect(upper.notes[2].x).toBeCloseTo(lower.notes[5].x);
    for (const measure of [upper, lower]) {
      for (const [index, note] of measure.notes.entries()) {
        const cursor = resolveTimeCursor(layout, measure.measure.number, note.startBeat!);
        expect(cursor?.x).toBeCloseTo(note.x);
        const next = measure.notes[index + 1];
        if (!next) continue;
        const box = calculateNoteBoundingBox(note.note, 24, note.x, note.y).horizontal;
        const nextBox = calculateNoteBoundingBox(next.note, 24, next.x, next.y).horizontal;
        expect(nextBox.left - box.right).toBeGreaterThanOrEqual(3.59);
      }
    }
  });

  it('按变拍号分拍并保留弱起、残拍和零时值附件', () => {
    const layout = layoutOf('Q ^1// 2/ |\nQ @6/8@ 1/ 2/ 3/ 4/ 5/ 6/ v | 7// |');
    const [pickup, sixEight, partial] = layout.lines.flatMap(line => line.measures);
    expect(pickup.timeGeometry?.anchors?.map(point => point.beat)).toEqual([0, 0.5]);
    expect(sixEight.timeGeometry?.anchors?.map(point => point.beat)).toEqual([0.5, 1, 1.5, 2, 2.5, 3, 3.5]);
    expect(partial.timeGeometry?.endBeat).toBe(3.75);
    expect(sixEight.notes.at(-1)?.x).toBe(sixEight.x + sixEight.width);
    expect(pickup.notes[0].x).toBeLessThan(pickup.notes[1].x);
    expect(layout.allNotes.every(note => Number.isFinite(note.x) && note.x >= 0)).toBe(true);
    const empty = createLayout({ ...parse('Q 1 |').score!, measures: [] }, options);
    expect(empty.lines).toEqual([]);
    expect(empty.width).toBe(options.width);
  });
});

describe('时值排版 v2 的全曲匀速', () => {
  const compact = { timeSpacing: 'uniform-compact' } as const;
  const melody = 'Q (3.//5///3//2//) 4 | 5 6 | 2 1 |\nQ @6/8@ 1/ 2/ 3/ 4/ 5/ 6/ |';

  it('使用全曲同一拍宽并精确对齐起音，跨小节连续且换行后斜率相同', () => {
    const layout = layoutOf(melody, { ...compact, width: 390, respectSourceLineBreaks: true });
    const ratio = layout.lines[0].measures[0].timeGeometry!.pixelsPerBeat;
    expect(layout.lines.length).toBeGreaterThan(1);
    for (const line of layout.lines) {
      for (const [index, measure] of line.measures.entries()) {
        const time = measure.timeGeometry!;
        expect(time.anchors).toBeUndefined();
        expect(time.pixelsPerBeat).toBe(ratio);
        const midpoint = (time.startBeat + time.endBeat) / 2;
        expect(timeXAt(time, midpoint) - time.originX).toBeCloseTo(ratio * (midpoint - time.startBeat), 8);
        const next = line.measures[index + 1]?.timeGeometry;
        if (next) expect(timeXAt(time, time.endBeat)).toBeCloseTo(next.originX, 8);
        for (const note of measure.notes) {
          expect(resolveTimeCursor(layout, measure.measure.number, note.startBeat!)?.x).toBeCloseTo(note.x, 8);
        }
      }
    }
  });

  it('小节末短音到下一小节起音仍按拍宽等距，播放线不减速', () => {
    const layout = layoutOf('Q 1/ 2/ 3/ 4/ | 5/ 6/ 7/ 1/ |', { ...compact, width: 1200, marginLeft: 12 });
    const [a, b] = layout.lines[0].measures;
    const ratio = a.timeGeometry!.pixelsPerBeat;
    expect(b.notes[0].x - a.notes[3].x).toBeCloseTo(ratio / 2, 8);
    expect(b.timeGeometry!.anchors).toBeUndefined();
    for (const measure of [a, b]) {
      const time = measure.timeGeometry!;
      expect(timeXAt(time, time.endBeat - 0.25) - time.originX)
        .toBeCloseTo(ratio * (time.endBeat - 0.25 - time.startBeat), 8);
    }
  });

  it('空间紧张时缩小整个共梁组，普通音符保持原字号', () => {
    const layout = layoutOf(melody, { ...compact, width: 325 });
    const first = layout.lines[0].measures[0];
    const group = first.notes.filter(note => note.beamGroup === first.notes[0].beamGroup);
    expect(group).toHaveLength(4);
    const sizes = group.map(note => note.compact!.fontSize);
    expect(sizes.every(size => size === sizes[0])).toBe(true);
    expect(sizes[0]).toBeGreaterThanOrEqual(20);
    expect(sizes[0]).toBeLessThan(24);
    expect(first.notes[4].compact!.fontSize).toBe(24);
    const short = group[1];
    const next = group[2];
    expect(next.x - short.x).toBeCloseTo(first.timeGeometry!.pixelsPerBeat / 8);
    expect(short.compact!.highlightWidth).toBeLessThan(next.x - short.x);
  });

  it('极密短音统一放宽拍宽，且双声部的坐标相同', () => {
    const layout = layoutOf('Q[upper] 1 2 3 4 | 5 6 7 1 |\nQ[lower] #1/// b2/// 3/. 4 5 6 | 1 2 3 4 |',
      { ...compact, width: 230 });
    const first = layout.lines[0];
    expect(layout.width).toBeGreaterThan(230);
    expect(first.measures[0].timeGeometry).toBe(first.secondaryMeasures![0].timeGeometry);
    expect(first.measures[0].notes[0].x).toBe(first.secondaryMeasures![0].notes[0].x);
    expect(layout.lines[1].measures[0].timeGeometry!.pixelsPerBeat).toBe(first.measures[0].timeGeometry!.pixelsPerBeat);
  });

  it('单行唱名保留净距，普通小节线平分相邻数字间距', () => {
    const layout = layoutOf('Q 1/ 2/ 3 4 5 | 6 7 1 2 |', {
      ...compact, width: 1200, timeNoteLabelWidth: () => 27, timeLabelGap: 3,
    });
    const [a, b] = layout.lines[0].measures;
    expect(a.notes[1].x - a.notes[0].x).toBeGreaterThanOrEqual(30 - 1e-9);
    expect(a.notes.every(n => !n.compact!.raisedLabel)).toBe(true);
    expect(b.x - a.notes[a.notes.length - 1].x).toBeCloseTo(b.notes[0].x - b.x);
    expect(a.x + a.width).toBeCloseTo(b.x);
  });

  it('换行后行首音符贴近左侧小节线并保留最小安全留白', () => {
    const score = parse('Q 1 2 3 4 | 5 6 7 1 |\nC 春 风 吹 过 来 了 请 你\nQ 3 4 5 6 | 7 1 2 3 |\nC 叫 我 一 起 走 吧 朋 友').score!;
    const spacing = LAYOUT_TUNING.time.spacing;
    const layout = createLayout(score, {
      width: 390, noteFontSize: 24, layoutMode: 'time', timeSpacing: 'uniform-compact',
      marginLeft: 12, respectSourceLineBreaks: true,
    });
    expect(layout.lines.map(line => line.measures.map(measure => measure.measure.number))).toEqual([[1, 2], [3, 4]]);
    for (const line of layout.lines) {
      const measure = line.measures[0];
      const note = measure.notes[0];
      const lyric = measure.lyrics!.find(item => item.noteIndex === note.index)!;
      const inset = measure.timeGeometry!.originX - measure.x;
      const lyricWidth = compactLyricWidth(lyric.text, 24, LAYOUT_TUNING.shared.lyricsFontSizeRatio, spacing.narrowLyricWidth).width;
      const glyphBox = calculateNoteBoundingBox(note.note, 24, 0, 0, true).horizontal;
      expect(inset).toBeLessThan(24 * spacing.minInset);
      expect(inset).toBeCloseTo(Math.max(-glyphBox.left, lyricWidth / 2) + 24 * spacing.insetPadding, 8);
      expect(note.x - lyricWidth / 2 - measure.x).toBeGreaterThanOrEqual(24 * spacing.insetPadding - 1e-8);
      expect(lyric.text).toBe(line === layout.lines[0] ? '春' : '叫');
    }
  });

  it('上一行末尾内容不影响下一行行首位置', () => {
    const base = { width: 390, noteFontSize: 24, layoutMode: 'time', timeSpacing: 'uniform-compact', marginLeft: 12, respectSourceLineBreaks: true } as const;
    const layouts = [
      createLayout(parse('Q 1 2 3 4 | 5 6 7 1 |\nQ 1 2 3 4 | 5 6 7 1 |').score!, base),
      createLayout(parse('Q 1 2 3 4 | 5 6 7 - |\nQ 1 2 3 4 | 5 6 7 1 |').score!, base),
    ];
    const insets = layouts.map(layout => {
      const first = layout.lines[1].measures[0];
      return first.timeGeometry!.originX - first.x;
    });
    expect(insets[0]).toBeLessThan(24 * LAYOUT_TUNING.time.spacing.minInset);
    expect(insets[1]).toBeCloseTo(insets[0], 8);
  });

  it('唱名可错层，相同高度的唱名保留间距', () => {
    const layout = layoutOf('Q 1/ 2/ 3 4 5 |', { ...compact, timeNoteLabelWidth: () => 27 });
    const notes = layout.lines[0].measures[0].notes;
    expect(notes.some(note => note.compact!.raisedLabel)).toBe(true);
    for (const raised of [false, true]) {
      const row = notes.filter(note => note.compact!.raisedLabel === raised);
      for (let index = 1; index < row.length; index++) {
        expect(row[index].x - row[index - 1].x).toBeGreaterThanOrEqual(28.99);
      }
    }
  });
});
