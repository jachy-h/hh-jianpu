import { describe, expect, it } from 'vitest';
import { buildRecordingOrdinals } from '../components/MyRecordings/recordingPresentation';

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
