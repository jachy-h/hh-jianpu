import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { DiziDiagram } from '../components/InstrumentFollow/DiziDiagram';
import { getFollowTuning } from '../utils/followInstruments';
import { followNotation } from '../utils/instrumentFollow';

const tuning = getFollowTuning('dizi-small-g');

describe('笛子指法图', () => {
  it('空闲时显示 6 个孔位、图例与按音区排列的预览按钮', () => {
    const html = renderToStaticMarkup(<DiziDiagram tuning={tuning} note={null} playing={false} busy={false} />);
    expect((html.match(/data-dizi-hole="/g) ?? [])).toHaveLength(6);
    expect(html).toContain('六孔小G调笛子');
    expect(html).toContain('筒音作 5（D4）· 1=G');
    expect(html).toContain('大G调低音笛（七孔）暂未收录');
    expect(html).toContain('单独查看指法 · 1=G');
    expect(html).toContain('试听为合成音。');
    expect(html).toContain('低音');
    expect(html).toContain('中音');
    expect(html).toContain('高音');
    expect((html.match(/aria-pressed="true"/g) ?? [])).toHaveLength(1);
  });

  it('跟随时标出半开孔、叉口与超吹音区', () => {
    const half = renderToStaticMarkup(
      <DiziDiagram tuning={tuning} note={{ midi: 70, notation: followNotation(70, 'G') }} playing busy />,
    );
    expect(half).toContain('data-dizi-hole="5" data-hole-state="half"');
    expect(half).toContain('dizi-half-fill');
    expect(half).toContain('半开 5 孔');
    expect(half).toContain('基础音区');
    expect(half).not.toContain('单独查看指法');

    const over = renderToStaticMarkup(
      <DiziDiagram tuning={tuning} note={{ midi: 74, notation: followNotation(74, 'G') }} playing busy />,
    );
    expect(over).toContain('超吹音区');
    expect(over).toContain('六孔全按');
  });

  it('休止时不显示指法提示', () => {
    const html = renderToStaticMarkup(<DiziDiagram tuning={tuning} note={null} playing busy />);
    expect(html).toContain('休止或无发声音符');
  });
});
