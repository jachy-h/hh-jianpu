import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { beforeEach, describe, expect, it } from 'vitest';
import { ARTWORK_LABELS } from '../features/recording-result-lab/config';
import { GALLERY_SCRIM_STOPS, GALLERY_THEME, LEGACY_XIAO_THEME, buildScrimGradient } from '../components/Player/result-templates/posterTheme';
import { paintMoonlitPoster } from '../components/Player/result-templates/exportMoonlitResult';
import { MoonlitResult } from '../components/Player/result-templates/MoonlitResult';
import { recordingResultTemplates, resolveResultArtwork } from '../components/Player/result-templates';
import type { RecordingResultTemplateProps } from '../components/Player/result-templates/types';
import {
  XIAO_ARTWORKS, getXiaoArtworkById, pickRandomXiaoArtwork, presentationForXiaoArtwork,
  resetXiaoArtworkRotationForTests,
} from '../components/Player/result-templates/xiaoArtworks';

const props: RecordingResultTemplateProps = {
  title: '小星星',
  createdAt: new Date(2026, 11, 15).getTime(),
  score: {
    total: 92, pitchScore: 92, completeness: 1, grade: 'great', headline: 'GREAT', gradeLabel: '很棒', message: '练习示例',
    excellentPercent: 79, goodPercent: 16, wrongPercent: 5,
    excellentCount: 79, goodCount: 16, wrongCount: 5, evaluatedCount: 100,
    practicedNoteCount: 42, totalNoteCount: 42,
  },
  points: [68, 73, 70, 81, 78, 84, 83, 89, 86, 92].map((total, index) => {
    const pitchScore = index === 2 ? 100 : Math.min(100, total + 6);
    return { id: String(index), total, pitchScore, completeness: index === 2 ? 0.7 : total / pitchScore, partial: index === 2 };
  }),
  quote: ['同一小节，每次都不同。', 'No bar is ever played twice.'],
};

describe('结算页箫插画池', () => {
  beforeEach(() => resetXiaoArtworkRotationForTests());

  it('包含首批 8 张唯一且已编号的箫插画，并允许插画工坊继续追加', () => {
    expect(XIAO_ARTWORKS.length).toBeGreaterThanOrEqual(8);
    expect(new Set(XIAO_ARTWORKS.map(artwork => artwork.id)).size).toBe(XIAO_ARTWORKS.length);
    expect(XIAO_ARTWORKS.slice(0, 7).map(artwork => artwork.id)).toEqual([
      'xiao-01-ink', 'xiao-02-gongbi', 'xiao-03-watercolor', 'xiao-04-anime',
      'xiao-05-woodblock', 'xiao-06-impasto', 'xiao-07-dunhuang',
    ]);
    expect(XIAO_ARTWORKS[XIAO_ARTWORKS.length - 1].id).toBe('xiao-08-moonlit-roof');
    for (const artwork of XIAO_ARTWORKS) {
      expect(artwork.label.length).toBeGreaterThan(0);
      expect(artwork.source).toBeTruthy();
      expect(artwork.edgeColors).toHaveLength(2);
      for (const color of artwork.edgeColors) expect(color).toMatch(/^#[0-9a-f]{6}$/i);
      expect(ARTWORK_LABELS[artwork.id as keyof typeof ARTWORK_LABELS]).toContain(artwork.label);
    }
    expect(getXiaoArtworkById('xiao-04-anime')?.label).toBe('日系动画');
    expect(getXiaoArtworkById('missing')).toBeUndefined();
    for (const artwork of XIAO_ARTWORKS.slice(0, 7)) {
      expect(artwork.prompt).toBeTruthy();
    }
    expect(XIAO_ARTWORKS.find(artwork => artwork.id === 'xiao-08-moonlit-roof')?.prompt).toBeUndefined();
  });

  it('随机选择覆盖全部插画且避免连续重复同一张', () => {
    const picked = new Set<string>();
    for (let index = 0; index < XIAO_ARTWORKS.length; index += 1) {
      picked.add(pickRandomXiaoArtwork(() => index / XIAO_ARTWORKS.length).id);
    }
    expect(picked.size).toBe(XIAO_ARTWORKS.length);

    resetXiaoArtworkRotationForTests();
    let previous = pickRandomXiaoArtwork(() => 0.2).id;
    for (let index = 0; index < 24; index += 1) {
      const next = pickRandomXiaoArtwork(() => 0.2).id;
      expect(next).not.toBe(previous);
      previous = next;
    }
    expect(pickRandomXiaoArtwork(() => 0.999999).id).toBe('xiao-08-moonlit-roof');
    expect(pickRandomXiaoArtwork(() => Number.NaN).id).toBe('xiao-01-ink');
  });

  it('7 张新插画共用画廊主题，月下箫声保留原有浅底深字主题', () => {
    const catalogIds = new Set(XIAO_ARTWORKS.map(artwork => artwork.id));
    for (const artwork of XIAO_ARTWORKS) {
      const presentation = presentationForXiaoArtwork(artwork);
      expect(presentation.id).toBe(artwork.id);
      expect(presentation.source).toBeTruthy();
      if (artwork.id === 'xiao-08-moonlit-roof') {
        expect(presentation.theme).toEqual(LEGACY_XIAO_THEME);
        expect(presentation.scrim).toEqual([]);
        expect(presentation.layout).toBe('classic');
      } else {
        expect(presentation.theme).toEqual(GALLERY_THEME);
        expect(presentation.scrim).toEqual(GALLERY_SCRIM_STOPS);
        expect(presentation.layout).toBe('gallery');
      }
      expect(catalogIds.has(presentation.id)).toBe(true);
    }
    const picked = recordingResultTemplates.xiao.pickArtwork();
    expect(catalogIds.has(picked.id)).toBe(true);
    expect(recordingResultTemplates.harmonica.defaultArtwork.id).toBe('harmonica');
    expect(recordingResultTemplates.harmonica.defaultArtwork.scrim).toBeUndefined();
  });

  it('新版本箫结算海报只使用底部暗色遮罩、紧凑底部信息与合并底行', () => {
    const artwork = presentationForXiaoArtwork(XIAO_ARTWORKS[6]);
    const html = renderToStaticMarkup(
      <MoonlitResult {...props} instrument="xiao" artwork={artwork.source} theme={artwork.theme}
        scrim={artwork.scrim} layout={artwork.layout} />,
    );
    expect(html).toContain('data-artwork-layout="gallery"');
    expect(html).toContain(`--moonlit-ink:${GALLERY_THEME.ink}`);
    expect(html).toContain('linear-gradient(180deg, rgba(6, 11, 21, 0) 62.00%');
    expect(html).toContain('moonlit-result-number');
    expect(html).toContain('moonlit-result-line');
    expect(html).toContain('moonlit-result-quote-foot');
    expect(html).toContain('moonlit-result-quote-en');
    expect(html).toMatch(/moonlit-result-foot-right[\s\S]*2026\.12\.15[\s\S]*·[\s\S]*哈哈简谱/);
    expect(html).toContain('同一小节，每次都不同。');
    expect(html).toContain('No bar is ever played twice.');
    expect(html).toContain('哈哈简谱');
    expect(html).not.toContain('% 优秀');
    expect(html).not.toContain('% 良好');
    expect(html).not.toContain('% 偏差');
    expect(buildScrimGradient(GALLERY_SCRIM_STOPS)).toContain('rgba(5, 10, 19, 0.93) 100.00%');
    expect(buildScrimGradient(GALLERY_SCRIM_STOPS)).not.toContain('rgba(6, 11, 21, 0) 0.00%');
  });

  it('新版本导出省略全曲/片段图例，并绘制底部日期、分数与评价', () => {
    const texts: string[] = [];
    const context = {
      fillStyle: '', strokeStyle: '', font: '', textAlign: 'left', lineWidth: 1, lineJoin: 'round',
      fillText(text: string) { texts.push(text); },
      measureText(text: string) { return { width: String(text).length * 4.5, actualBoundingBoxDescent: 8 }; },
      save() {}, restore() {}, translate() {}, scale() {},
      beginPath() {}, moveTo() {}, lineTo() {}, stroke() {}, arc() {}, fill() {},
    } as unknown as CanvasRenderingContext2D;
    paintMoonlitPoster(context, props, 'xiao', GALLERY_THEME, 'gallery');
    expect(texts).toEqual(expect.arrayContaining(['小星星', '92', '分', 'GREAT · 很棒', '2026.12.15 · 哈哈简谱', '同一小节，每次都不同。', 'No bar is ever played twice.']));
    expect(texts).not.toContain('● 全曲   ○ 片段');
    expect(texts.some(text => text.includes('% 优秀'))).toBe(false);
  });

  it('结算模板按乐器提供完整插画目录，并按 id 解析或回退默认插画', () => {
    expect(recordingResultTemplates.xiao.artworks.map(artwork => artwork.id)).toEqual(XIAO_ARTWORKS.map(artwork => artwork.id));
    expect(recordingResultTemplates.xiao.artworks.every(artwork => Boolean(artwork.source && artwork.label && artwork.theme))).toBe(true);
    expect(recordingResultTemplates.harmonica.artworks.map(artwork => artwork.id)).toContain('harmonica');
    expect(recordingResultTemplates.harmonica.artworks[0].theme.paper).toBe('#24385a');
    expect(recordingResultTemplates.harmonica.artworks[0].layout).toBe('classic');

    expect(resolveResultArtwork(recordingResultTemplates.xiao, 'xiao-04-anime').label).toBe('日系动画');
    expect(resolveResultArtwork(recordingResultTemplates.xiao, 'missing').id)
      .toBe(recordingResultTemplates.xiao.defaultArtwork.id);
    expect(resolveResultArtwork(recordingResultTemplates.xiao).id)
      .toBe(recordingResultTemplates.xiao.defaultArtwork.id);
    expect(resolveResultArtwork(recordingResultTemplates.harmonica, 'missing').id).toBe('harmonica');
  });

  it('新版本箫插画的隐藏项仍独立生效', () => {
    const artwork = presentationForXiaoArtwork(XIAO_ARTWORKS[0]);
    const html = renderToStaticMarkup(
      <MoonlitResult {...props} instrument="xiao" artwork={artwork.source} theme={artwork.theme}
        scrim={artwork.scrim} layout={artwork.layout}
        hidden={{ total: true, grade: true, chart: true }} />,
    );
    expect(html).not.toContain('moonlit-result-number');
    expect(html).not.toContain('moonlit-result-grade');
    expect(html).not.toContain('moonlit-result-line');
    expect(html).toContain('moonlit-result-quote-foot');
    expect(html).toContain('同一小节，每次都不同。');
    expect(html).toContain('哈哈简谱');
  });

  it('月下箫声使用原有浅底深字主题与经典布局且不添加画廊遮罩', () => {
    const artwork = presentationForXiaoArtwork(XIAO_ARTWORKS.find(item => item.id === 'xiao-08-moonlit-roof')!);
    const html = renderToStaticMarkup(
      <MoonlitResult {...props} instrument="xiao" artwork={artwork.source} theme={artwork.theme}
        scrim={artwork.scrim} layout={artwork.layout} />,
    );
    expect(html).not.toContain('data-artwork-layout');
    expect(html).toContain(`--moonlit-ink:${LEGACY_XIAO_THEME.ink}`);
    expect(html).toContain('--moonlit-scrim:none');
    expect(html).not.toContain('% 优秀');
    expect(html).not.toContain('% 良好');
    expect(html).not.toContain('% 偏差');
  });

  it('口琴模板保持原有主题且不输出画廊遮罩', () => {
    const html = renderToStaticMarkup(
      <MoonlitResult {...props} instrument="harmonica" artwork="data:image/jpeg;base64,test" />,
    );
    expect(html).not.toContain('data-gallery-scrim');
    expect(html).toContain('--moonlit-paper:#24385a');
    expect(html).toContain('--moonlit-scrim:none');
  });
});
