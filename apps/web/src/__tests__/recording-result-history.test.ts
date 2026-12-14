import { parse } from '@hh-jianpu/core';
import { describe, expect, it } from 'vitest';
import { getRecordingResultHistory } from '../components/Player/recordingResultHistory';
import type { RecordingClip, RecordingResultState } from '../components/Player/useRecording';
import { scoreRecording } from '../services/recordingScore';

const SCORE = parse('---\n调号：C\n---\nQ 1 2 3 4 |').score!;
const FULL_PITCH = [60, 62, 64, 65].map((m, n) => ({ t: n, b: n, n, m }));
const RESULT: RecordingResultState = {
  clipId: 'current',
  scoreId: 'score',
  scoreSnapshot: SCORE,
  score: scoreRecording(SCORE, FULL_PITCH)!,
  createdAt: 20,
};

function buildClip(id: string, createdAt: number, fields: Partial<RecordingClip> = {}): RecordingClip {
  return { id, createdAt, scoreId: 'score', storageScoreId: 'score', url: '', durationSec: 4, pitchTrack: FULL_PITCH, ...fields };
}

describe('练习海报折线数据', () => {
  it('第一次仅显示本次成绩', () => {
    expect(getRecordingResultHistory(RESULT, [])).toEqual([{ id: 'current', total: 100, partial: false }]);
  });

  it('按录音时间排列，并跳过其他曲谱、未来录音、重复项和无评分录音', () => {
    const partial = buildClip('partial', 2, { pitchTrack: [{ t: 0, b: 0, n: 0, m: 66 }] });
    expect(getRecordingResultHistory(RESULT, [
      partial,
      buildClip('other', 3, { scoreId: 'other' }),
      buildClip('unscored', 4, { pitchTrack: [] }),
      buildClip('current', 20),
      buildClip('future', 21),
      buildClip('first', 1),
      partial,
    ])).toEqual([
      { id: 'first', total: 100, partial: false },
      { id: 'partial', total: 40, partial: true },
      { id: 'current', total: 100, partial: false },
    ]);
  });

  it('保留最近九次历史有效成绩与本次成绩', () => {
    const clips = Array.from({ length: 13 }, (_, index) => buildClip(String(index), index));
    expect(getRecordingResultHistory(RESULT, clips).map(point => point.id))
      .toEqual(['4', '5', '6', '7', '8', '9', '10', '11', '12', 'current']);
  });
});
