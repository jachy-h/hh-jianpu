import { describe, expect, it } from 'vitest';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router-dom';
import { parse } from '@hh-jianpu/core';
import { InstrumentCalibration } from '../components/InstrumentFollow/InstrumentCalibration';
import { InstrumentScoreFollow } from '../components/InstrumentFollow/InstrumentScoreFollow';
import { WhistleInfo } from '../components/InstrumentFollow/WhistleInfo';
import { WhistleRangeTest } from '../components/InstrumentFollow/WhistleRangeTest';
import InstrumentFollowPage from '../pages/InstrumentFollowPage';
import { getFollowTuning } from '../utils/followInstruments';
import { SCORE_FOLLOW_TEXT } from '../utils/instrumentFollowConfig';
import { createScoreFollowSteps } from '../utils/instrumentScoreFollow';

function scoreOf(source: string) {
  const { score, errors } = parse(source);
  if (!score || errors.length > 0) throw new Error(errors[0]?.message ?? '测试曲谱解析失败');
  return score;
}

describe('乐器跟谱四模式界面', () => {
  it('页面提供试听、练习、定调、跟练四个模式并默认停在试听', () => {
    const html = renderToStaticMarkup(createElement(MemoryRouter, null, createElement(InstrumentFollowPage)));
    for (const label of ['试听', '练习', '定调', '跟练']) expect(html).toContain(label);
    expect(html).toContain('aria-pressed="true">试听');
    expect(html).toContain('aria-pressed="false">练习');
    expect(html).toContain('aria-pressed="false">定调');
    expect(html).toContain('aria-pressed="false">跟练');
    expect(html).not.toContain('开启麦克风开始定调');
  });

  it('定调模式不显示或绑定预设调，只显示相对指法与不保存说明', () => {
    const html = renderToStaticMarkup(createElement(InstrumentCalibration, {
      instrument: 'xiao',
    }));
    expect(html).toContain('第 1 音 · 全按筒音');
    expect(html).toContain('八个孔全部按严');
    expect(html).toContain('开启麦克风开始定调');
    expect(html).toContain('定调参考');
    expect(html).toContain('不读取也不显示预设调');
    expect(html).toContain('不保存结果，也不改变试听、练习和跟练的调或指法');
    expect(html).not.toContain('定调完成（仅本次显示）');
    expect(html).not.toContain('1=G');
    expect(html).not.toContain('八孔 G 调洞箫');
    expect(html).not.toContain('参考预设');

    const harmonica = renderToStaticMarkup(createElement(InstrumentCalibration, {
      instrument: 'harmonica',
    }));
    expect(harmonica).toContain('第 1 音 · 第 1 孔吹气');
    expect(harmonica).toContain('第 1 孔吹气，不按推键');
    expect(harmonica).toContain('12 孔半音阶口琴 · 参考吹吸孔位');
    expect(harmonica).not.toContain('C 调 · 十二孔半音阶口琴');
  });

  it('口哨复用定调入口做音域覆盖测试，不显示预设调或指法图', () => {
    const html = renderToStaticMarkup(createElement(WhistleRangeTest));
    expect(html).toContain('定调 · 口哨音域测试');
    expect(html).toContain('开启麦克风开始测试');
    expect(html).toContain('完成测试');
    expect(html).toContain('本次已记录 0 个音');
    expect(html).toContain('口哨无需指法图');
    expect(html).toContain('不改变试听、练习和跟练，也不做移调');
    expect(html).not.toContain('音域测试完成（仅本次显示）');
    expect(html).not.toContain('参考预设');
    expect(html).not.toContain('1=');

    const info = renderToStaticMarkup(createElement(WhistleInfo, { targetPitch: 'A4' }));
    expect(info).toContain('口哨无需指法图');
    expect(info).toContain('当前目标');
    expect(info).toContain('A4');
  });

  it('跟练模式初始高亮第一个音并提供开始与手动修正', () => {
    const score = scoreOf('调号：G\n拍号：4/4\nQ 5, 6, 1 2 |');
    const steps = createScoreFollowSteps(score);
    expect(steps.map(step => step.midi)).toEqual([62, 64, 67, 69]);
    const html = renderToStaticMarkup(createElement(InstrumentScoreFollow, {
      score,
      steps,
      instrument: 'xiao',
      tuning: getFollowTuning('xiao-g'),
      title: '基础练习',
    }));
    expect(html).toContain('基础练习');
    expect(html).toContain('跟练指法');
    expect(html).toContain('开始跟练');
    expect(html).toContain('重来');
    expect(html).toContain('上一音');
    expect(html).toContain('跳过此音');
    expect(html).toContain('进度 1/4');
    expect(html).toContain('目标音');
    expect(html).toContain('D4');
    expect(html).toContain('麦克风未开启');
    expect(html).toContain('同音反复需要断开再重新起音');
    expect(html).toContain('定调结果不会自动用于跟练');
  });

  it('口哨跟练按音序高亮且用无指法说明替代指法图', () => {
    const score = scoreOf('调号：C\n拍号：4/4\nQ 1 2 3 5 |');
    const steps = createScoreFollowSteps(score);
    const html = renderToStaticMarkup(createElement(InstrumentScoreFollow, {
      score,
      steps,
      instrument: 'whistle',
      tuning: getFollowTuning('whistle-c'),
      title: '口哨小练习',
    }));
    expect(html).toContain('口哨 · 跟练');
    expect(html).toContain('口哨无需指法图');
    expect(html).toContain('C4');
    expect(html).toContain('开始跟练');
    expect(html).not.toContain('八孔');
    expect(html).not.toContain('当前没有可显示的指法');
  });

  it('没有可跟练主旋律时禁用开始并说明原因', () => {
    const score = scoreOf('拍号：4/4\nQ 0 0 0 0 |');
    const html = renderToStaticMarkup(createElement(InstrumentScoreFollow, {
      score,
      steps: createScoreFollowSteps(score),
      instrument: 'dizi',
      tuning: getFollowTuning('dizi-small-g'),
      title: '全休止',
    }));
    expect(html).toContain(SCORE_FOLLOW_TEXT.noSteps);
    expect(html).not.toContain('开始跟练');
    expect(html).not.toContain('跳过此音');
    expect(html).toContain('当前没有可显示的指法');

    const missing = renderToStaticMarkup(createElement(InstrumentScoreFollow, {
      score: null,
      steps: [],
      instrument: 'xiao',
      tuning: getFollowTuning('xiao-g'),
      title: '无法解析',
    }));
    expect(missing).toContain(SCORE_FOLLOW_TEXT.parseFallback);
  });
});
