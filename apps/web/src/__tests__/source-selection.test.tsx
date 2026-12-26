import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { parse } from '@hh-jianpu/core';
import ScoreView from '../../../../packages/score-view/src/ScoreView';

const source = "Q[upper] 3/5/ 7/1'/ 1' - ||\nQ[lower] 1 0 0 1 ||";
const score = parse(source).score!;
const renderSelection = (from: number, to: number) => renderToStaticMarkup(
  <ScoreView score={score} currentNoteIndex={-1} width={600} selectedSourceRange={{ from, to }} />,
);
const countSelected = (html: string) => Array.from(html.matchAll(/data-note-count="(\d+)"/g))
  .reduce((sum, match) => sum + Number(match[1]), 0);

describe('源码选区渲染', () => {
  it('精确区分相连的音符，光标和修饰符选区对应同一个音符', () => {
    const offset = source.indexOf('5/');
    expect(countSelected(renderSelection(offset, offset))).toBe(1);
    expect(countSelected(renderSelection(offset + 1, offset + 2))).toBe(1);
  });

  it('同一声部的小节连续选区只画一次，双声部分开绘制', () => {
    expect(renderSelection(0, source.length).match(/data-source-selected="true"/g)).toHaveLength(2);
    expect(renderSelection(source.indexOf('3/'), source.indexOf("1' -")).match(/data-source-selected="true"/g)).toHaveLength(1);
  });

  it('跨声部选区高亮每个对应音符，排除其他音符', () => {
    expect(countSelected(renderSelection(source.indexOf("1' -"), source.indexOf('0 0') + 1))).toBe(4);
  });

  it('元信息和声部标记不误选音符，完整选区包含所有音符', () => {
    expect(countSelected(renderSelection(0, 8))).toBe(0);
    expect(countSelected(renderSelection(0, source.length))).toBe(10);
  });
});
