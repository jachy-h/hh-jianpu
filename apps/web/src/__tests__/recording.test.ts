import { describe, expect, it } from 'vitest';
import {
  describeMicrophoneError,
  formatRecordingDuration,
  selectRecordingMimeType,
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

  it('麦克风异常翻译为可读提示', () => {
    expect(describeMicrophoneError({ name: 'NotAllowedError' })).toBe('麦克风权限被拒绝');
    expect(describeMicrophoneError({ name: 'SecurityError' })).toBe('麦克风权限被拒绝');
    expect(describeMicrophoneError({ name: 'NotFoundError' })).toBe('没有找到可用的麦克风');
    expect(describeMicrophoneError({ name: 'NotReadableError' })).toBe('麦克风被其他应用占用');
    expect(describeMicrophoneError(null)).toBe('录音启动失败，请重试');
  });
});
