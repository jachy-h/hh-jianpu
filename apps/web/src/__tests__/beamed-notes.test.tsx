import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import BeamedNotes from '../components/MusicSymbol/BeamedNotes';
import BeamedNotesFallback from '../components/MusicSymbol/BeamedNotesFallback';
import {
  BEAMED_NOTES_DEFAULT_SPACING,
  BEAM_THICKNESS,
  createBeamedNotesLayout,
  getBeamedNotesLabel,
} from '../components/MusicSymbol/beamed-notes';

describe('createBeamedNotesLayout', () => {
  it('两个八分音符生成一条主符杠和两根符干', () => {
    const layout = createBeamedNotesLayout(['eighth', 'eighth']);

    expect(layout.noteOrigins).toEqual([0, BEAMED_NOTES_DEFAULT_SPACING]);
    expect(layout.stems).toHaveLength(2);
    expect(layout.beams).toHaveLength(1);
    expect(layout.beams[0].height).toBe(BEAM_THICKNESS);
  });

  it('十六分音符生成两条符杠，三十二分音符生成三条', () => {
    expect(createBeamedNotesLayout(['sixteenth', 'sixteenth']).beams).toHaveLength(2);
    expect(createBeamedNotesLayout(['thirtySecond', 'thirtySecond']).beams).toHaveLength(3);
  });

  it('次级符杠按连续区间生成，单音符区间绘制为朝向组内的短符杠', () => {
    const layout = createBeamedNotesLayout(['sixteenth', 'eighth', 'sixteenth']);
    const secondaryBeams = layout.beams.filter(beam => beam.y > -3.75);

    expect(layout.beams).toHaveLength(3);
    expect(secondaryBeams).toHaveLength(2);
    expect(secondaryBeams[0].x).toBeCloseTo(1.06);
    expect(secondaryBeams[0].width).toBeCloseTo(1.22);
    expect(secondaryBeams[1].x).toBeCloseTo(6.36);
    expect(secondaryBeams[1].width).toBeCloseTo(1.22);
  });

  it('混合时值中连续的十六分音符共享一条次级符杠', () => {
    const layout = createBeamedNotesLayout(['eighth', 'sixteenth', 'sixteenth']);
    const secondaryBeam = layout.beams.find(beam => beam.y > -3.75);

    expect(layout.beams).toHaveLength(2);
    expect(secondaryBeam?.width).toBeCloseTo(
      layout.noteOrigins[2] - layout.noteOrigins[1] + 0.12,
    );
  });

  it('非法或过小的间距回退到默认值，合法间距原样使用', () => {
    expect(createBeamedNotesLayout(['eighth', 'eighth'], 1).noteOrigins[1]).toBe(3.2);
    expect(createBeamedNotesLayout(['eighth', 'eighth'], Number.NaN).noteOrigins[1]).toBe(3.2);
    expect(createBeamedNotesLayout(['eighth', 'eighth'], 4).noteOrigins[1]).toBe(4);
  });

  it('音符越多 viewBox 越宽，高度保持一致', () => {
    const pair = createBeamedNotesLayout(['eighth', 'eighth']);
    const quartet = createBeamedNotesLayout(['eighth', 'eighth', 'eighth', 'eighth']);

    expect(quartet.width).toBeGreaterThan(pair.width);
    expect(quartet.height).toBe(pair.height);
  });

  it('为连音符生成可读的无障碍标签', () => {
    expect(getBeamedNotesLabel(['eighth', 'eighth'])).toBe('连音符：八分音符 × 2');
    expect(getBeamedNotesLabel(['eighth', 'sixteenth'])).toBe('连音符：八分音符 + 十六分音符');
    expect(getBeamedNotesLabel([])).toBe('连音符');
  });
});

describe('BeamedNotes 渲染', () => {
  it('渲染每个符头的 SMuFL noteheadBlack 字形，并带无障碍标签', () => {
    const html = renderToStaticMarkup(<BeamedNotes notes={['eighth', 'eighth']} />);

    expect((html.match(/\uE0A4/g) ?? [])).toHaveLength(2);
    expect(html).toContain('aria-label="连音符：八分音符 × 2"');
    expect(html).toContain('role="img"');
    expect(html).toContain('class="beamed-notes"');
  });

  it('支持尺寸、颜色、间距和附加类名', () => {
    const html = renderToStaticMarkup(
      <BeamedNotes
        notes={['sixteenth', 'sixteenth']}
        size={48}
        color="tomato"
        spacing={4}
        className="custom-group"
      />,
    );

    expect(html).toContain('height:48px');
    expect(html).toContain('width:calc(48px *');
    expect(html).toContain('color:tomato');
    expect(html).toContain('class="beamed-notes custom-group"');
  });

  it('少于两个音符时不渲染', () => {
    expect(renderToStaticMarkup(<BeamedNotes notes={['eighth']} />)).toBe('');
    expect(renderToStaticMarkup(<BeamedNotes notes={[]} />)).toBe('');
  });
});

describe('BeamedNotes 的字体降级图形', () => {
  it('为每个符头绘制椭圆，并保留符干与符杠', () => {
    const layout = createBeamedNotesLayout(['eighth', 'eighth']);
    const html = renderToStaticMarkup(<BeamedNotesFallback layout={layout} />);

    expect((html.match(/<ellipse/g) ?? [])).toHaveLength(2);
    expect((html.match(/<rect/g) ?? [])).toHaveLength(3);
  });
});
