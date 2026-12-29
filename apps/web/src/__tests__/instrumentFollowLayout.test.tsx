import { MonitorKeyboard } from '../components/InstrumentFollow/MonitorKeyboard';
import { PitchTrace, tracePath } from '../components/InstrumentFollow/PitchTrace';
import { InstrumentPractice } from '../components/InstrumentFollow/InstrumentPractice';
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
    for (const label of ['十二孔口琴', '八孔洞箫', '六孔笛子', '口哨']) {
      expect(html).toContain(`aria-label="${label}"`);
    }
    expect(html).toContain('aria-pressed="true" aria-label="十二孔口琴"');
    expect(html).toContain('class="instrument-field instrument-field-tuning"');
    expect(html).toContain('十二孔自然音 · 1=C');
    expect(html).toContain('class="instrument-field instrument-field-score"');
    const octave = html.split('class="octave-control"')[1].split('class="instrument-workspace"')[0];
    expect(octave).toContain('data-hh-select');
    expect(octave).toContain('aria-label="中音 1"');
    expect(octave).not.toContain('<select aria-label="中音 1"');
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

  it('跟练卡片外独立展示目标线和输入音曲线', () => {
    const score = scoreOf('调号：G\n拍号：4/4\nQ 5, 6, 1 2 |');
    const html = renderToStaticMarkup(createElement(InstrumentScoreFollow, {
      score,
      steps: createScoreFollowSteps(score),
      instrument: 'xiao',
      tuning: getFollowTuning('xiao-g'),
      title: '基础练习',
    }));
    expect(html).not.toContain('follow-pitch-guide');
    expect(html).toContain('目标音与输入音曲线');
    expect(html).toContain('杂音过滤强度');
    expect(html).toContain('目标音 D4');
    expect(html).toContain('<line');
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

it('音准练习直接监测，不要求选择目标音', () => {
  const html = renderToStaticMarkup(createElement(InstrumentPractice));
  expect(html).toContain('最近 10 秒');
  expect(html).toContain('杂音过滤强度');
  expect(html).toContain('开启麦克风');
  expect(html).not.toContain('选择练习音');
});
it('音高图按时间从左向右绘制，静音断开', () => {
  const path = tracePath([0,1,null,-1].map((value,i)=>({time:i*100,value})), 4, 0, 1);
  expect(path).toBe('M555.0,100.0 C562.5,100.0 562.5,70.0 570.0,70.0 M600.0,130.0');
});

it('输入进入目标范围时显示触点，偏离或静音时消失', () => {
  const render = (value: number|null) => renderToStaticMarkup(createElement(PitchTrace, {
    points: [{time:0, value}], seconds:4, target:72,
  }));
  expect(render(0.19)).toContain('class="pitch-contact"');
  expect(render(0.21)).not.toContain('class="pitch-contact"');
  expect(render(null)).not.toContain('class="pitch-tip"');
});

it('测音键盘显示 C2 至 C6，目标与实测音独立标记', () => {
  const html = renderToStaticMarkup(createElement(MonitorKeyboard, {detected:73,target:72,onTarget:()=>{}}));
  expect(html.match(/class="monitor-white"/g)).toHaveLength(29);
  expect(html.match(/class="monitor-black"/g)).toHaveLength(20);
  expect(html).toContain('aria-label="C5" title="C5" aria-pressed="true"');
  expect(html).toContain('aria-label="C♯5" title="C♯5" aria-pressed="false" aria-current="true"');
  expect(html).toContain('aria-label="C2"');
  expect(html).toContain('aria-label="C6"');
});
