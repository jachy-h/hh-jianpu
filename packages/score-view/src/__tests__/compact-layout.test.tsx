import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { LAYOUT_PRESETS, parse } from '@hh-jianpu/core';
import ScoreView from '../ScoreView.js';

const score = parse('---\n标题：紧凑测试\n调号：C\n拍号：4/4\n速度：88\n---\nQ 1 2 3 4 |\nQ 5 6 7 1 |').score!;

describe('紧凑排版配置', () => {
  it('ScoreView 使用 lazy layoutConfig 收紧行距并保持标题与元信息行', () => {
    const base = renderToStaticMarkup(
      <ScoreView score={score} currentNoteIndex={-1} width={390} noteFontSize={22} />,
    );
    const compact = renderToStaticMarkup(
      <ScoreView
        score={score}
        currentNoteIndex={-1}
        width={390}
        noteFontSize={22}
        layoutConfig={{ tuning: LAYOUT_PRESETS.compact }}
      />,
    );
    const height = (html: string) => Number(/<svg width="[\d.]+" height="([\d.]+)"/.exec(html)?.[1]);
    expect(height(compact)).toBeLessThan(height(base));
    expect(compact).toContain(score.metadata.title);
    expect(compact).toContain('1=C');
    expect(compact).toContain('4/4');
    expect(compact).toContain('♩=');
  });

  it('接收布局回调属性时渲染保持稳定', () => {
    const onLayoutChange = vi.fn();
    expect(() => renderToStaticMarkup(
      <ScoreView
        score={score}
        currentNoteIndex={-1}
        width={390}
        noteFontSize={22}
        layoutConfig={{ tuning: LAYOUT_PRESETS.compact }}
        onLayoutChange={onLayoutChange}
      />,
    )).not.toThrow();
  });
});
