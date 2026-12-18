import { describe, expect, it } from 'vitest';
import {
  buildRecordingGroups,
  buildRecordingOrdinals,
  buildScoreChartPoints,
  nearestScoreChartPoint,
  scoreChartDisplayXPercent,
  summarizeRecordingRatings,
} from '../components/MyRecordings/recordingPresentation';

const record = (id: string, scoreId: string, createdAt: number) => ({ id, scoreId, createdAt });

describe('buildRecordingOrdinals', () => {
  it('同一曲谱按录制时间从早到晚编号', () => {
    const ordinals = buildRecordingOrdinals([
      record('c', 'score-a', 3000),
      record('a', 'score-a', 1000),
      record('b', 'score-a', 2000),
    ]);
    expect(ordinals.get('a')).toBe(1);
    expect(ordinals.get('b')).toBe(2);
    expect(ordinals.get('c')).toBe(3);
  });

  it('不同曲谱分别从第 1 条开始，互不影响', () => {
    const ordinals = buildRecordingOrdinals([
      record('a2', 'score-a', 2000),
      record('b1', 'score-b', 1500),
      record('a1', 'score-a', 1000),
      record('b2', 'score-b', 2500),
    ]);
    expect(ordinals.get('a1')).toBe(1);
    expect(ordinals.get('a2')).toBe(2);
    expect(ordinals.get('b1')).toBe(1);
    expect(ordinals.get('b2')).toBe(2);
  });

  it('时间戳相同时用 id 兜底，编号稳定不重复', () => {
    const first = buildRecordingOrdinals([
      record('b', 'score-a', 1000),
      record('a', 'score-a', 1000),
    ]);
    const second = buildRecordingOrdinals([
      record('a', 'score-a', 1000),
      record('b', 'score-a', 1000),
    ]);
    expect(first.get('a')).toBe(1);
    expect(first.get('b')).toBe(2);
    expect(second.get('a')).toBe(1);
    expect(second.get('b')).toBe(2);
  });

  it('输入顺序不影响结果，且不改动原数组', () => {
    const records = [record('a', 'score-a', 1000), record('b', 'score-a', 2000)];
    const snapshot = [...records];
    buildRecordingOrdinals(records);
    expect(records).toEqual(snapshot);
  });
});

describe('buildRecordingGroups', () => {
  it('按曲谱分组，组间按最近录音倒序、组内按时间倒序，并带上序号与评分', () => {
    const entries = [
      record('a1', 'score-a', 1000),
      record('a2', 'score-a', 4000),
      record('b1', 'score-b', 2000),
      record('a3', 'score-a', 3000),
    ];
    const titles = new Map<string, string>([
      ['score-a', '曲谱甲'],
      ['score-b', '曲谱乙'],
    ]);
    const ratings = new Map([['a2', { total: 92, grade: 'great' as const }]]);

    const groups = buildRecordingGroups(entries, titles, ratings);

    expect(groups.map(group => group.scoreId)).toEqual(['score-a', 'score-b']);
    expect(groups[0].scoreTitle).toBe('曲谱甲');
    expect(groups[0].latestAt).toBe(4000);
    expect(groups[0].items.map(item => [item.entry.id, item.orderNo, item.rating?.total ?? null])).toEqual([
      ['a2', 3, 92],
      ['a3', 2, null],
      ['a1', 1, null],
    ]);
    expect(groups[1].scoreTitle).toBe('曲谱乙');
    expect(groups[1].items[0].orderNo).toBe(1);
  });

  it('曲谱已删除时 scoreTitle 为 undefined', () => {
    const groups = buildRecordingGroups([record('a1', 'deleted', 1000)], new Map(), new Map());
    expect(groups[0].scoreTitle).toBeUndefined();
  });
});

describe('summarizeRecordingRatings', () => {
  it('统计最高分、平均分、最近评分与评分条数', () => {
    expect(summarizeRecordingRatings([92, 78, null, 88, undefined])).toEqual({
      bestTotal: 92,
      averageTotal: 86,
      latestTotal: 92,
      ratedCount: 3,
    });
  });

  it('没有评分时全部为 null 且计数为 0', () => {
    expect(summarizeRecordingRatings([null, undefined])).toEqual({
      bestTotal: null,
      averageTotal: null,
      latestTotal: null,
      ratedCount: 0,
    });
    expect(summarizeRecordingRatings([]).ratedCount).toBe(0);
  });

  it('平均分四舍五入取整', () => {
    expect(summarizeRecordingRatings([90, 81]).averageTotal).toBe(86);
  });
});

describe('buildScoreChartPoints', () => {
  it('只保留有评分的录音，按时间升序排列并换算坐标', () => {
    const points = buildScoreChartPoints([
      { id: 'c', orderNo: 3, createdAt: 3000, total: 70, grade: 'good' },
      { id: 'a', orderNo: 1, createdAt: 1000, total: 100, grade: 'perfect' },
      { id: 'b', orderNo: 2, createdAt: 2000, total: null, grade: null },
      { id: 'd', orderNo: 4, createdAt: 4000, total: 20, grade: 'keep-going' },
    ]);

    expect(points.map(point => point.id)).toEqual(['a', 'c', 'd']);
    expect(points.map(point => point.xPercent)).toEqual([0, 50, 100]);
    expect(points.map(point => point.yPercent)).toEqual([0, 30, 80]);
  });

  it('只有一条评分时居中显示', () => {
    const points = buildScoreChartPoints([
      { id: 'a', orderNo: 1, createdAt: 1000, total: 85, grade: 'great' },
    ]);
    expect(points).toHaveLength(1);
    expect(points[0].xPercent).toBe(50);
    expect(points[0].yPercent).toBeCloseTo(15);
  });

  it('越界分数截断到纵轴上下限', () => {
    const points = buildScoreChartPoints([
      { id: 'high', orderNo: 1, createdAt: 1000, total: 120, grade: 'perfect' },
      { id: 'low', orderNo: 2, createdAt: 2000, total: -10, grade: 'keep-going' },
    ]);
    expect(points[0].yPercent).toBe(0);
    expect(points[1].yPercent).toBe(100);
  });

  it('没有评分时返回空数组', () => {
    expect(buildScoreChartPoints([
      { id: 'a', orderNo: 1, createdAt: 1000, total: null, grade: null },
    ])).toEqual([]);
  });
});

describe('nearestScoreChartPoint', () => {
  const points = buildScoreChartPoints([
    { id: 'a', orderNo: 1, createdAt: 1000, total: 96, grade: 'perfect' },
    { id: 'b', orderNo: 2, createdAt: 2000, total: 88, grade: 'great' },
    { id: 'c', orderNo: 3, createdAt: 3000, total: 72, grade: 'good' },
  ]);

  it('横向位置自动吸附最近节点，不需要正好指在点上', () => {
    expect(scoreChartDisplayXPercent(0)).toBe(5);
    expect(scoreChartDisplayXPercent(50)).toBe(50);
    expect(scoreChartDisplayXPercent(100)).toBe(95);
    expect(nearestScoreChartPoint(points, 8)?.id).toBe('a');
    expect(nearestScoreChartPoint(points, 40)?.id).toBe('b');
    expect(nearestScoreChartPoint(points, 76)?.id).toBe('c');
    expect(nearestScoreChartPoint(points, 100)?.id).toBe('c');
  });

  it('没有节点时返回 null', () => {
    expect(nearestScoreChartPoint([], 50)).toBeNull();
  });
});
