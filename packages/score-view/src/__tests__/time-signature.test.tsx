import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { parse } from '@hh-jianpu/core';
import ScoreView from '../ScoreView.js';

const render = (source: string): string => {
  const score = parse(source).score!;
  return renderToStaticMarkup(<ScoreView score={score} currentNoteIndex={-1} width={640} />);
};

describe('谱面变拍号标记', () => {
  it('在变拍小节显示小号拍号', () => {
    const html = render('---\n拍号：4/4\n---\nQ 1 2 3 4 | @3/4@ 1 2 3 |');
    expect(html).toContain('data-time-signature="true"');
    expect(html).toContain('>3/4</text>');
  });

  it('没有变拍号时不显示标记', () => {
    const html = render('Q 1 2 3 4 | 5 6 7 1 |');
    expect(html).not.toContain('data-time-signature');
  });

  it('双声部只在主声部显示一次', () => {
    const html = render(`---
拍号：4/4
---
Q[upper] 1 2 3 4 | @3/4@ 1 2 3 |
Q[lower] 0 0 0 0 | @3/4@ 0 0 0 |`);
    expect(html.match(/data-time-signature="true"/g)).toHaveLength(1);
  });
});
