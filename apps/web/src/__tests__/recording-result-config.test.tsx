import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { RecordingResultLayoutControl } from '../components/Player/RecordingResultLayoutControl';
import { resetRecordingResultLayout } from '../components/Player/recordingResultConfig';
import { DEFAULT_RECORDING_RESULT, type RecordingResultDefaults } from '../components/Player/recordingResultDefaults';
import {
  DEFAULT_RESULT_HIDDEN_PARTS, createResultStyle, getResultInstrument, isPostcardResultStyle,
  loadResultHiddenParts, loadResultStyle, saveResultHiddenParts, saveResultStyle,
  type ResultFormat, type ResultHiddenParts, type ResultInstrument, type ResultStyle,
} from '../components/Player/recordingResultPreference';

describe('结算页配置', () => {
  it('乐器和版式分段选择可映射回原有四种海报样式', () => {
    const cases: ReadonlyArray<readonly [ResultInstrument, ResultFormat, ResultStyle]> = [
      ['xiao', 'poster', 'xiao'],
      ['xiao', 'postcard', 'xiao-postcard'],
      ['harmonica', 'poster', 'harmonica'],
      ['harmonica', 'postcard', 'harmonica-postcard'],
    ];
    for (const [instrument, format, style] of cases) {
      expect(createResultStyle(instrument, format)).toBe(style);
      expect(getResultInstrument(style)).toBe(instrument);
      expect(isPostcardResultStyle(style)).toBe(format === 'postcard');
    }
  });

  it('切换乐器保留版式，切换版式保留乐器', () => {
    expect(createResultStyle('harmonica', 'postcard')).toBe('harmonica-postcard');
    expect(createResultStyle(getResultInstrument('harmonica-postcard'), 'poster')).toBe('harmonica');
    expect(createResultStyle(getResultInstrument('xiao-postcard'), 'postcard')).toBe('xiao-postcard');
    expect(createResultStyle('harmonica', 'poster')).toBe('harmonica');
  });

  it('恢复默认只重置三个谱面参数并保留已选乐器', () => {
    const current: RecordingResultDefaults = { instrument: 'harmonica', columns: 2, noteSize: 26, margin: 60 };
    expect(resetRecordingResultLayout(current)).toEqual({ ...DEFAULT_RECORDING_RESULT, instrument: 'harmonica' });
  });

  it('调整面板列出三个谱面滑杆、四个隐藏内容开关、自动保存提示和恢复默认', () => {
    const html = renderToStaticMarkup(
      <RecordingResultLayoutControl defaults={DEFAULT_RECORDING_RESULT} hidden={DEFAULT_RESULT_HIDDEN_PARTS}
        disabled={false} onChange={() => {}} onHiddenChange={() => {}} onReset={() => {}} />,
    );
    expect(html).toContain('每行最多小节');
    expect(html).toContain('音符字号');
    expect(html).toContain('谱面左右边距');
    expect(html).toContain('隐藏内容');
    expect(html).toContain('隐藏总分');
    expect(html).toContain('隐藏评级');
    expect(html).toContain('隐藏成绩折线');
    expect(html).toContain('隐藏三档比例');
    expect(html).toContain('恢复默认');
    expect(html).toContain('修改会自动记住，下次结算继续沿用。');
    expect(html.match(/type="range"/g)).toHaveLength(3);
    expect(html.match(/type="checkbox"/g)).toHaveLength(4);
    expect(html).not.toContain('checked');
  });

  it('四个隐藏项可独立勾选', () => {
    const hidden: ResultHiddenParts = { total: true, grade: false, chart: true, breakdown: false };
    const html = renderToStaticMarkup(
      <RecordingResultLayoutControl defaults={DEFAULT_RECORDING_RESULT} hidden={hidden}
        disabled={false} onChange={() => {}} onHiddenChange={() => {}} onReset={() => {}} />,
    );
    expect(html.match(/checked=""/g)).toHaveLength(2);
  });

  it('逐项保存隐藏内容偏好，缺省和非法值回退为显示', () => {
    const entries = new Map<string, string>();
    vi.stubGlobal('localStorage', {
      getItem: (key: string) => entries.get(key) ?? null,
      setItem: (key: string, value: string) => entries.set(key, value),
    });
    try {
      expect(loadResultHiddenParts()).toEqual(DEFAULT_RESULT_HIDDEN_PARTS);
      const hidden: ResultHiddenParts = { total: true, grade: false, chart: true, breakdown: false };
      saveResultHiddenParts(hidden);
      expect(loadResultHiddenParts()).toEqual(hidden);
      entries.set('hh-jianpu-result-hidden-parts', JSON.stringify({ total: true, grade: 'yes', chart: 1 }));
      expect(loadResultHiddenParts()).toEqual({ total: true, grade: false, chart: false, breakdown: false });
      entries.set('hh-jianpu-result-hidden-parts', '{broken');
      expect(loadResultHiddenParts()).toEqual(DEFAULT_RESULT_HIDDEN_PARTS);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('旧版海报样式偏好继续可读', () => {
    const entries = new Map<string, string>([['hh-jianpu-result-instrument', 'xiao-postcard']]);
    const previous = globalThis.localStorage;
    Object.defineProperty(globalThis, 'localStorage', {
      configurable: true,
      value: {
        getItem: (key: string) => entries.get(key) ?? null,
        setItem: (key: string, value: string) => entries.set(key, value),
      },
    });
    try {
      const style = loadResultStyle('harmonica');
      expect(style).toBe('xiao-postcard');
      saveResultStyle(createResultStyle('harmonica', 'poster'));
      expect(loadResultStyle()).toBe('harmonica');
    } finally {
      if (previous === undefined) Reflect.deleteProperty(globalThis, 'localStorage');
      else Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: previous });
    }
  });
});
