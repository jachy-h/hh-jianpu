import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { DEFAULT_RESULT_HIDDEN_PARTS, type ResultHiddenParts, type ResultInstrument } from '../components/Player/recordingResultPreference';
import { paintMoonlitPoster } from '../components/Player/result-templates/exportMoonlitResult';
import { CHART_STYLE, getResultChart } from '../components/Player/result-templates/resultChart';
import { MoonlitResult } from '../components/Player/result-templates/MoonlitResult';
import type { RecordingResultTemplateProps } from '../components/Player/result-templates/types';

const props: RecordingResultTemplateProps = {
  title: '小星星',
  createdAt: new Date(2026, 11, 15).getTime(),
  score: {
    total: 92, pitchScore: 92, completeness: 1, grade: 'great', headline: 'GREAT', gradeLabel: '很棒', message: '练习示例',
    excellentPercent: 79, goodPercent: 16, wrongPercent: 5,
    excellentCount: 79, goodCount: 16, wrongCount: 5, evaluatedCount: 100,
    practicedNoteCount: 42, totalNoteCount: 42,
  },
  points: [68, 73, 70, 81, 78, 84, 83, 89, 86, 92].map((total, index) => ({
    id: String(index), total, pitchScore: Math.max(0, total - 5), completeness: index === 2 ? 0.6 : 1,
    partial: index === 2,
  })),
  quote: ['同一小节，每次都不同。', 'No bar is ever played twice.'],
};

function renderPoster(hidden?: ResultHiddenParts, instrument: ResultInstrument = 'xiao') {
  return renderToStaticMarkup(
    <MoonlitResult {...props} hidden={hidden} instrument={instrument} artwork="data:image/jpeg;base64,test" />,
  );
}

function createContext() {
  const texts: string[] = [];
  const strokes: number[] = [];
  const radii: number[] = [];
  const context = {
    fillStyle: '', strokeStyle: '', font: '', textAlign: 'left', lineWidth: 1, lineJoin: 'round',
    fillText(text: string) { texts.push(text); },
    measureText(text: string) { return { width: String(text).length * 10, actualBoundingBoxDescent: 16 }; },
    save() {}, restore() {}, translate() {}, scale() {},
    beginPath() {}, moveTo() {}, lineTo() {}, fill() {},
    stroke() { strokes.push(this.lineWidth); },
    arc(_x: number, _y: number, radius: number) { radii.push(radius); },
  };
  return { context: context as unknown as CanvasRenderingContext2D, texts, strokes, radii };
}

describe('结算海报隐藏分数内容', () => {
  it('默认全部显示', () => {
    const html = renderPoster();
    expect(html).toContain('moonlit-result-number');
    expect(html).toContain('GREAT');
    expect(html).toContain('moonlit-result-line');
    expect(html).toContain('79% 优秀');
    expect(html).toContain('哈哈简谱');
  });

  it.each([
    ['total', { ...DEFAULT_RESULT_HIDDEN_PARTS, total: true }, 'moonlit-result-number'],
    ['grade', { ...DEFAULT_RESULT_HIDDEN_PARTS, grade: true }, 'moonlit-result-grade'],
    ['chart', { ...DEFAULT_RESULT_HIDDEN_PARTS, chart: true }, 'moonlit-result-line'],
    ['breakdown', { ...DEFAULT_RESULT_HIDDEN_PARTS, breakdown: true }, '79% 优秀'],
  ] as const)('勾选隐藏 %s 只隐藏对应内容', (hiddenPart, hidden, marker) => {
    const html = renderPoster(hidden);
    expect(html).not.toContain(marker);
    expect(html).toContain('小星星');
    expect(html).toContain('同一小节，每次都不同。');
    const visibleMarkers: Record<string, string> = {
      total: 'moonlit-result-number',
      grade: 'moonlit-result-grade',
      chart: 'moonlit-result-line',
      breakdown: '79% 优秀',
    };
    for (const [part, visible] of Object.entries(visibleMarkers)) {
      if (part !== hiddenPart) expect(html).toContain(visible);
    }
  });

  it('全部隐藏时保留日期、曲名、鼓励语和署名，口琴不保留空页脚', () => {
    const allHidden: ResultHiddenParts = { total: true, grade: true, chart: true, breakdown: true };
    const xiao = renderPoster(allHidden);
    expect(xiao).toContain('2026.12.15');
    expect(xiao).toContain('小星星');
    expect(xiao).toContain('同一小节，每次都不同。');
    expect(xiao).toContain('哈哈简谱');
    expect(xiao).not.toContain('moonlit-result-number');
    expect(xiao).not.toContain('moonlit-result-grade');
    expect(xiao).not.toContain('moonlit-result-line');
    expect(xiao).not.toContain('% 优秀');
    expect(xiao).not.toContain('% 良好');
    expect(xiao).not.toContain('% 偏差');
    const harmonica = renderPoster(allHidden, 'harmonica');
    expect(harmonica).toContain('小星星');
    expect(harmonica).not.toContain('哈哈简谱');
    expect(harmonica).not.toContain('<footer');
  });

  it('下载海报按开关跳过对应绘制，并保留其他内容', () => {
    const shown = createContext();
    paintMoonlitPoster(shown.context, props, 'xiao');
    expect(shown.texts).toContain('92');
    expect(shown.texts).toContain('分');
    expect(shown.texts).toContain('GREAT · 很棒');
    expect(shown.texts.some(text => text.includes('● 全曲'))).toBe(true);
    expect(shown.texts).toContain('79% 优秀 │ 16% 良好 │ 5% 偏差');
    expect(shown.texts).toContain('哈哈简谱');

    const totalHidden = createContext();
    paintMoonlitPoster(totalHidden.context, { ...props, hidden: { ...DEFAULT_RESULT_HIDDEN_PARTS, total: true } }, 'xiao');
    expect(totalHidden.texts).not.toContain('分');
    expect(totalHidden.texts).toContain('GREAT · 很棒');
    expect(totalHidden.texts.some(text => text.includes('● 全曲'))).toBe(true);
    expect(totalHidden.texts).toContain('79% 优秀 │ 16% 良好 │ 5% 偏差');

    const allHidden = createContext();
    paintMoonlitPoster(allHidden.context, {
      ...props,
      hidden: { total: true, grade: true, chart: true, breakdown: true },
    }, 'xiao');
    expect(allHidden.texts).not.toContain('分');
    expect(allHidden.texts).not.toContain('GREAT · 很棒');
    expect(allHidden.texts.some(text => text.includes('● 全曲'))).toBe(false);
    expect(allHidden.texts.some(text => text.includes('% 优秀'))).toBe(false);
    expect(allHidden.texts).toEqual(expect.arrayContaining(['小星星', '同一小节，每次都不同。', '哈哈简谱']));

    const harmonicaHidden = createContext();
    paintMoonlitPoster(harmonicaHidden.context, {
      ...props,
      hidden: { total: true, grade: true, chart: true, breakdown: true },
    }, 'harmonica');
    expect(harmonicaHidden.texts).not.toContain('哈哈简谱');
    expect(harmonicaHidden.texts).toEqual(expect.arrayContaining(['小星星', '同一小节，每次都不同。']));
  });
});

describe('结算折线预览与导出', () => {
  it('预览和导出都用带中心点的空心圆表示均分，页面节点说明类型', () => {
    const points = [
      { ...props.points[0], partial: true, average: { count: 6, partialCount: 2 } },
      ...props.points.slice(1),
    ];
    const html = renderToStaticMarkup(<MoonlitResult {...props} points={points} instrument="xiao" artwork="" />);
    expect(html).toContain('共 15 次，依次为6 次（全曲 4 次，片段 2 次）平均 68 分');
    const averageGroup = html.match(/<g class="moonlit-result-average">.*?<\/g>/)?.[0];
    expect(averageGroup?.match(/<circle /g)).toHaveLength(2);
    expect(averageGroup).toContain('fill="var(--moonlit-paper)"');
    expect(averageGroup).toContain(`r="${CHART_STYLE.averageCenterRadius}" fill="currentColor"`);
    expect(html).not.toContain('<line ');
    expect(html).toContain('aria-label="6 次平均值，完成度 100%，音准 63 分，总分 68 分"');
    expect(html).toContain('aria-label="全曲，完成度 100%，音准 68 分，总分 73 分"');
    expect(html).toContain('aria-label="片段，完成度 60%，音准 65 分，总分 70 分"');
    expect(html.match(/class="moonlit-result-point"/g)).toHaveLength(10);
    expect(html.match(/<text /g)).toHaveLength(10);
    expect(html).toMatch(/moonlit-result-latest[^>]*>.*>92<\/text>/);
    expect(html).not.toContain('+6');
    const { context, texts, strokes, radii } = createContext();
    paintMoonlitPoster(context, { ...props, points }, 'xiao');
    expect(strokes).toHaveLength(11);
    expect(radii.filter(radius => radius === CHART_STYLE.averageCenterRadius)).toHaveLength(1);
    expect(radii).toContain(CHART_STYLE.haloRadius);
    expect(texts).not.toContain('+6');
    expect(texts).toEqual(expect.arrayContaining(points.map(point => String(point.total))));
  });

  it('保留首次提示，纯全曲均分也使用空心外圈', () => {
    const points = props.points.slice(-1);
    const html = renderToStaticMarkup(<MoonlitResult {...props} points={points} instrument="harmonica" artwork="" />);
    expect(html).toContain('>首次</text>');
    expect(html).toContain('aria-label="全曲，完成度 100%，音准 87 分，总分 92 分"');
    const { context, texts } = createContext();
    paintMoonlitPoster(context, { ...props, points }, 'harmonica');
    expect(texts).toContain('首次');
    const { positions } = getResultChart([
      { ...props.points[0], total: 40, average: { count: 2, partialCount: 0 } },
      { ...props.points[1], total: 100 },
    ]);
    expect(positions[0].hollow).toBe(true);
    expect(positions[0].y + positions[0].radius + CHART_STYLE.strokeWidth / 2).toBeLessThan(CHART_STYLE.labelY - 11);
    expect(positions[1].y).toBeGreaterThan(CHART_STYLE.haloRadius);
  });
});
