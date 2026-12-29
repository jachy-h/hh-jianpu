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
  return { id, createdAt, scoreId: 'score', storageScoreId: 'score', blob: new Blob(), url: '', durationSec: 4, pitchTrack: FULL_PITCH, ...fields };
}

describe('练习海报折线数据', () => {
  it('第一次仅显示本次成绩', () => {
    expect(getRecordingResultHistory(RESULT, [])).toEqual([{ id: 'current', total: 100, pitchScore: 100, partial: false }]);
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
      { id: 'first', total: 100, pitchScore: 100, partial: false },
      { id: 'partial', total: 40, pitchScore: 40, partial: true },
      { id: 'current', total: 100, pitchScore: 100, partial: false },
    ]);
  });

  it.each([
    { count: 10, groups: [] },
    { count: 11, groups: [2] },
    { count: 15, groups: [6] },
    { count: 16, groups: [4, 4] },
    { count: 17, groups: [5, 4] },
    { count: 20, groups: [6, 6] },
    { count: 21, groups: [5, 5, 4] },
    { count: 30, groups: [6, 6, 6, 6] },
    { count: 31, groups: [6, 5, 5, 5, 5] },
    { count: 40, groups: [7, 7, 7, 7, 7] },
    { count: 50, groups: [9, 9, 9, 9, 9] },
    { count: 100, groups: [19, 19, 19, 19, 19] },
  ])('$count 次有效成绩按时间分组，保留十个点和最近的单次成绩', ({ count, groups }) => {
    const clips = Array.from({ length: count - 1 }, (_, i) => buildClip(String(i), i));
    const points = getRecordingResultHistory({ ...RESULT, createdAt: count }, [...clips].reverse());
    expect(points).toHaveLength(10);
    expect(points.slice(0, groups.length).map(point => point.average?.count)).toEqual(groups);
    const offset = groups.reduce((sum, size) => sum + size, 0);
    expect(points.slice(groups.length)).toEqual([
      ...clips.slice(offset).map(({ id }) => ({ id, total: 100, pitchScore: 100, partial: false })),
      { id: 'current', total: 100, pitchScore: 100, partial: false },
    ]);
  });

  it('每次练习等权，混合组按单次分数求均值并四舍五入，无效和重复记录不占名额', () => {
    const partial = buildClip('partial', 1, { completeness: 0.2 });
    const full = buildClip('full', 2, { completeness: 1, pitchTrack: FULL_PITCH.map((p, i) => i ? p : { ...p, m: 66 }) });
    // 片段 20 分（完成度 20%），全曲 85 分（完成度 100%），平均 52.5 分。
    const points = getRecordingResultHistory(RESULT, [
      partial, full, full, buildClip('empty', 0, { pitchTrack: [] }),
      ...Array.from({ length: 8 }, (_, i) => buildClip(String(i), i + 3)),
    ]);
    expect(points[0]).toMatchObject({
      total: 53, pitchScore: 93, completeness: 0.6, partial: true,
      average: { count: 2, partialCount: 1 },
    });
    expect(points[1].id).toBe('0');
  });

  it('组内包含缺少进度的旧录音时，平均节点不显示平均完成度', () => {
    const partial = buildClip('partial', 1, { completeness: 0.2 });
    const old = buildClip('old', 2);
    const points = getRecordingResultHistory({ ...RESULT, createdAt: 30 }, [
      partial, old,
      ...Array.from({ length: 8 }, (_, i) => buildClip(String(i), i + 3)),
    ]);
    expect(points[0]).toMatchObject({ id: 'partial', average: { count: 2, partialCount: 1 }, pitchScore: 100, total: 60 });
    expect(points[0].completeness).toBeUndefined();
  });

  it('不能整除时余数给最早的组，分组之间不重叠', () => {
    const clips = Array.from({ length: 16 }, (_, i) => buildClip(String(i), i, {
      pitchTrack: i < 5 ? [{ ...FULL_PITCH[0], m: 66 }] : FULL_PITCH,
    }));
    const points = getRecordingResultHistory(RESULT, clips);
    expect(points.slice(0, 2)).toEqual([
      { id: '0', total: 40, pitchScore: 40, partial: true, average: { count: 5, partialCount: 5 } },
      { id: '5', total: 100, pitchScore: 100, partial: false, average: { count: 4, partialCount: 0 } },
    ]);
    expect(points[2].id).toBe('9');
  });
});
