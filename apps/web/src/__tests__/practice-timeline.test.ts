import { describe, expect, it } from 'vitest';
import type { RecordingGrade } from '../services/recordingScore';
import {
  PRACTICE_RECORDING_MATCH_WINDOW_MS,
  buildPracticeTimelineGroups,
  formatPracticeTotalDuration,
  summarizePracticeTimeline,
  type PracticeTimelineSessionSource,
} from '../components/MyRecordings/practiceTimeline';

interface TestRecording {
  readonly id: string;
  readonly scoreId: string;
  readonly createdAt: number;
  readonly durationSec: number;
}

interface TestRating {
  readonly total: number;
  readonly grade: RecordingGrade;
}

const recording = (id: string, scoreId: string, createdAt: number, durationSec = 30): TestRecording => ({
  id, scoreId, createdAt, durationSec,
});

const session = (
  id: string,
  scoreId: string,
  at: number,
  extra: Partial<PracticeTimelineSessionSource> = {},
): PracticeTimelineSessionSource => ({
  id, scoreId, at, ...extra,
});

const rating = (total: number, grade: RecordingGrade = 'great'): TestRating => ({ total, grade });

const titles = new Map([['score-a', '曲谱甲'], ['score-b', '曲谱乙']]);

describe('buildPracticeTimelineGroups', () => {
  it('优先按 clipId 配对录音与会话，同一遍练习只显示一行', () => {
    const sessions = [
      session('s1', 'score-a', 1000, { clipId: 'r1', total: 90, durationSec: 35 }),
    ];
    const recordings = [recording('r1', 'score-a', 5000, 40)];
    const ratings = new Map([['r1', rating(90)]]);

    const groups = buildPracticeTimelineGroups(sessions, recordings, ratings, titles);

    expect(groups).toHaveLength(1);
    expect(groups[0].items).toHaveLength(1);
    expect(groups[0].items[0]).toMatchObject({
      kind: 'recording',
      orderNo: 1,
      rating: { total: 90 },
      recording: { id: 'r1' },
      sessionId: 's1',
    });
  });

  it('旧录音按同曲谱 60 分钟窗口一对一兜底配对，有评分的录音不会占用纯播放会话', () => {
    const sessions = [
      session('old-scored', 'score-a', 1000, { total: 80, durationSec: 30 }),
      session('playback', 'score-a', 2000, { durationSec: 25 }),
      session('no-score-session', 'score-a', 10_000, { durationSec: 20 }),
    ];
    const recordings = [
      recording('legacy-scored', 'score-a', 5000, 30),
      recording('legacy-unrated', 'score-a', 12_000, 20),
    ];
    const ratings = new Map([['legacy-scored', rating(80)]]);
    // 时间窗口内的纯播放会话不应被有评分的旧录音占用。
    const groups = buildPracticeTimelineGroups(
      [sessions[0], sessions[1]],
      [recording('legacy-scored', 'score-a', 5000, 30)],
      new Map([['legacy-scored', rating(80)]]),
      titles,
    );
    expect(groups[0].items.map(item => item.kind)).toEqual(['recording', 'playback']);

    const allGroups = buildPracticeTimelineGroups(sessions, recordings, ratings, titles);
    expect(allGroups[0].items.filter(item => item.kind === 'recording')).toHaveLength(2);
    expect(allGroups[0].items.filter(item => item.kind === 'playback')).toHaveLength(1);
    expect(allGroups[0].items.filter(item => item.kind === 'playback')[0]).toMatchObject({
      sessionId: 'playback',
    });
  });

  it('超过 60 分钟窗口的录音不与会话配对，旧录音无会话时仍保留', () => {
    const sessions = [session('s1', 'score-a', 1000, { durationSec: 30 })];
    const recordings = [
      recording('legacy', 'score-a', 1000 + PRACTICE_RECORDING_MATCH_WINDOW_MS + 1, 30),
    ];
    const groups = buildPracticeTimelineGroups(sessions, recordings, new Map(), titles);
    expect(groups[0].items.map(item => item.kind)).toEqual(['recording', 'playback']);
    expect(groups[0].items[0]).toMatchObject({ kind: 'recording', orderNo: 1 });
  });

  it('仅播放曲谱进入分组，仅播放行不占录音序号，组间按最近练习时间倒序', () => {
    const sessions = [
      session('playB', 'score-b', 5000, { durationSec: 120 }),
      session('playA2', 'score-a', 4000, { durationSec: 30 }),
      session('recSession', 'score-a', 2000, { clipId: 'r1' }),
      session('playA1', 'score-a', 1000, { durationSec: 45 }),
    ];
    const recordings = [
      recording('r1', 'score-a', 3500, 40),
      recording('r2', 'score-a', 6000, 50),
    ];
    const ratings = new Map([
      ['r1', rating(90)],
      ['r2', rating(70, 'good')],
    ]);

    const groups = buildPracticeTimelineGroups(sessions, recordings, ratings, titles);

    expect(groups.map(group => group.scoreId)).toEqual(['score-a', 'score-b']);
    expect(groups.map(group => group.scoreTitle)).toEqual(['曲谱甲', '曲谱乙']);
    expect(groups[0].items.map(item => [item.kind, item.at, 'orderNo' in item ? item.orderNo : null])).toEqual([
      ['recording', 6000, 2],
      ['playback', 4000, null],
      ['recording', 3500, 1],
      ['playback', 1000, null],
    ]);
    expect(groups[1].items).toHaveLength(1);
    expect(groups[1].items[0]).toMatchObject({ kind: 'playback', sessionId: 'playB', at: 5000 });
  });

  it('无音频的录音会话保留分数并标记，已清除分数的会话无总分', () => {
    const sessions = [
      session('m1', 'score-a', 1000, { clipId: 'gone', total: 88, durationSec: 50 }),
      session('m2', 'score-a', 2000, { clipId: 'cleared' }),
    ];
    const groups = buildPracticeTimelineGroups(sessions, [], new Map(), titles);
    expect(groups[0].items.map(item => ({
      kind: item.kind,
      at: item.at,
      total: item.kind === 'recording-missing' ? item.total : undefined,
      durationSec: item.durationSec,
      hasOrderNo: 'orderNo' in item,
    }))).toEqual([
      { kind: 'recording-missing', at: 2000, total: undefined, durationSec: undefined, hasOrderNo: false },
      { kind: 'recording-missing', at: 1000, total: 88, durationSec: 50, hasOrderNo: false },
    ]);
  });

  it('删除本地录音后，对应会话保留为无音频记录而不是仅播放', () => {
    const sessions = [session('s1', 'score-a', 1000, { clipId: 'r1', durationSec: 45 })];
    const groups = buildPracticeTimelineGroups(sessions, [], new Map(), titles);
    expect(groups[0].items).toHaveLength(1);
    expect(groups[0].items[0]).toMatchObject({
      kind: 'recording-missing',
      sessionId: 's1',
      durationSec: 45,
    });
  });

  it('已删除曲谱没有标题时分组标题为 undefined', () => {
    const groups = buildPracticeTimelineGroups(
      [session('s1', 'deleted', 1000)],
      [],
      new Map(),
      new Map(),
    );
    expect(groups[0].scoreId).toBe('deleted');
    expect(groups[0].scoreTitle).toBeUndefined();
  });
});

describe('summarizePracticeTimeline', () => {
  it('汇总练习总数、仅播放、录音、无音频录音与累计时长', () => {
    const sessions = [
      session('p1', 'score-a', 1000, { durationSec: 60 }),
      session('p2', 'score-a', 2000, { durationSec: 30 }),
      session('m1', 'score-a', 3000, { clipId: 'gone', total: 70, durationSec: 90 }),
    ];
    const recordings = [recording('r1', 'score-b', 4000, 120)];
    const groups = buildPracticeTimelineGroups(
      sessions,
      recordings,
      new Map([['r1', rating(95)]]),
      titles,
    );
    const items = groups.flatMap(group => group.items);
    expect(summarizePracticeTimeline(items)).toEqual({
      totalCount: 4,
      playbackCount: 2,
      recordingCount: 1,
      missingRecordingCount: 1,
      durationSec: 300,
    });
  });

  it('丢弃负数与非有限时长', () => {
    expect(summarizePracticeTimeline([
      {
        kind: 'playback', key: 's1', scoreId: 'score-a', at: 1, sessionId: 's1', durationSec: -5,
      },
      {
        kind: 'playback', key: 's2', scoreId: 'score-a', at: 2, sessionId: 's2', durationSec: Number.NaN,
      },
    ])).toEqual({
      totalCount: 2,
      playbackCount: 2,
      recordingCount: 0,
      missingRecordingCount: 0,
      durationSec: 0,
    });
  });
});

describe('formatPracticeTotalDuration', () => {
  it('按秒、分、小时分展示累计时长', () => {
    expect(formatPracticeTotalDuration(45)).toBe('45 秒');
    expect(formatPracticeTotalDuration(300)).toBe('5 分');
    expect(formatPracticeTotalDuration(3600)).toBe('1 小时');
    expect(formatPracticeTotalDuration(4980)).toBe('1 小时 23 分');
    expect(formatPracticeTotalDuration(-10)).toBe('0 秒');
  });
});
