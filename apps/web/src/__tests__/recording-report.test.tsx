import { Readings } from '../features/recording-enhancement/Readings';
import { analyzeTrack } from '../features/recording-enhancement/track';
import { StaticRouter } from 'react-router-dom';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { expect, it } from 'vitest';
import { QualityReport } from '../features/recording-enhancement/QualityReport';
import { criteria, measure } from '../features/recording-enhancement/quality';
import RecordingEnhancementLabPage from '../pages/RecordingEnhancementLabPage';

it('加载实验室上传入口', () => {
  expect(renderToStaticMarkup(<StaticRouter location="/labs/recording-enhancement"><RecordingEnhancementLabPage /></StaticRouter>)).toContain('上传本地音频');
});

it('每项指标显示名称、单位、权重与判定规则', () => {
  const q = measure([new Float32Array(48000).fill(0.1)], 48000);
  const html = renderToStaticMarkup(<QualityReport before={q} after={q} />);
  expect(html).toContain('增强效果 · 不计入总分');
  expect(html).toContain('总分影响');
  expect(html).toContain('未计分');
  for (const [name, unit, weight, rule] of criteria) {
    expect(html).toContain(name + ' · ' + weight + '%');
    expect(html).toContain(unit);
    expect(html).toContain(rule);
  }
});

it('试听面板使用独立的规则提示，不在指标间插入展开内容', () => {
  const track = analyzeTrack([new Float32Array(48000)], 48000);
  const html = renderToStaticMarkup(<Readings track={track} name="原声" time={0} done={false} />);
  expect(html).not.toContain('<details');
  for (const [name] of criteria) expect(html).toContain(name + '评分规则');
});
