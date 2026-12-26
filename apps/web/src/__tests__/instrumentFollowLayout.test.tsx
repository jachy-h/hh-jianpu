import { describe, expect, it } from 'vitest';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router-dom';
import { parse } from '@hh-jianpu/core';
import { InstrumentCalibration } from '../components/InstrumentFollow/InstrumentCalibration';
import { InstrumentScoreFollow } from '../components/InstrumentFollow/InstrumentScoreFollow';
import InstrumentFollowPage from '../pages/InstrumentFollowPage';
import { getFollowTuning } from '../utils/followInstruments';
import { FOLLOW_GUIDE_TEXT } from '../utils/instrumentFollowConfig';
import { createScoreFollowSteps } from '../utils/instrumentScoreFollow';

function scoreOf(source: string) {
  const { score, errors } = parse(source);
  if (!score || errors.length > 0) throw new Error(errors[0]?.message ?? '测试曲谱解析失败');
  return score;
}

describe('乐器跟谱工作台布局', () => {
  it('页面使用统一控制台：模式分段、乐器快捷选择与紧凑字段组', () => {
    const html = renderToStaticMarkup(createElement(MemoryRouter, null, createElement(InstrumentFollowPage)));
    expect(html).toContain('class="instrument-console"');
    expect(html).toContain('class="instrument-mode-controls"');
    expect(html).toContain('class="instrument-field instrument-field-instrument"');
    expect(html).toContain('class="instrument-instrument-options" role="group" aria-labelledby="instrument-select-label"');
    expect(html).toContain('id="instrument-select-label">选择乐器</span>');
    for (const label of ['12 孔半音阶口琴', '八孔洞箫', '六孔笛子', '口哨']) {
      expect(html).toContain(`aria-label="${label}"`);
    }
    expect(html).toContain('aria-pressed="true" aria-label="12 孔半音阶口琴"');
    expect(html).toContain('class="instrument-field instrument-field-tuning"');
    expect(html).toContain('12 孔半音阶标准调音 · 1=C');
    expect(html).toContain('class="instrument-field instrument-field-score"');
    expect(html).not.toContain('id="instrument-select"');
  });

  it('试听谱面与播放条同卡，指法卡片只渲染一次', () => {
    const html = renderToStaticMarkup(createElement(MemoryRouter, null, createElement(InstrumentFollowPage)));
    const sheet = html.indexOf('class="instrument-follow-sheet instrument-stage instrument-audition-sheet"');
    const play = html.indexOf('aria-label="曲谱试听"');
    const score = html.indexOf('class="instrument-follow-score"');
    const diagram = html.indexOf('class="instrument-follow-card instrument-diagram-card"');
    expect(sheet).toBeGreaterThan(-1);
    expect(play).toBeGreaterThan(sheet);
    expect(score).toBeGreaterThan(play);
    expect(diagram).toBeGreaterThan(score);
    expect(html.split('instrument-diagram-card').length - 1).toBe(1);
    expect(html).toContain('class="instrument-workspace" data-mode="audition"');
  });

  it('跟练 HUD 与操作条位于谱面上方，且只保留一张指法卡片', () => {
    const score = scoreOf('调号：G\n拍号：4/4\nQ 5, 6, 1 2 |');
    const html = renderToStaticMarkup(createElement(InstrumentScoreFollow, {
      score,
      steps: createScoreFollowSteps(score),
      instrument: 'xiao',
      tuning: getFollowTuning('xiao-g'),
      title: '基础练习',
    }));
    const hud = html.indexOf('class="follow-hud"');
    const controls = html.indexOf('aria-label="跟练控制"');
    const sheet = html.indexOf('class="instrument-follow-score"');
    const diagram = html.indexOf('class="instrument-follow-card instrument-diagram-card"');
    expect(html).toContain('class="instrument-stage instrument-follow-sheet follow-score-sheet"');
    expect(hud).toBeGreaterThan(-1);
    expect(controls).toBeGreaterThan(hud);
    expect(sheet).toBeGreaterThan(controls);
    expect(diagram).toBeGreaterThan(sheet);
    expect(html.split('instrument-diagram-card').length - 1).toBe(1);
    expect(html).toContain('跟练指法');
  });

  it('跟练主舞台包含背景引导层，默认中性且位于内容之前', () => {
    const score = scoreOf('调号：G\n拍号：4/4\nQ 5, 6, 1 2 |');
    const html = renderToStaticMarkup(createElement(InstrumentScoreFollow, {
      score,
      steps: createScoreFollowSteps(score),
      instrument: 'xiao',
      tuning: getFollowTuning('xiao-g'),
      title: '基础练习',
    }));
    const guide = html.indexOf('class="follow-pitch-guide"');
    const header = html.indexOf('class="follow-score-header"');
    const hud = html.indexOf('class="follow-hud"');
    const sheet = html.indexOf('class="instrument-follow-score"');
    expect(guide).toBeGreaterThan(-1);
    expect(guide).toBeLessThan(header);
    expect(header).toBeLessThan(hud);
    expect(hud).toBeLessThan(sheet);
    const tag = html.slice(guide, html.indexOf('>', guide));
    expect(tag).toContain('aria-hidden="true"');
    expect(tag).toContain('data-direction="idle"');
    expect(tag).not.toContain('data-octave');
    expect(tag).toContain('--follow-guide-strength:0');
    expect(html).toContain('follow-pitch-guide-wash');
    expect(html).toContain('follow-pitch-guide-flow');
    expect(html).toContain(FOLLOW_GUIDE_TEXT.hint);
    expect(html).not.toContain('follow-live-guide');
    expect(html).not.toContain('已对准');
  });

  it('定调模式使用统一主舞台与参考指法卡片', () => {
    const html = renderToStaticMarkup(createElement(InstrumentCalibration, {
      instrument: 'dizi',
    }));
    expect(html).toContain('class="instrument-stage follow-calibration"');
    expect(html).toContain('class="instrument-follow-card instrument-diagram-card"');
    expect(html).toContain('笛子指法 · 定调参考');
    expect(html).toContain('六孔笛子参考指法');
    expect(html).not.toContain('选择调');
  });
});
