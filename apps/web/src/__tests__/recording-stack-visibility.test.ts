import { describe, expect, it } from 'vitest';
import { shouldHideRecordingClips } from '../components/Player/recordingStackVisibility';

const idle = {
  phase: 'idle' as const,
  playbackStatus: 'idle' as const,
  countdownValue: 0,
  isLoading: false,
};

describe('播放/录音时隐藏已保存录音条', () => {
  it('空闲时保留录音条', () => {
    expect(shouldHideRecordingClips(idle)).toBe(false);
  });

  it.each(['arming', 'recording', 'paused'] as const)('录音会话 %s 期间隐藏录音条', (phase) => {
    expect(shouldHideRecordingClips({ ...idle, phase })).toBe(true);
  });

  it.each(['playing', 'paused'] as const)('播放状态 %s 期间隐藏录音条', (playbackStatus) => {
    expect(shouldHideRecordingClips({ ...idle, playbackStatus })).toBe(true);
  });

  it('预备拍倒计时或音色准备期间也隐藏录音条', () => {
    expect(shouldHideRecordingClips({ ...idle, countdownValue: 3 })).toBe(true);
    expect(shouldHideRecordingClips({ ...idle, isLoading: true })).toBe(true);
  });
});
