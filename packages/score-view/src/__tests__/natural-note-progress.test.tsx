import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { createLayout, parse } from '@hh-jianpu/core';
import ScoreView from '../ScoreView.js';
import {
  createNaturalProgressItems,
  naturalProgressBarGeometry,
  naturalProgressToneForBeats,
  NOTE_HIGHLIGHT_BOTTOM_OFFSET,
  NOTE_HIGHLIGHT_TOP_OFFSET,
  resolveNaturalProgressFrame,
  spaceNaturalNoteProgressLayout,
  type NaturalProgressItem,
} from '../natural-note-progress.js';

const scoreWithLyrics = parse(`---
拍号：4/4
速度：96
---
Q 1 2/ 3/ 4 5/ 6/ | 5///. 5/// 1 - 2/ | 6 - - 0 |
C 春 天 来 了 我 们 一 起 唱 歌 真 好 听`).score!;

const scoreWithoutLyrics = parse(`---
拍号：4/4
---
Q 1/ 2//. 3/// 4/ 5 6 | 1 - - - |`).score!;

describe('自然排版逐音符进度条几何', () => {
  it('合并进度框随字号增长、覆盖原高亮框并向下延伸到减时线与低八度点下方', () => {
    const note = scoreWithoutLyrics.measures[0].notes[0];
    const small = naturalProgressBarGeometry(note, 18);
    const large = naturalProgressBarGeometry(note, 36);
    expect(small.width).toBeGreaterThanOrEqual(28);
    expect(small.width).toBeLessThanOrEqual(38);
    expect(large.width).toBeLessThanOrEqual(38);
    expect(small.height).toBeGreaterThanOrEqual(30);
    expect(large.height).toBeGreaterThan(small.height);
    expect(large.height).toBeLessThanOrEqual(70);
    expect(small.rx).toBeGreaterThanOrEqual(6);
    expect(large.rx).toBeLessThanOrEqual(10);
    // 框顶部沿用原高亮框上方留白，底部越过原高亮框底边 y+12。
    expect(small.offsetY).toBeLessThanOrEqual(NOTE_HIGHLIGHT_TOP_OFFSET);
    expect(large.offsetY).toBeLessThanOrEqual(NOTE_HIGHLIGHT_TOP_OFFSET);
    expect(small.offsetY + small.height).toBeGreaterThan(NOTE_HIGHLIGHT_BOTTOM_OFFSET + 4);
    expect(large.offsetY + large.height).toBeGreaterThan(NOTE_HIGHLIGHT_BOTTOM_OFFSET + 4);

    for (const fontSize of [18, 24, 36]) {
      const score = parse('---\n拍号：4/4\n---\nQ 1 2/ 3// 4/// 5, 6 - - - |').score!;
      const layout = createLayout(score, { width: 900, noteFontSize: fontSize, layoutMode: 'natural' });
      createNaturalProgressItems(layout, score, fontSize).forEach(item => {
        const notePosition = layout.allNotes.find(position => position.index === item.index);
        expect(notePosition).toBeTruthy();
        expect(item.top - notePosition!.y).toBeLessThanOrEqual(NOTE_HIGHLIGHT_TOP_OFFSET);
        expect(item.top + item.height - notePosition!.y).toBeGreaterThan(NOTE_HIGHLIGHT_BOTTOM_OFFSET + 4);
      });
    }
  });

  it('同一谱面所有合并进度框高度一致，按最高记号统一框底', () => {
    const score = parse('---\n拍号：4/4\n---\nQ 2,/// 3/// 4/// 5/// 1 2 3 - |').score!;
    const layout = createLayout(score, { width: 900, noteFontSize: 24, layoutMode: 'natural' });
    const items = createNaturalProgressItems(layout, score, 24);
    const heights = new Set(items.map(item => Math.round(item.height * 1e6) / 1e6));
    expect(heights.size).toBe(1);
    const bottomOffsets = new Set(items.map(item => {
      const noteY = layout.allNotes.find(position => position.index === item.index)!.y;
      return Math.round((item.top + item.height - noteY) * 1e6) / 1e6;
    }));
    expect(bottomOffsets.size).toBe(1);
    // 含低八度三十二分音符的框高于仅带减时线的单音符框。
    const dense = naturalProgressBarGeometry(score.measures[0].notes[0], 24);
    expect([...heights][0]).toBeGreaterThanOrEqual(dense.height);
  });

  it('按时值选择冷暖和锚点色系，延音线并入前音的持续时值', () => {
    expect(naturalProgressToneForBeats(4)).toBe('long');
    expect(naturalProgressToneForBeats(3)).toBe('half');
    expect(naturalProgressToneForBeats(2)).toBe('half');
    expect(naturalProgressToneForBeats(1.5)).toBe('quarter');
    expect(naturalProgressToneForBeats(1)).toBe('quarter');
    expect(naturalProgressToneForBeats(0.75)).toBe('eighth');
    expect(naturalProgressToneForBeats(0.5)).toBe('eighth');
    expect(naturalProgressToneForBeats(0.375)).toBe('sixteenth');
    expect(naturalProgressToneForBeats(0.25)).toBe('sixteenth');
    expect(naturalProgressToneForBeats(0.125)).toBe('thirty-second');

    const score = parse('---\n拍号：4/4\n---\nQ 1 - - - | 2 - 3/ 4/ 5/ 6/ | 3/// 2/// 1/// 2/// 3/// 2/// 1/// 2/// 1 2 3 |').score!;
    const layout = createLayout(score, { width: 900, noteFontSize: 24, layoutMode: 'natural' });
    const items = createNaturalProgressItems(layout, score, 24);
    // 第 1 小节 `1 - - -` 为 4 拍持续长音，整个延音组统一冷色。
    expect(items.slice(0, 4).map(item => item.tone)).toEqual(['long', 'long', 'long', 'long']);
    // 第 2 小节 `2 -` 为 2 拍二分，后接 4 个八分音符。
    expect(items.slice(4, 6).map(item => item.tone)).toEqual(['half', 'half']);
    expect(items.slice(6, 10).map(item => item.tone)).toEqual(['eighth', 'eighth', 'eighth', 'eighth']);
    // 第 3 小节 8 个三十二分音符为玫紫短音，后接 3 个四分锚点。
    expect(items.slice(10, 18).every(item => item.tone === 'thirty-second')).toBe(true);
    expect(items.slice(18).map(item => item.tone)).toEqual(['quarter', 'quarter', 'quarter']);
  });

  it('同音连线延续音并入前音的持续时值色系', () => {
    const score = parse('---\n拍号：4/4\n---\nQ 1 (1) 2 3 | 2 (2 2) 3 |').score!;
    const layout = createLayout(score, { width: 900, noteFontSize: 24, layoutMode: 'natural' });
    const items = createNaturalProgressItems(layout, score, 24);
    // 1 (1) 两个四分音符合成 2 拍，两个框统一二分色系。
    expect(items.slice(0, 2).map(item => item.tone)).toEqual(['half', 'half']);
    // 2 (2 2) 合成 3 拍，整组统一二分色系，后面的 3 仍为四分。
    expect(items.slice(4, 7).map(item => item.tone)).toEqual(['half', 'half', 'half']);
    expect(items[7].tone).toBe('quarter');
  });

  it('展示当前元素与后面 3 个等待元素，透明度依次为 60%、40%、20%', () => {
    const layout = createLayout(scoreWithoutLyrics, { width: 800, noteFontSize: 24, layoutMode: 'natural' });
    const items = createNaturalProgressItems(layout, scoreWithoutLyrics, 24);
    expect(items.length).toBe(10);

    expect(resolveNaturalProgressFrame(items, null)).toEqual({ active: [], waiting: [] });
    const expectedWaiting = [
      { id: items[1].id, opacity: 0.6 },
      { id: items[2].id, opacity: 0.4 },
      { id: items[3].id, opacity: 0.2 },
    ];
    expect(resolveNaturalProgressFrame(items, 0)).toEqual({
      active: [{ id: items[0].id, progress: 0 }],
      waiting: expectedWaiting,
    });
    expect(resolveNaturalProgressFrame(items, 0.25)).toEqual({
      active: [{ id: items[0].id, progress: 0.5 }],
      waiting: expectedWaiting,
    });
    // 到下一元素起点时，等待队列整体前移一位，并补入第 4 个后续元素。
    const second = resolveNaturalProgressFrame(items, items[1].startBeat);
    expect(second.active[0]).toEqual({ id: items[1].id, progress: 0 });
    expect(second.waiting).toEqual([
      { id: items[2].id, opacity: 0.6 },
      { id: items[3].id, opacity: 0.4 },
      { id: items[4].id, opacity: 0.2 },
    ]);
    // 最后一个元素的后面没有等待元素。
    const last = resolveNaturalProgressFrame(items, items[items.length - 1].startBeat);
    expect(last.active[0].id).toBe(items[items.length - 1].id);
    expect(last.waiting).toEqual([]);
    // 播放结束后停在最后一个元素上。
    const ended = resolveNaturalProgressFrame(items, items[items.length - 1].endBeat + 1);
    expect(ended.active[0]).toEqual({ id: items[items.length - 1].id, progress: 1 });
    expect(ended.waiting).toEqual([]);
  });

  it('双声部各行独立取后面 3 个等待音符，不串到另一下声部', () => {
    const base: Omit<NaturalProgressItem, 'id' | 'index' | 'voiceId' | 'startBeat' | 'endBeat' | 'x'> = {
      top: 20, width: 28, height: 36, rx: 8, measureNumber: 1, tone: 'quarter',
    };
    const items: NaturalProgressItem[] = [
      { ...base, id: 'u0', index: 0, voiceId: 'upper', x: 10, startBeat: 0, endBeat: 1 },
      { ...base, id: 'l0', index: 1, voiceId: 'lower', x: 10, startBeat: 0, endBeat: 2 },
      { ...base, id: 'u1', index: 2, voiceId: 'upper', x: 70, startBeat: 1, endBeat: 2 },
      { ...base, id: 'l1', index: 3, voiceId: 'lower', x: 70, startBeat: 2, endBeat: 4 },
    ];
    const frame = resolveNaturalProgressFrame(items, 0.5);
    expect(frame.active).toEqual([{ id: 'u0', progress: 0.5 }, { id: 'l0', progress: 0.25 }]);
    expect(frame.waiting).toEqual([
      { id: 'u1', opacity: 0.6 },
      { id: 'l1', opacity: 0.6 },
    ]);
  });

  it('每个有时值音符、休止与延时线各有一条进度条，时间区间连续', () => {
    const score = parse('---\n拍号：4/4\n---\nQ 3/// 2/// 1/// 2/// 3/// 2/// 1/// 2/// 1 5 - |').score!;
    const layout = createLayout(score, { width: 900, noteFontSize: 24, layoutMode: 'natural' });
    const items = createNaturalProgressItems(layout, score, 24);
    expect(items).toHaveLength(11);
    expect(items[0].startBeat).toBe(0);
    expect(items[0].endBeat).toBeCloseTo(0.125, 8);
    expect(items[1].startBeat).toBeCloseTo(0.125, 8);
    expect(items[7].startBeat).toBeCloseTo(0.875, 8);
    expect(items[8]).toMatchObject({ startBeat: 1, endBeat: 2 });
    expect(items[9]).toMatchObject({ startBeat: 2, endBeat: 3 });
    expect(items[10]).toMatchObject({ startBeat: 3, endBeat: 4 });
    expect(Math.max(...items.map(item => item.width))).toBeLessThanOrEqual(38);
  });

  it('倚音与换气不生成进度条，跨小节从 writtenBeat 连续累计', () => {
    const score = parse('---\n拍号：4/4\n---\nQ ^1/ 2 3 4 5 | 6 7 1 2 |').score!;
    const layout = createLayout(score, { width: 800, noteFontSize: 18, layoutMode: 'natural' });
    const items = createNaturalProgressItems(layout, score, 18);
    expect(items).toHaveLength(8);
    expect(items[0]).toMatchObject({ startBeat: 0, endBeat: 1 });
    expect(items[4]).toMatchObject({ startBeat: 4, endBeat: 5 });
    expect(items[7]).toMatchObject({ startBeat: 7, endBeat: 8 });
  });

  it('有歌词的自然谱行补足进度条与歌词的间距，无歌词时保持布局不变', () => {
    const layout = createLayout(scoreWithLyrics, { width: 900, noteFontSize: 24, layoutMode: 'natural' });
    const spaced = spaceNaturalNoteProgressLayout(layout, 24);
    for (const line of spaced.lines) {
      const lyrics = [...line.measures, ...(line.secondaryMeasures ?? [])]
        .flatMap(measure => measure.lyrics ?? []).filter(lyric => !lyric.isPlaceholder);
      if (lyrics.length === 0) continue;
      const minLyricTop = Math.min(...lyrics.map(lyric => lyric.y - 24 * 0.85 * 0.95));
      const items = createNaturalProgressItems({ ...layout, lines: [line] }, scoreWithLyrics, 24);
      const maxBarBottom = Math.max(...items.map(item => item.top + item.height), -Infinity);
      if (Number.isFinite(maxBarBottom)) {
        expect(minLyricTop).toBeGreaterThanOrEqual(maxBarBottom + 1.5);
      }
    }
    expect(spaced.height).toBeGreaterThanOrEqual(layout.height);

    const plainLayout = createLayout(scoreWithoutLyrics, { width: 800, noteFontSize: 24, layoutMode: 'natural' });
    expect(spaceNaturalNoteProgressLayout(plainLayout, 24)).toBe(plainLayout);
  });
});

describe('ScoreView 自然排版接入进度条', () => {
  it('仅在开启 showNoteProgress 的自然排版渲染进度条轨道与填充，初始全部隐藏', () => {
    const layoutProps = {
      score: scoreWithoutLyrics,
      currentNoteIndex: -1,
      width: 800,
      noteFontSize: 24,
      layoutMode: 'natural' as const,
      readPlaybackPosition: () => null,
    };
    const withProgress = renderToStaticMarkup(<ScoreView {...layoutProps} showNoteProgress />);
    expect(withProgress).toContain('class="score-note-progress"');
    expect(withProgress).not.toContain('data-palette');
    expect(withProgress).not.toContain('score-note-progress__pulse');
    expect(withProgress).not.toContain('score-note-progress__handoff');
    expect(withProgress).not.toContain('linearGradient');
    expect((withProgress.match(/score-note-progress__bar/g) ?? []).length).toBe(10);
    expect((withProgress.match(/score-note-progress__border/g) ?? []).length).toBe(10);
    expect((withProgress.match(/score-note-progress__track/g) ?? []).length).toBe(10);
    expect((withProgress.match(/score-note-progress__fill/g) ?? []).length).toBe(10);
    expect((withProgress.match(/data-note-progress-index=/g) ?? []).length).toBe(10);
    expect(withProgress).not.toContain('data-visible="true"');

    const withoutProgress = renderToStaticMarkup(<ScoreView {...layoutProps} />);
    expect(withoutProgress).not.toContain('score-note-progress');
  });

  it('合并进度框开启时替代原蓝色高亮框，并把当前小节背景保留在进度框下方', () => {
    const props = {
      score: scoreWithoutLyrics,
      currentNoteIndex: 0,
      width: 800,
      noteFontSize: 24,
      layoutMode: 'natural' as const,
      readPlaybackPosition: () => null,
    };
    const base = renderToStaticMarkup(<ScoreView {...props} />);
    expect(base).toContain('fill="var(--hh-note-active)"');
    const merged = renderToStaticMarkup(<ScoreView {...props} showNoteProgress />);
    expect(merged).not.toContain('fill="var(--hh-note-active)"');
    expect(merged).toContain('score-note-progress__bar');
    expect((merged.match(/data-current-measure="1"/g) ?? []).length).toBe(1);
  });

  it('歌词在开启进度条时自动下移，关闭时保持原位置', () => {
    const props = {
      score: scoreWithLyrics,
      currentNoteIndex: -1,
      width: 900,
      noteFontSize: 24,
      layoutMode: 'natural' as const,
      readPlaybackPosition: () => null,
    };
    const base = renderToStaticMarkup(<ScoreView {...props} />);
    const withProgress = renderToStaticMarkup(<ScoreView {...props} showNoteProgress />);
    const firstLyricY = (html: string) => {
      const match = /<text[^>]*y="([\d.]+)"[^>]*>春<\/text>/.exec(html);
      return match ? Number(match[1]) : NaN;
    };
    expect(firstLyricY(withProgress)).toBeGreaterThan(firstLyricY(base));
  });

  it('时值排版即使传入 showNoteProgress 也不渲染自然音符进度条', () => {
    const html = renderToStaticMarkup(
      <ScoreView score={scoreWithoutLyrics} currentNoteIndex={-1} width={800} noteFontSize={24}
        layoutMode="time" readPlaybackPosition={() => null} showNoteProgress />,
    );
    expect(html).not.toContain('score-note-progress');
  });
});
