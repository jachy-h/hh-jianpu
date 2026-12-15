import { describe, expect, it } from 'vitest';
import { parse } from '@hh-jianpu/core';
import {
  describeMicrophoneError,
  formatRecordingDuration,
  formatRecordingTime,
  selectRecordingMimeType,
  shouldDiscardRecordingWithoutPitch,
} from '../services/recording';

describe('recording', () => {
  it('按音质/体积优先级选择浏览器支持的容器', () => {
    expect(selectRecordingMimeType(() => true)).toBe('audio/webm;codecs=opus');
    expect(selectRecordingMimeType(type => type === 'audio/webm')).toBe('audio/webm');
    expect(selectRecordingMimeType(type => type === 'audio/mp4')).toBe('audio/mp4');
    expect(selectRecordingMimeType(type => type === 'audio/ogg')).toBe('audio/ogg');
    expect(selectRecordingMimeType(() => false)).toBeUndefined();
  });

  it('录音时长按 m:ss 展示', () => {
    expect(formatRecordingDuration(0)).toBe('0:00');
    expect(formatRecordingDuration(7.4)).toBe('0:07');
    expect(formatRecordingDuration(61.6)).toBe('1:02');
    expect(formatRecordingDuration(Number.NaN)).toBe('0:00');
    expect(formatRecordingDuration(-3)).toBe('0:00');
  });

  it('录音时间按今天、昨天、月日或完整日期展示', () => {
    const now = new Date(2026, 11, 13, 10, 0, 0);
    expect(formatRecordingTime(new Date(2026, 11, 13, 8, 57).getTime(), now)).toBe('今天 08:57');
    expect(formatRecordingTime(new Date(2026, 11, 12, 12, 33).getTime(), now)).toBe('昨天 12:33');
    expect(formatRecordingTime(new Date(2026, 11, 9, 13, 11).getTime(), now)).toBe('12月9日 13:11');
    expect(formatRecordingTime(new Date(2025, 11, 9, 13, 11).getTime(), now)).toBe('2025年12月9日');
  });

  it('麦克风异常翻译为可读提示', () => {
    expect(describeMicrophoneError({ name: 'NotAllowedError' })).toBe('麦克风权限被拒绝');
    expect(describeMicrophoneError({ name: 'SecurityError' })).toBe('麦克风权限被拒绝');
    expect(describeMicrophoneError({ name: 'NotFoundError' })).toBe('没有找到可用的麦克风');
    expect(describeMicrophoneError({ name: 'NotReadableError' })).toBe('麦克风被其他应用占用');
    expect(describeMicrophoneError(null)).toBe('录音启动失败，请重试');
  });

  it('单声部没有音高采样时丢弃录音，双声部与有采样的录音保持保存', () => {
    const single = parse('Q 1 2 3 4 |').score!;
    const duet = parse('Q[upper] 1 2 3 4 |\nQ[lower] 1 0 0 1 |').score!;

    expect(shouldDiscardRecordingWithoutPitch(single, [])).toBe(true);
    expect(shouldDiscardRecordingWithoutPitch(single, [{ t: 0.2, m: 60, b: 0 }])).toBe(false);
    expect(shouldDiscardRecordingWithoutPitch(duet, [])).toBe(false);
    expect(shouldDiscardRecordingWithoutPitch(null, [])).toBe(true);
  });
});
