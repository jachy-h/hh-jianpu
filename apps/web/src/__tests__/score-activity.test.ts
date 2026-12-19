import { describe, expect, it } from 'vitest';
import { scoreActivityMarker, scoreActivityMarkers } from '../services/scoreActivity';

describe('曲谱活动标记', () => {
  it('编辑和练习取较晚的一项，打开不覆盖两者', () => {
    expect(scoreActivityMarker({ updatedAt: 300, lastOpenedAt: 900, lastPracticedAt: 200 }))
      .toEqual({ kind: 'edited', label: '上次编辑', at: 300 });
    expect(scoreActivityMarker({ updatedAt: 100, lastOpenedAt: 900, lastPracticedAt: 500 }))
      .toEqual({ kind: 'practiced', label: '上次练习', at: 500 });
  });

  it('只有编辑或只有练习时显示对应标记', () => {
    expect(scoreActivityMarker({ updatedAt: 100 }))
      .toEqual({ kind: 'edited', label: '上次编辑', at: 100 });
    expect(scoreActivityMarker({ updatedAt: 0, lastPracticedAt: 300 }))
      .toEqual({ kind: 'practiced', label: '上次练习', at: 300 });
  });

  it('编辑和练习都没有时回退到上次打开', () => {
    expect(scoreActivityMarker({ updatedAt: 0, lastOpenedAt: 400 }))
      .toEqual({ kind: 'opened', label: '上次打开', at: 400 });
    expect(scoreActivityMarker({ updatedAt: 0 })).toBeNull();
  });

  it('编辑和练习同一时间时以练习为准，非法时间被忽略', () => {
    expect(scoreActivityMarker({ updatedAt: 100, lastPracticedAt: 100 }))
      .toEqual({ kind: 'practiced', label: '上次练习', at: 100 });
    expect(scoreActivityMarker({ updatedAt: Number.NaN, lastPracticedAt: 0, lastOpenedAt: 50 }))
      .toEqual({ kind: 'opened', label: '上次打开', at: 50 });
  });

  it('整个列表每种标记最多出现一次，按列表顺序保留第一条', () => {
    const markers = scoreActivityMarkers([
      { id: 'a', updatedAt: 100, lastPracticedAt: 200 },
      { id: 'b', updatedAt: 300 },
      { id: 'c', updatedAt: 400, lastPracticedAt: 500 },
      { id: 'd', updatedAt: 50 },
      { id: 'e', updatedAt: 0, lastOpenedAt: 10 },
      { id: 'f', updatedAt: 0, lastOpenedAt: 20 },
    ]);
    expect([...markers.keys()]).toEqual(['a', 'b', 'e']);
    expect([...markers.values()].map(marker => marker.label)).toEqual([
      '上次练习',
      '上次编辑',
      '上次打开',
    ]);
  });
});
