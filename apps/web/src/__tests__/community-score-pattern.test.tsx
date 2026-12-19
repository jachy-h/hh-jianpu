import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import CommunityScorePattern from '../components/CommunityScores/CommunityScorePattern';
import { buildScoreLandscape } from '../utils/scoreLandscape';

const TITLES = ['春江花月夜', '春江花月夜（合奏）', '夕阳箫鼓', '绿袖子', '茉莉花', 'moon river'];

describe('社区曲谱卡片山水版画', () => {
  it('同一曲名保持构图，不同曲名改变山势、波峰和颗粒分布', () => {
    const landscapes = TITLES.map(buildScoreLandscape);
    expect(landscapes).toEqual(TITLES.map(buildScoreLandscape));
    expect(new Set(landscapes.map(scene => scene.slope.lines)).size).toBe(TITLES.length);
    expect(new Set(landscapes.map(scene => scene.tide.lines)).size).toBe(TITLES.length);
    expect(new Set(landscapes.map(scene => scene.grain.fine)).size).toBe(TITLES.length);
    expect(new Set(landscapes.map(scene => scene.grain.coarse)).size).toBe(TITLES.length);
  });

  it('日轮留在画幅内，山脊线合并成路径，色块闭合', () => {
    const scenes = Array.from({ length: 100 }, (_, i) => buildScoreLandscape(`score-${i}`));
    expect(new Set(scenes.map(scene => scene.palette)).size).toBe(4);
    expect(new Set(scenes.map(scene => Boolean(scene.sun))).size).toBe(2);
    expect(new Set(scenes.map(scene => scene.slope.lines.split('M').length)).size).toBeGreaterThan(4);
    for (const { slope, tide, sun, distant, gold, grain } of scenes) {
      if (sun) {
        expect(sun.x).toBeGreaterThan(100);
        expect(sun.x + 12).toBeLessThan(200);
        expect(sun.y - 12).toBeGreaterThan(0);
        expect(sun.y + 12).toBeLessThan(90);
      }
      for (const ridge of [slope, tide]) {
        expect(ridge.lines).toMatch(/^M.+M/);
        expect(ridge.wash).toMatch(/Z$/);
        expect(ridge.lines + ridge.wash + distant + gold).not.toMatch(/NaN|Infinity|undefined/);
      }
      expect(grain.fine).toMatch(/^(M[\d.]+ [\d.]+h\.18)+$/);
      expect(grain.coarse).toMatch(/^(M[\d.]+ [\d.]+h[\d.]+)+$/);
    }
  });

  it('不参与读屏和焦点顺序，同一列表中的日轮各自引用自己的渐变', () => {
    const seed = TITLES.find(value => buildScoreLandscape(value).sun);
    if (!seed) throw new Error('缺少带日轮的测试样本');
    const html = renderToStaticMarkup(
      <><CommunityScorePattern seed={seed} /><CommunityScorePattern seed={seed} /></>,
    );
    expect(html).toContain('aria-hidden="true"');
    expect(html).toContain('focusable="false"');
    expect(html).toContain('preserveAspectRatio="xMaxYMax meet"');
    expect(html).not.toContain('<text');
    const ids = [...html.matchAll(/<linearGradient id="([^"]+)"/g)].map(match => match[1]);
    expect(new Set(ids).size).toBe(2);
    for (const id of ids) expect(html).toContain(`fill="url(#${id})"`);
  });
});
