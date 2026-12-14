import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { parse } from '@hh-jianpu/core';
import { RUNNING_CAT_BOTTOM_SPACE } from '@hh-jianpu/score-view';
import ScoreView from '../components/ScoreView/ScoreView';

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
});
