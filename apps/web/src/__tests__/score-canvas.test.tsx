import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { parse } from '@hh-jianpu/core';
import { RUNNING_CAT_BOTTOM_SPACE } from '@hh-jianpu/score-view';
import ScoreView from '../components/ScoreView/ScoreView';
import { LAYOUT_OPTIONS } from '../features/time-score/layoutOptions';
import { TimeScoreView } from '../features/time-score/TimeScoreView';

const svgHeight = (html: string): number => {
  const match = /<svg width="[\d.]+" height="([\d.]+)"/.exec(html);
  return match ? Number(match[1]) : NaN;
};

describe('时值排版播放小猫画布', () => {
  it('有时值播放位置时为最后一行的猫预留底部空间', () => {
    const score = parse('Q 1 2 3 4 |\nQ 5 6 7 1 |').score!;
    const withoutCursor = renderToStaticMarkup(
      <ScoreView score={score} currentNoteIndex={-1} width={800} noteFontSize={18} layoutMode="time" />,
    );
    const withCursor = renderToStaticMarkup(
      <ScoreView
        score={score}
        currentNoteIndex={-1}
        width={800}
        noteFontSize={18}
        layoutMode="time"
        readPlaybackPosition={() => null}
      />,
    );
    expect(svgHeight(withCursor) - svgHeight(withoutCursor)).toBe(RUNNING_CAT_BOTTOM_SPACE);
  });

  it('唱名和节奏线在时值模式独立显示，小球模式使用节奏线的留白', () => {
    const score = parse('Q 1 2 3 4 |').score!;
    const render = (solfege: boolean, rhythm: boolean, layoutMode: 'time' | 'natural' = 'time', showDefaultTimeCursor = true) => renderToStaticMarkup(
      <TimeScoreView score={score} currentNoteIndex={-1} width={800} layoutMode={layoutMode}
        readPlaybackPosition={() => null} showDefaultTimeCursor={showDefaultTimeCursor} annotations={{ solfege, rhythm }} />,
    );
    const plain = render(false, false);
    const labels = render(true, false);
    const rhythm = render(false, true);
    expect(labels).toContain('class="solfege-syllable"');
    expect(labels).not.toContain('class="solfege-rhythm"');
    expect(rhythm).toContain('class="solfege-rhythm"');
    expect(rhythm).not.toContain('class="solfege-syllable"');
    expect(svgHeight(rhythm) - svgHeight(plain)).toBe(39);
    expect(svgHeight(rhythm) - svgHeight(render(false, true, 'time', false))).toBe(RUNNING_CAT_BOTTOM_SPACE);
    expect(render(true, true, 'natural')).not.toContain('class="solfege-annotations"');
  });

  it('正式简谱只提供一个时值排版选项，启用紧凑布局并支持唱名和节奏线', () => {
    const score = parse('Q 1/// 2//. 3. 4 5 | 1 2 3 4 |').score!;
    expect(LAYOUT_OPTIONS.map(({ label }) => label)).toEqual(['自然排版', '小节对齐', '时值排版']);
    const shared = { score, currentNoteIndex: -1, width: 390, layoutMode: 'time', noteFontSize: 24 } as const;
    const plain = renderToStaticMarkup(<TimeScoreView {...shared} />);
    const annotated = renderToStaticMarkup(
      <TimeScoreView {...shared} annotations={{ solfege: true, rhythm: true }} />,
    );
    const sharedLayout = renderToStaticMarkup(<ScoreView {...shared} />);
    const svgWidth = (html: string) => Number(/<svg width="([\d.]+)"/.exec(html)?.[1]);
    expect(annotated).toContain('class="solfege-syllable"');
    expect(annotated).toContain('class="solfege-rhythm"');
    expect(svgWidth(plain)).toBeLessThan(svgWidth(sharedLayout));
    expect(svgWidth(annotated)).toBeLessThan(svgWidth(sharedLayout));
  });

  it('圆滑线内的高低音和同一行其他小节共用唱名基线，密集时保持单行', () => {
    const score = parse("Q (5 6 1' 2') | 3 2 1 6, ||").score!;
    const html = renderToStaticMarkup(
      <TimeScoreView score={score} currentNoteIndex={-1} width={1000} layoutMode="time" noteFontSize={18}
        annotations={{ solfege: true, rhythm: false }} />,
    );
    const ys = Array.from(html.matchAll(/<text [^>]* y="([^"]+)"[^>]*class="solfege-syllable"/g), match => Number(match[1]));
    expect(ys).toHaveLength(8);
    expect(new Set(ys).size).toBe(1);
  });

  it('唱名相对数字上移 20 px，变拍号与唱名仍然错开', () => {
    const score = parse('Q (1 2 3 4) |\nQ @3/4@ 5 6 7 ||').score!;
    const html = renderToStaticMarkup(
      <TimeScoreView score={score} currentNoteIndex={-1} width={260} respectSourceLineBreaks layoutMode="time" noteFontSize={24}
        annotations={{ solfege: true, rhythm: false }} />,
    );
    const digitY = Number(/<text [^>]*y="([\d.]+)"[^>]*dominant-baseline="central"[^>]*>1<\/text>/.exec(html)?.[1]);
    const syllableY = Number(/<text [^>]*y="([\d.]+)"[^>]*class="solfege-syllable"[^>]*>do<\/text>/.exec(html)?.[1]);
    expect(digitY - syllableY).toBeCloseTo(24 * 0.36 + 3 + 20);
    const meterY = Number(/data-time-signature="true"[^>]* y="([\d.]+)"/.exec(html)?.[1]);
    const firstChangedSyllableY = Number(/<text [^>]*y="([\d.]+)"[^>]*class="solfege-syllable"[^>]*>sol<\/text>/.exec(html)?.[1]);
    expect(meterY - digitY).toBeGreaterThan(24);
    expect(firstChangedSyllableY - meterY).toBeGreaterThan(16);
  });

  it('节奏线的额外行间空间不改变录音音高曲线在谱行内的坐标', () => {
    const score = parse('Q 1 2 3 4 ||').score!;
    const pitchOverlay = {
      subscribe: () => () => undefined,
      getSnapshot: () => ({ active: true, samples: [], revealTime: null }),
    };
    const render = (rhythm: boolean) => renderToStaticMarkup(
      <TimeScoreView score={score} currentNoteIndex={-1} width={800} layoutMode="time"
        pitchOverlay={pitchOverlay} annotations={{ solfege: false, rhythm }} />,
    );
    const expectedPitchPath = /<path d="([^"]+)"[^>]*stroke="var\(--hh-success-text\)"/;
    const baseline = render(false).match(expectedPitchPath)?.[1];
    expect(baseline).toBeTruthy();
    expect(render(true).match(expectedPitchPath)?.[1]).toBe(baseline);
  });
});

it('民乐标记整组位于唱名上方，保留叠放顺序和顶部留白', () => {
  const score = parse("Q 5'/{推弓}{一指,10,-20,120,30}6/ 2 3 4 |").score!;
  const html = renderToStaticMarkup(
    <TimeScoreView score={score} currentNoteIndex={-1} width={800} layoutMode="time" noteFontSize={24}
      annotations={{ solfege: true, rhythm: false }} />,
  );
  const baseline = Number(/<text [^>]*y="([^"]+)"[^>]*class="solfege-syllable"[^>]*>sol<\/text>/.exec(html)?.[1]);
  const marks = Array.from(html.matchAll(/translate\([^ ]+ ([^)]+)\) rotate\([^)]+\)"[^>]*>(推弓|一指)<\/text>/g),
    match => Number(match[1]));
  expect(marks).toHaveLength(2);
  expect(marks[1]).toBeGreaterThan(0);
  expect(marks[1]).toBeLessThan(marks[0]);
  expect(marks[0]).toBeLessThan(baseline - 16);
});
