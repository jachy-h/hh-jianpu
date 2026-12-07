import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { parse } from '@hh-jianpu/core';
import ScoreView from '../ScoreView.js';
import { describePitchDeviation } from '../pitch-deviation.js';
import type { PitchOverlaySnapshot, PitchOverlaySource } from '../pitch-overlay.js';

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

describe('谱面音高叠加层', () => {
  it('同时绘制绿色的正确音高线和蓝色的演奏音高线', () => {
    const score = parse('Q 1 2 3 4 | 5 6 7 1 |').score!;
    const html = renderToStaticMarkup(
      <ScoreView score={score} currentNoteIndex={-1} width={600}
        pitchOverlay={sourceOf({ active: true, samples, revealTime: null })} />,
    );
    expect(html).toContain('#16A34A');
    expect(html).toContain('#2563EB');
    expect(html).toContain('stroke-width="1.8"');
    expect(html).toContain('stroke-width="2.2"');
  });

  it('偏差提示用音分和音程描述音准', () => {
    expect(describePitchDeviation(0)).toEqual({ cents: 0, value: '偏差 0 音分', hint: '音准良好（±10 音分内）' });
    expect(describePitchDeviation(0.2)).toEqual({ cents: 20, value: '偏高 20 音分', hint: '音准尚可（±25 音分内）' });
    expect(describePitchDeviation(0.4)).toEqual({ cents: 40, value: '偏高 40 音分', hint: '轻微偏差（未超过四分之一音）' });
    expect(describePitchDeviation(2)).toEqual({ cents: 200, value: '偏高 2 个半音', hint: '高了大二度（200 音分）' });
    expect(describePitchDeviation(-12)).toEqual({ cents: -1200, value: '偏低 12 个半音', hint: '低了一个八度（1200 音分）' });
  });

  it('试听进度未到达时不画超出的蓝色轨迹', () => {
    const score = parse('Q 1 2 3 4 | 5 6 7 1 |').score!;
    const html = renderToStaticMarkup(
      <ScoreView score={score} currentNoteIndex={-1} width={600}
        pitchOverlay={sourceOf({ active: true, samples, revealTime: -1 })} />,
    );
    expect(html).toContain('#16A34A');
    expect(html).not.toContain('#2563EB');
  });

  it('没有激活的录音时不渲染叠加层', () => {
    const score = parse('Q 1 2 3 4 | 5 6 7 1 |').score!;
    const html = renderToStaticMarkup(
      <ScoreView score={score} currentNoteIndex={-1} width={600}
        pitchOverlay={sourceOf({ active: false, samples, revealTime: null })} />,
    );
    expect(html).not.toContain('#16A34A');
    expect(html).not.toContain('#2563EB');
  });

  it('双声部曲谱暂不渲染音高线', () => {
    const score = parse('Q[upper] 1 2 3 4 |\nQ[lower] 1 - - - |').score!;
    const html = renderToStaticMarkup(
      <ScoreView score={score} currentNoteIndex={-1} width={600}
        pitchOverlay={sourceOf({ active: true, samples, revealTime: null })} />,
    );
    expect(html).not.toContain('#16A34A');
    expect(html).not.toContain('#2563EB');
  });
});
