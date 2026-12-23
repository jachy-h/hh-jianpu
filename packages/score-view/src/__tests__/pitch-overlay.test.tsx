import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { createLayout, parse, timeXAt } from '@hh-jianpu/core';
import ScoreView from '../ScoreView.js';
import { describePitchDeviation } from '../pitch-deviation.js';
import { pitchDeviationTier, pitchTierColor } from '../pitch-tier.js';
import { PitchOverlay, type PitchOverlaySnapshot, type PitchOverlaySource } from '../pitch-overlay.js';

const sourceOf = (snapshot: PitchOverlaySnapshot): PitchOverlaySource => ({
  subscribe: () => () => undefined,
  getSnapshot: () => snapshot,
});

const samples = [
  { t: 0, m: 60, b: 0, n: 0 },
  { t: 0.1, m: 61, b: 1, n: 1 },
  { t: 0.2, m: 62, b: 2, n: 2 },
  { t: 0.3, m: 64, b: 3, n: 3 },
];

/** 目标音高 1=C：1/2/3 = 60/62/64。构造准确、轻微偏高、明显偏低三类采样。 */
const tieredSamples = [
  { t: 0, m: 60, b: 0, n: 0 },
  { t: 0.1, m: 62.35, b: 1, n: 1 },
  { t: 0.2, m: 63.1, b: 2, n: 2 },
];

const continuousSamples = [
  { t: 0, m: 60.3, b: 0, n: 0 },
  { t: 0.1, m: 60.4, b: 0, n: 0 },
  { t: 0.2, m: 60.7, b: 0, n: 0 },
];

function shapeD(html: string, tier: string, role: 'area' | 'contour'): string | null {
  const match = new RegExp(`data-pitch-role="${role}"[^>]*data-pitch-tier="${tier}"[^>]*d="([^"]+)"`).exec(html);
  return match?.[1] ?? null;
}

function firstSegment(d: string): { x1: number; y1: number; x2: number; y2: number } {
  const match = /M ([\d.-]+) ([\d.-]+) L ([\d.-]+) ([\d.-]+)/.exec(d);
  if (!match) throw new Error(`未找到线段：${d}`);
  return {
    x1: Number(match[1]),
    y1: Number(match[2]),
    x2: Number(match[3]),
    y2: Number(match[4]),
  };
}

function renderOverlay(snapshot: PitchOverlaySnapshot, scoreSource = 'Q 1 2 3 4 | 5 6 7 1 |'): string {
  const score = parse(scoreSource).score!;
  return renderToStaticMarkup(
    <ScoreView score={score} currentNoteIndex={-1} width={600} pitchOverlay={sourceOf(snapshot)} />,
  );
}

describe('谱面音高叠加层', () => {
  it('弹性排版的正确音高线延伸到末音时间终点', () => {
    const score = parse('Q 1/ 2/// 3//. 4 5 6 |').score!;
    const layout = createLayout(score, { layoutMode: 'time', timeSpacing: 'elastic', noteFontSize: 24 });
    const measure = layout.lines[0].measures[0];
    const time = measure.timeGeometry!;
    const html = renderToStaticMarkup(<PitchOverlay score={score} layout={layout} noteFontSize={24}
      source={sourceOf({ active: true, samples: [], revealTime: null })} />);
    const path = /<path d="([^"]+)"[^>]*stroke="var\(--hh-success-text\)"/.exec(html)?.[1];
    const endX = Number(/L ([\d.]+) [\d.]+$/.exec(path ?? '')?.[1]);
    expect(endX).toBeCloseTo(timeXAt(time, time.endBeat), 1);
    expect(endX).toBeGreaterThan(measure.x + measure.width);
  });

  it('保留加粗的绿色虚线目标音高，并用半透明色带显示分级偏差', () => {
    const html = renderOverlay({ active: true, samples: tieredSamples, revealTime: null });
    expect(html).toContain('var(--hh-success-text)');
    expect(html).toContain('stroke-width="3" stroke-dasharray="7 6"');
    expect(html).not.toContain('var(--hh-link)');
    expect(html.match(/data-pitch-role="area"/g)).toHaveLength(3);
    expect(html.match(/data-pitch-role="contour"/g)).toHaveLength(3);
    expect(html).toContain('fill-opacity="0.24"');
    expect(html).toContain('fill-opacity="0.16"');
    expect(html).toContain('opacity="0.55"');
    expect(shapeD(html, 'accurate', 'area')).toBeTruthy();
    expect(shapeD(html, 'slight', 'area')).toBeTruthy();
    expect(shapeD(html, 'off', 'area')).toBeTruthy();
    expect(html).toContain('data-pitch-role="area" data-pitch-tier="slight"');
    expect(html).toContain('fill="var(--hh-warning-text)"');
    expect(html).toContain('fill="var(--hh-error-text)"');
  });

  it('半透明区域与轮廓在目标基线上方表示偏高、下方表示偏低', () => {
    const html = renderOverlay({ active: true, samples: tieredSamples, revealTime: null });
    const accurateContour = firstSegment(shapeD(html, 'accurate', 'contour')!);
    const slightArea = firstSegment(shapeD(html, 'slight', 'area')!);
    const slightContour = firstSegment(shapeD(html, 'slight', 'contour')!);
    const offArea = firstSegment(shapeD(html, 'off', 'area')!);
    const offContour = firstSegment(shapeD(html, 'off', 'contour')!);

    // 准确区：基线附近的小圆点，竖向长度固定为 2。
    expect(accurateContour.x1).toBe(accurateContour.x2);
    expect(accurateContour.y2 - accurateContour.y1).toBeCloseTo(2);

    // 偏高：实测点纵坐标小于目标基线（屏幕上方）。
    expect(slightArea.x1).toBe(slightArea.x2);
    expect(slightArea.y2).toBeLessThan(slightArea.y1);
    expect(slightContour.y2).toBeLessThan(slightContour.y1);

    // 偏低：实测点纵坐标大于目标基线（屏幕下方）。
    expect(offArea.x1).toBe(offArea.x2);
    expect(offArea.y2).toBeGreaterThan(offArea.y1);
    expect(offContour.y2).toBeGreaterThan(offContour.y1);
  });

  it('同一音符内连续采样形成连续色带，并在偏差分档处切分', () => {
    const html = renderOverlay({ active: true, samples: continuousSamples, revealTime: null }, 'Q 1 2 3 4 |');
    const slightArea = shapeD(html, 'slight', 'area')!;
    const slightContour = shapeD(html, 'slight', 'contour')!;
    const offArea = shapeD(html, 'off', 'area')!;
    expect(shapeD(html, 'accurate', 'area')).toBeNull();
    expect((slightArea.match(/ L /g) ?? []).length).toBeGreaterThanOrEqual(4);
    expect((slightContour.match(/ L /g) ?? []).length).toBeGreaterThanOrEqual(2);
    expect((offArea.match(/ L /g) ?? []).length).toBeGreaterThanOrEqual(2);
    expect(slightArea.endsWith(' Z')).toBe(true);
    expect(offArea.endsWith(' Z')).toBe(true);
  });

  it('偏差分级按 ±25 音分与 ±50 音分分档并映射主题色', () => {
    expect(pitchDeviationTier(0)).toBe('accurate');
    expect(pitchDeviationTier(0.25)).toBe('accurate');
    expect(pitchDeviationTier(-0.25)).toBe('accurate');
    expect(pitchDeviationTier(0.26)).toBe('slight');
    expect(pitchDeviationTier(-0.5)).toBe('slight');
    expect(pitchDeviationTier(0.51)).toBe('off');
    expect(pitchDeviationTier(-2)).toBe('off');
    expect(pitchTierColor('accurate')).toBe('var(--hh-success-text)');
    expect(pitchTierColor('slight')).toBe('var(--hh-warning-text)');
    expect(pitchTierColor('off')).toBe('var(--hh-error-text)');
  });

  it('仅当前小节有淡蓝底，当前音符有独立轮廓和状态', () => {
    const score = parse('Q 1 2 3 4 | 5 6 7 1 ||').score!;
    const html = renderToStaticMarkup(<ScoreView score={score} currentNoteIndex={5} width={600} />);
    expect(html.match(/data-current-measure=/g)).toHaveLength(1);
    expect(html).toContain('data-current-measure="2"');
    expect(html).toContain('aria-current="true"');
    expect(html).toContain('fill="var(--hh-note-active)" stroke="var(--hh-note-outline)"');
  });

  it('录音调号覆盖时按录音调号绘制正确音高', () => {
    const score = parse('Q 1 2 3 4 | 5 6 7 1 |').score!;
    const render = (key?: 'G') => renderToStaticMarkup(
      <ScoreView score={score} currentNoteIndex={-1} width={600}
        pitchOverlay={sourceOf({ active: true, samples, revealTime: null, ...(key ? { key } : {}) })} />,
    );
    expect(render('G')).not.toBe(render());
  });

  it('偏差提示用音分和音程描述音准', () => {
    expect(describePitchDeviation(0)).toEqual({ cents: 0, value: '偏差 0 音分', hint: '音准良好（±10 音分内）' });
    expect(describePitchDeviation(0.2)).toEqual({ cents: 20, value: '偏高 20 音分', hint: '音准尚可（±25 音分内）' });
    expect(describePitchDeviation(0.4)).toEqual({ cents: 40, value: '偏高 40 音分', hint: '轻微偏差（未超过四分之一音）' });
    expect(describePitchDeviation(2)).toEqual({ cents: 200, value: '偏高 2 个半音', hint: '高了大二度（200 音分）' });
    expect(describePitchDeviation(-12)).toEqual({ cents: -1200, value: '偏低 12 个半音', hint: '低了一个八度（1200 音分）' });
  });

  it('试听进度未到达时不画超出的半透明区域', () => {
    const html = renderOverlay({ active: true, samples: tieredSamples, revealTime: -1 });
    expect(html).toContain('var(--hh-success-text)');
    expect(html).not.toContain('data-pitch-tier');
    expect(html).not.toContain('data-pitch-role');
  });

  it('没有激活的录音时不渲染叠加层', () => {
    const html = renderOverlay({ active: false, samples, revealTime: null });
    expect(html).not.toContain('var(--hh-success-text)');
    expect(html).not.toContain('data-pitch-tier');
    expect(html).not.toContain('data-pitch-role');
  });

  it('双声部曲谱暂不渲染音高线', () => {
    const score = parse('Q[upper] 1 2 3 4 |\nQ[lower] 1 - - - |').score!;
    const html = renderToStaticMarkup(
      <ScoreView score={score} currentNoteIndex={-1} width={600}
        pitchOverlay={sourceOf({ active: true, samples, revealTime: null })} />,
    );
    expect(html).not.toContain('var(--hh-success-text)');
    expect(html).not.toContain('data-pitch-tier');
    expect(html).not.toContain('data-pitch-role');
  });
});
