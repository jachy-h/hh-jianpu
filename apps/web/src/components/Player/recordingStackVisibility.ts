import type { PlaybackStatus } from '@hh-jianpu/core';
import type { RecordingPhase } from './useRecording';

interface RecordingStackState {
  readonly phase: RecordingPhase;
  readonly playbackStatus: PlaybackStatus;
  readonly countdownValue: number;
  readonly isLoading: boolean;
}

/** 播放会话（含准备、倒计时、暂停）或录音进行中时隐藏已保存录音条，避免遮住谱面。 */
export function shouldHideRecordingClips({ phase, playbackStatus, countdownValue, isLoading }: RecordingStackState): boolean {
  return phase !== 'idle'
    || playbackStatus !== 'idle'
    || countdownValue > 0
    || isLoading;
}
