import { afterEach, expect, it, vi } from 'vitest';
import { LAB_EXPERIMENTS } from '../features/labs/gallery';
import { markExperimentSeen, readSeenExperiments, SEEN_EXPERIMENTS_KEY } from '../features/labs/seenExperiments';

function browserStorage(values: [string, string][] = []) {
  const entries = new Map(values);
  vi.stubGlobal('window', {
    localStorage: {
      get length() { return entries.size; },
      key: (index: number) => [...entries.keys()][index] ?? null,
      getItem: (key: string) => entries.get(key) ?? null,
      setItem: (key: string, value: string) => entries.set(key, value),
    },
  });
}

afterEach(() => vi.unstubAllGlobals());

it('新浏览器首次访问时把当前所有卡片记为已看', () => {
  browserStorage();
  expect(readSeenExperiments()).toEqual(LAB_EXPERIMENTS.map(item => item.path));
});

it('升级前已有本地使用记录时只提示新增卡片，点进后保持已看', () => {
  browserStorage([['hh-jianpu-state', '{}']]);
  expect(readSeenExperiments()).not.toContain('/labs/melody');
  expect(readSeenExperiments()).toContain('/labs/staff');
  markExperimentSeen('/labs/melody');
  expect(readSeenExperiments()).toContain('/labs/melody');
});

it('有历史卡片清单时只显示之后新增且未打开的卡片', () => {
  browserStorage([[SEEN_EXPERIMENTS_KEY, JSON.stringify(['/labs/staff'])]]);
  expect(readSeenExperiments()).toEqual(['/labs/staff']);
  expect(markExperimentSeen('/labs/melody')).toEqual(['/labs/staff', '/labs/melody']);
});
