import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';

vi.mock('react-router-dom', () => ({
  Link: ({ to, children, ...rest }: { to: string; children?: React.ReactNode } & Record<string, unknown>) => (
    <a href={to} {...rest}>{children}</a>
  ),
}));

import { SCORE_CATEGORIES } from '../services/scoreLibrary';
import {
  buildDifficultyLibrary,
  evaluateDifficultySource,
  formatFeatureValue,
  sortDifficultyEntries,
} from '../features/difficulty-lab/model';
import { DIFFICULTY_LAB_CUSTOM_SAMPLE } from '../features/difficulty-lab/config';
import DifficultyRadar from '../components/DifficultyStars/DifficultyRadar';
import DifficultyStars from '../components/DifficultyStars/DifficultyStars';
import { formatDifficultyStars } from '../components/DifficultyStars/config';
import DifficultyLabPage from '../pages/DifficultyLabPage';

describe('曲谱难度实验室数据', () => {
  it('计算自定义简谱的两套画像结果和摘要', () => {
    const result = evaluateDifficultySource(DIFFICULTY_LAB_CUSTOM_SAMPLE);
    expect(result.status).toBe('ok');
    if (result.status !== 'ok') return;
    expect(result.results.xiao.instrument).toBe('xiao');
    expect(result.results.harmonica.instrument).toBe('harmonica');
    for (const instrument of ['xiao', 'harmonica'] as const) {
      const difficulty = result.results[instrument];
      expect(difficulty.stars).toBeGreaterThanOrEqual(1);
      expect(difficulty.stars).toBeLessThanOrEqual(5);
      expect(Number.isInteger(difficulty.stars * 2)).toBe(true);
    }
    expect(result.summary.title).toBe('自定义练习');
    expect(result.summary.timeSignature).toBe('4/4');
    expect(result.summary.tempo).toBe(96);
    expect(result.summary.measureCount).toBe(4);
    expect(result.summary.durationSeconds).toBeGreaterThan(0);
  });

  it('没有发声音符和语法错误分别返回明确状态', () => {
    expect(evaluateDifficultySource('Q 0 0 0 0 ||')).toMatchObject({ status: 'invalid', reason: 'no-notes' });
    const broken = evaluateDifficultySource('Q 1 2 3 |');
    expect(broken).toMatchObject({ status: 'invalid', reason: 'parse-error' });
    if (broken.status === 'invalid') expect(broken.message).toBeTruthy();
  });

  it('曲谱库构建出洞箫与口琴结果并跳过无效曲谱', () => {
    const library = buildDifficultyLibrary(SCORE_CATEGORIES);
    expect(library.entries.length).toBeGreaterThan(0);
    expect(library.skippedCount).toBe(0);
    for (const entry of library.entries) {
      expect(entry.results.xiao.total).toBeGreaterThanOrEqual(0);
      expect(entry.results.harmonica.total).toBeLessThanOrEqual(100);
    }
    const withBroken = buildDifficultyLibrary([{
      id: 'test',
      name: '测试',
      order: 1,
      enabled: true,
      scores: [
        { id: 'ok', name: '有效', source: 'Q 1 2 3 4 ||' },
        { id: 'empty', name: '空', source: 'Q 0 0 0 0 ||' },
      ],
    }]);
    expect(withBroken.entries).toHaveLength(1);
    expect(withBroken.skippedCount).toBe(1);
  });

  it('按曲名和乐器总分稳定排序', () => {
    const { entries } = buildDifficultyLibrary(SCORE_CATEGORIES);
    const byXiaoAsc = sortDifficultyEntries(entries, { key: 'xiao', direction: 'asc' });
    for (let index = 1; index < byXiaoAsc.length; index++) {
      expect(byXiaoAsc[index - 1].results.xiao.total).toBeLessThanOrEqual(byXiaoAsc[index].results.xiao.total);
    }
    const byHarmonicaDesc = sortDifficultyEntries(entries, { key: 'harmonica', direction: 'desc' });
    for (let index = 1; index < byHarmonicaDesc.length; index++) {
      expect(byHarmonicaDesc[index - 1].results.harmonica.total).toBeGreaterThanOrEqual(byHarmonicaDesc[index].results.harmonica.total);
    }
    const byTitle = sortDifficultyEntries(entries, { key: 'title', direction: 'asc' });
    expect(byTitle.map(entry => entry.title)).toEqual(entries.map(entry => entry.title).sort((a, b) => a.localeCompare(b, 'zh-Hans-CN')));
  });

  it('格式化原始特征数值', () => {
    expect(formatFeatureValue('shortNoteRatio', 0.25)).toBe('25.0%');
    expect(formatFeatureValue('longestPhraseSeconds', 8.2)).toBe('8.2 秒');
    expect(formatFeatureValue('tempo', 120)).toBe('120 BPM');
    expect(formatFeatureValue('hasSecondaryVoice', 1)).toBe('有');
    expect(formatFeatureValue('measureCount', 12)).toBe('12');
  });

  it('渲染六维难度雷达图和星数悬浮内容', () => {
    const evaluation = evaluateDifficultySource(DIFFICULTY_LAB_CUSTOM_SAMPLE);
    expect(evaluation.status).toBe('ok');
    if (evaluation.status !== 'ok') return;
    const result = evaluation.results.xiao;
    const html = renderToStaticMarkup(<DifficultyRadar result={result} />);
    expect(html).toContain('difficulty-radar');
    expect(html).toContain('viewBox="0 0 320 260"');
    expect(html).toContain('洞箫');
    expect(html).toContain('维度分数雷达图：');
    expect(html).toContain('可在「我的练习」中切换常用乐器');
    expect(html).not.toContain('六个维度的归一化得分');
    expect(html).toContain('节奏');
    expect(html).toContain('音域');
    expect(html).toContain('变化音');
    expect(html).toContain('技巧');
    expect(html).toContain('气息');
    expect(html).toContain('结构');
    expect(html).toContain('<polygon');
    expect(html).toContain('<circle');
    expect(html).toContain(result.breakdown[0].dimensionScore.toFixed(1));
  });

  it('难度星组件支持半星、数值与乐器无障碍标签', () => {
    const evaluation = evaluateDifficultySource(DIFFICULTY_LAB_CUSTOM_SAMPLE);
    expect(evaluation.status).toBe('ok');
    if (evaluation.status !== 'ok') return;
    const result = evaluation.results.harmonica;
    const html = renderToStaticMarkup(
      <DifficultyStars result={result} showValue includeInstrument size="sm" focusable />,
    );
    expect(html).toContain('difficulty-stars difficulty-stars--sm');
    expect(html).toContain(`aria-label="口琴 ${formatDifficultyStars(result.stars)} / 5 星"`);
    expect(html).toContain('tabindex="0"');
    expect(html).toContain('difficulty-stars-value');
    expect(html).toContain('difficulty-star-fill');
    expect(html).toContain('☆');
    expect(html).toContain('★');
  });

  it('渲染实验室主结构与双画像入口', () => {
    const html = renderToStaticMarkup(<DifficultyLabPage />);
    expect(html).toContain('曲谱难度');
    expect(html).toContain('双画像对比');
    expect(html).toContain('分项贡献');
    expect(html).toContain('洞箫');
    expect(html).toContain('口琴');
    expect(html).toContain('曲谱库一览');
    expect(html).toContain('自定义简谱');
    expect(html).toContain('difficulty-stars');
    expect(html).toContain('aria-label="2.5 / 5 星"');
    expect(html).toContain('difficulty-lab-title-cell');
    expect(html).toContain('aria-label="洞箫 2.5 / 5 星"');
    expect(html).toContain('difficulty-star-fill');
    expect(html).toContain('width:50%');
    expect(html).toContain('★');
    expect(html).toContain('☆');
  });
});
