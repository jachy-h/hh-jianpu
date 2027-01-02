import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { RecognitionSettingsFields } from '../features/melody-lab/RecognitionSettingsFields';
import { formatDurationLimit, formatRecognitionTime, MAX_AUDIO_DURATION_SECONDS, MAX_AUDIO_FILE_BYTES } from '../features/melody-lab/limits';

const options = { mode: 'voice' as const, fast: false, isolate: false, bpm: '', meter: '4/4' as const };

describe('听音识谱识别设置', () => {
  it('默认推荐并使用 Basic Pitch，同时保留快速单音选项', () => {
    const html = renderToStaticMarkup(
      <RecognitionSettingsFields value={options} onChange={() => {}} midi={false} />,
    );
    expect(html).toContain('识别模型');
    expect(html).toContain('Basic Pitch');
    expect(html).toContain('推荐');
    expect(html).toContain('快速单音');
    const basic = html.match(/<input[^>]*value="basic"[^>]*>/)?.[0] ?? '';
    expect(basic).toContain('checked');
    expect(html).toContain('默认使用识别更稳的 Basic Pitch');
  });

  it('MIDI 文件只显示读取说明', () => {
    const html = renderToStaticMarkup(
      <RecognitionSettingsFields value={options} onChange={() => {}} midi />,
    );
    expect(html).toContain('直接读取 MIDI，无需音频模型');
    expect(html).not.toContain('识别模型');
  });

  it('模型选项标记大概识别时间，音频限制为 5 分钟与 20 MB', () => {
    const html = renderToStaticMarkup(
      <RecognitionSettingsFields value={options} onChange={() => {}} midi={false} />,
    );
    expect(html).toContain('预计识别时间：约 10–30 秒 / 分钟音频');
    expect(html).toContain('预计识别时间：约 3 秒 / 分钟音频');
    expect(MAX_AUDIO_DURATION_SECONDS).toBe(300);
    expect(MAX_AUDIO_FILE_BYTES).toBe(20 * 1024 * 1024);
    expect(formatDurationLimit(MAX_AUDIO_DURATION_SECONDS)).toBe('5 分钟');
    expect(formatRecognitionTime(1500)).toBe('1.5 秒');
    expect(formatRecognitionTime(800)).toBe('800 毫秒');
  });
});
