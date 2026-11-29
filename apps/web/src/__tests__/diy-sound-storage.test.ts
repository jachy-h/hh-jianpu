import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  DIY_SOUND_COLLECTION,
  loadDiySounds,
  saveDiySound,
} from '../features/beat-visualizer-lab/scene3d/diySoundStorage';

const accentId = 'a'.repeat(24);
const weakId = 'b'.repeat(24);
const wav = (marker: string): string => `data:audio/wav;base64,${marker}`;

const installMiniTool = (api: Record<string, unknown>): void => {
  (globalThis as unknown as { window: unknown }).window = {
    xhs: {
      launchOptions: { miniToolEnv: { buildVersion: '9510000' } },
      miniTool: api,
    },
  };
};

describe('diySoundStorage', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  afterEach(() => {
    delete (globalThis as { window?: unknown }).window;
  });

  it('读取云存储中每侧最新的一条记录', async () => {
    const queryCloudStorage = vi.fn().mockResolvedValue({
      items: [
        { id: accentId, content: { kind: 'accent', wav: wav('OLD'), updatedAt: 1 } },
        { id: weakId, content: { kind: 'weak', wav: wav('WEAK'), updatedAt: 2 } },
        { id: 'c'.repeat(24), content: { kind: 'accent', wav: wav('NEW'), updatedAt: 3 } },
      ],
    });
    installMiniTool({ queryCloudStorage, addCloudStorage: vi.fn(), updateCloudStorage: vi.fn() });

    const result = await loadDiySounds();
    expect(result.status).toBe('saved');
    expect(result.accent).toBe(wav('NEW'));
    expect(result.weak).toBe(wav('WEAK'));
    expect(result.accentId).toBe('c'.repeat(24));
    expect(result.weakId).toBe(weakId);
    expect(queryCloudStorage).toHaveBeenCalledWith({ collection: DIY_SOUND_COLLECTION, limit: 20 });
  });

  it('已有记录时整行覆盖，不新增', async () => {
    const updateCloudStorage = vi.fn().mockResolvedValue({
      data: [{ id: accentId, status: 'SUCCESS' }],
    });
    const addCloudStorage = vi.fn();
    installMiniTool({
      queryCloudStorage: vi.fn(),
      addCloudStorage,
      updateCloudStorage,
    });

    const result = await saveDiySound('accent', wav('NEXT'), accentId);
    expect(result).toEqual({ ok: true, id: accentId, status: 'saved' });
    expect(addCloudStorage).not.toHaveBeenCalled();
    expect(updateCloudStorage).toHaveBeenCalledWith({
      collection: DIY_SOUND_COLLECTION,
      items: [{
        id: accentId,
        content: expect.objectContaining({ kind: 'accent', wav: wav('NEXT') }),
      }],
    });
  });

  it('页面尚未加载到记录时先查询再覆盖，避免重复新增', async () => {
    const updateCloudStorage = vi.fn().mockResolvedValue({
      data: [{ id: weakId, status: 'SUCCESS' }],
    });
    const addCloudStorage = vi.fn();
    const queryCloudStorage = vi.fn().mockResolvedValue({
      items: [{ id: weakId, content: { kind: 'weak', wav: wav('OLD'), updatedAt: 1 } }],
    });
    installMiniTool({ queryCloudStorage, addCloudStorage, updateCloudStorage });

    const result = await saveDiySound('weak', wav('NEXT'), null);
    expect(result.ok).toBe(true);
    expect(updateCloudStorage).toHaveBeenCalledWith(expect.objectContaining({
      items: [expect.objectContaining({ id: weakId })],
    }));
    expect(addCloudStorage).not.toHaveBeenCalled();
  });

  it('云存储未授权时返回 unauthorized', async () => {
    installMiniTool({
      queryCloudStorage: vi.fn().mockRejectedValue({ errCode: 1006 }),
      addCloudStorage: vi.fn(),
      updateCloudStorage: vi.fn(),
    });
    const result = await loadDiySounds();
    expect(result.status).toBe('unauthorized');
    expect(result.accent).toBeNull();
  });
});
