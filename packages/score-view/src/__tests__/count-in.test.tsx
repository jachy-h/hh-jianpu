import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { createLayout, parse } from '@hh-jianpu/core';
import ScoreView from '../ScoreView.js';

const score = parse('---\n拍号：4/4\n---\n1 2 3 4 | 5 6 7 1 |').score!;

const render = (countInTotal?: number, countInRemaining?: number): string =>
  renderToStaticMarkup(
    <ScoreView
      score={score}
      currentNoteIndex={-1}
      width={640}
      noteFontSize={18}
      countInTotal={countInTotal}
      countInRemaining={countInRemaining}
    />,
  );

describe('预备拍提示', () => {
  it('在第一个音符左侧渲染剩余拍数和倒计时动画', () => {
    const html = render(4, 3);
    expect(html).toContain('class="score-count-in"');
    expect(html).toContain('data-count-in="3"');
    expect(html).toContain('aria-label="预备拍，还剩 3 拍"');
    expect(html).toContain('score-count-in__pulse');
    expect(html).toContain('score-count-in__beat');
    expect(html).toContain('>3</text>');

    const layout = createLayout(score, { width: 640, noteFontSize: 18 });
    const firstNote = layout.allNotes.find(position => position.note.type === 'note')!;
    const match = html.match(/class="score-count-in"[^>]*transform="translate\(([\d.]+) ([\d.]+)\)"/);
    expect(match).not.toBeNull();
    expect(Number(match![1])).toBeLessThan(firstNote.x);
    expect(Number(match![2])).toBe(firstNote.y);
  });

  it('开头是休止符时，仍定位在该 0 左侧', () => {
    const restFirstScore = parse('---\n拍号：4/4\n---\n0 1 2 3 |').score!;
    const html = renderToStaticMarkup(
      <ScoreView score={restFirstScore} currentNoteIndex={-1} width={640} noteFontSize={18} countInTotal={4} countInRemaining={1} />,
    );
    const layout = createLayout(restFirstScore, { width: 640, noteFontSize: 18 });
    const firstRest = layout.allNotes[0];
    expect(firstRest.note.type).toBe('rest');
    const match = html.match(/class="score-count-in"[^>]*transform="translate\(([\d.]+) ([\d.]+)\)"/);
    expect(match).not.toBeNull();
    expect(Number(match![1])).toBeLessThan(firstRest.x);
    expect(Number(match![2])).toBe(firstRest.y);
  });

  it.each([18, 24, 30, 36])('字号 %ipx 下小球外缘不覆盖开头的 0', (noteFontSize) => {
    const restFirstScore = parse('---\n拍号：4/4\n---\n0 1 2 3 |').score!;
    const html = renderToStaticMarkup(
      <ScoreView score={restFirstScore} currentNoteIndex={-1} width={640} noteFontSize={noteFontSize} countInTotal={4} countInRemaining={1} />,
    );
    const layout = createLayout(restFirstScore, { width: 640, noteFontSize });
    const firstRest = layout.allNotes[0];
    const match = html.match(/class="score-count-in"[^>]*transform="translate\(([\d.]+) ([\d.]+)\)"/);
    expect(match).not.toBeNull();
    const radius = Math.max(7, Math.min(10, noteFontSize * 0.42));
    const ballRightEdge = Number(match![1]) + radius + 2;
    const glyphLeftEdge = firstRest.x - noteFontSize * 0.3;
    expect(ballRightEdge).toBeLessThanOrEqual(glyphLeftEdge - 2);
  });

  it('未处于预备拍或剩余拍数为 0 时不渲染', () => {
    expect(render()).not.toContain('score-count-in');
    expect(render(4, 0)).not.toContain('score-count-in');
    expect(render(0, 2)).not.toContain('score-count-in');
  });
});
