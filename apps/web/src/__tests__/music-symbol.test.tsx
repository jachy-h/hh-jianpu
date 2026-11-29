import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import MusicSymbol from '../components/MusicSymbol/MusicSymbol';
import MusicSymbolFallback from '../components/MusicSymbol/MusicSymbolFallback';
import { getMusicSymbolGlyph, MUSIC_SYMBOL_GLYPHS } from '../components/MusicSymbol/glyphs';
import { getBravuraFontStatus, loadBravuraFont } from '../components/MusicSymbol/bravura';
import type { MusicSymbolType } from '../components/MusicSymbol/types';

const TYPES: readonly MusicSymbolType[] = [
  'whole',
  'half',
  'quarter',
  'eighth',
  'sixteenth',
  'thirtySecond',
];

describe('MusicSymbol 的 SMuFL 字形映射', () => {
  it('六种音符分别对应 Bravura 的预组合 SMuFL 字形', () => {
    expect(MUSIC_SYMBOL_GLYPHS).toEqual({
      whole: { codepoint: 0xE1D2, smuflName: 'noteWhole', label: '全音符' },
      half: { codepoint: 0xE1D3, smuflName: 'noteHalfUp', label: '二分音符' },
      quarter: { codepoint: 0xE1D5, smuflName: 'noteQuarterUp', label: '四分音符' },
      eighth: { codepoint: 0xE1D7, smuflName: 'note8thUp', label: '八分音符' },
      sixteenth: { codepoint: 0xE1D9, smuflName: 'note16thUp', label: '十六分音符' },
      thirtySecond: { codepoint: 0xE1DB, smuflName: 'note32ndUp', label: '三十二分音符' },
    });
  });

  it('每个类型都有唯一的字形编码', () => {
    const codepoints = TYPES.map(type => getMusicSymbolGlyph(type).codepoint);
    expect(new Set(codepoints).size).toBe(TYPES.length);
  });
});

describe('MusicSymbol 渲染', () => {
  it.each(TYPES)('为 %s 渲染对应的 SMuFL 字符与可访问名称', (type) => {
    const glyph = getMusicSymbolGlyph(type);
    const html = renderToStaticMarkup(<MusicSymbol type={type} />);

    expect(html).toContain(String.fromCodePoint(glyph.codepoint));
    expect(html).toContain(`aria-label="${glyph.label}"`);
    expect(html).toContain('role="img"');
    expect(html).toContain('class="music-symbol"');
  });

  it('默认尺寸为 1.5em，并继承当前文本颜色', () => {
    const html = renderToStaticMarkup(<MusicSymbol type="quarter" />);

    expect(html).toContain('height:1.5em');
    expect(html).not.toContain('color:');
  });

  it('数字尺寸按 px 处理，字符串尺寸原样输出', () => {
    const numeric = renderToStaticMarkup(<MusicSymbol type="eighth" size={48} />);
    const string = renderToStaticMarkup(<MusicSymbol type="sixteenth" size="3rem" />);

    expect(numeric).toContain('height:48px');
    expect(string).toContain('height:3rem');
  });

  it('支持自定义颜色和类名，且不覆盖基础类名', () => {
    const html = renderToStaticMarkup(
      <MusicSymbol type="quarter" color="tomato" className="custom-note" />,
    );

    expect(html).toContain('color:tomato');
    expect(html).toContain('class="music-symbol custom-note"');
  });

  it('非法数字尺寸回退到默认尺寸', () => {
    const html = renderToStaticMarkup(<MusicSymbol type="quarter" size={0} />);

    expect(html).toContain('height:1.5em');
  });

  it('没有 Font Loading API 时不会误判为字体加载失败', async () => {
    await loadBravuraFont();

    expect(getBravuraFontStatus()).toBe('ready');
  });
});

describe('MusicSymbol 的字体降级图形', () => {
  it('全音符使用空心椭圆，不绘制符干', () => {
    const html = renderToStaticMarkup(<MusicSymbolFallback type="whole" />);

    expect(html).toContain('<ellipse');
    expect(html).toContain('fill="none"');
    expect(html).not.toContain('<rect');
  });

  it('八分音符包含符干和一条符尾', () => {
    const html = renderToStaticMarkup(<MusicSymbolFallback type="eighth" />);

    expect(html.match(/<rect/g)).toHaveLength(1);
    expect(html.match(/<path/g)).toHaveLength(1);
  });

  it.each([
    ['sixteenth', 2],
    ['thirtySecond', 3],
  ] as const)('%s 包含 %i 条符尾', (type, flagCount) => {
    const html = renderToStaticMarkup(<MusicSymbolFallback type={type} />);

    expect(html.match(/<path/g)).toHaveLength(flagCount);
  });
});
