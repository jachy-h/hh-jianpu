import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { TestStorage } from '../../__tests__/test-storage';

vi.mock('../../services/storageLocation', () => ({
  getActiveDirectoryHandle: vi.fn(async () => null),
  getSavedDirectoryHandle: vi.fn(async () => null),
  requestDirectoryPermission: vi.fn(async () => false),
  getStorageLocation: vi.fn(async () => ({ type: 'localStorage' })),
}));

let storage: TestStorage;

beforeEach(() => {
  vi.resetModules();
  storage = new TestStorage();
  vi.stubGlobal('localStorage', storage);
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('M 站未登录本地曲谱', () => {
  it('未登录时仍可在本地新建与更新曲谱', async () => {
    const { useMStore } = await import('../store');
    useMStore.getState().refreshMyScores();
    expect(useMStore.getState().myScores).toEqual([]);

    const created = useMStore.getState().saveNewLocalScore('Q 1 2 3 4 ||', '游客本地谱');
    expect(created.title).toBe('游客本地谱');
    expect(useMStore.getState().myScores).toHaveLength(1);
    const storedAfterCreate = JSON.parse(storage.getItem('hh-jianpu-my-scores') ?? '[]') as { title: string }[];
    expect(storedAfterCreate.map(score => score.title)).toEqual(['游客本地谱']);

    const updated = useMStore.getState().updateLocalScore(created.id, 'Q 5 6 7 1 ||', '游客改谱');
    expect(updated?.title).toBe('游客改谱');
    expect(useMStore.getState().myScores[0]?.title).toBe('游客改谱');
    const storedAfterUpdate = JSON.parse(storage.getItem('hh-jianpu-my-scores') ?? '[]') as {
      title: string;
      source: string;
    }[];
    expect(storedAfterUpdate[0]).toMatchObject({ title: '游客改谱', source: 'Q 5 6 7 1 ||' });
  });
});
