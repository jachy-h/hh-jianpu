import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { createLayout, parse } from '@hh-jianpu/core';
import ScoreView from '../ScoreView.js';
import { createSlurSegments, createTieSegments } from '../slur-segments.js';

describe('同音连线显示', () => {
  it('同音组和单音延续在谱面渲染同音连线，不重复绘制圆滑线', () => {
    for (const source of ['Q (1 1) 2 3 |', 'Q 1 (1) 2 3 |']) {
      const score = parse(source).score!;
      const layout = createLayout(score, { width: 800 });
      expect(createSlurSegments(layout, 18)).toHaveLength(0);
      expect(createTieSegments(layout, 18)).toHaveLength(1);
      const html = renderToStaticMarkup(
        <ScoreView score={score} currentNoteIndex={-1} width={800} noteFontSize={18} />,
      );
      expect(html).toContain('data-connection="tie"');
      expect(html).not.toContain('data-connection="slur"');
    }
  });

  it('混合圆滑线仍保留上方圆滑线并单独绘制同音连线', () => {
    const score = parse('Q (2 1) (1) 2 |').score!;
    const html = renderToStaticMarkup(
      <ScoreView score={score} currentNoteIndex={-1} width={800} noteFontSize={18} />,
    );
    expect(html).toContain('data-connection="slur"');
    expect(html).toContain('data-connection="tie"');
  });
});
