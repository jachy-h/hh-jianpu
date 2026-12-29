import { beforeEach, describe, expect, it, vi } from 'vitest';
import { TestStorage } from './test-storage';

vi.mock('../adapters/audio/synth', () => ({
  Player: class {
    status = 'idle';
    setTempo = vi.fn();
    setInstrument = vi.fn();
    setNoteHighlightCallback = vi.fn();
    setStatusChangeCallback = vi.fn();
    setLoopRange = vi.fn();
    setLoopGapBeats = vi.fn();
    setVoiceMuted = vi.fn();
    setMetronomeEnabled = vi.fn();
    loadScore = vi.fn();
    play = vi.fn(async () => { this.status = 'playing'; });
    pause = vi.fn(() => { this.status = 'paused'; });
    stop = vi.fn(() => { this.status = 'idle'; });
    stopMetronomeWarmup = vi.fn();
    startMetronomeWarmup = vi.fn(async () => undefined);
  },
}));
vi.mock('../services/storageLocation', () => ({
  getActiveDirectoryHandle: vi.fn(async () => null),
  getSavedDirectoryHandle: vi.fn(async () => null),
  requestDirectoryPermission: vi.fn(async () => false),
  getStorageLocation: vi.fn(async () => ({ type: 'localStorage' })),
}));

const SCORE_ID = '00000000-0000-4000-8000-0000000000a1';
let storage: TestStorage;

beforeEach(() => {
  vi.resetModules();
  storage = new TestStorage();
  vi.stubGlobal('localStorage', storage);
  vi.stubGlobal('window', new EventTarget());
});

describe('订阅副本只读保护', () => {
  it('订阅谱加载后绑定社区练习，确认修改前拒绝源码改动，转 fork 后可编辑', async () => {
    const library = await import('../services/myScores');
    const { scoreSourceHash } = await import('../services/scoreHash');
    const { useStore } = await import('../store/useStore');
    const source = '---\n标题：订阅谱\n调号：C\n拍号：4/4\n速度：120\n---\nQ 1 2 3 4 |';
    const score = library.createMyScore(source, '订阅谱');
    library.setScoreCommunityLink(score.id, {
      scoreId: SCORE_ID, shortId: 'c_0123456789ab', version: 1, role: 'subscriber',
      sourceHash: scoreSourceHash(source),
    });
    useStore.getState().loadMyScore(score.id);
    expect(useStore.getState().communityPracticeScoreId).toBe(SCORE_ID);
    expect(useStore.getState().communityPracticeSourceHash).toBe(scoreSourceHash(source));

    const modified = '---\n标题：订阅谱\n调号：C\n拍号：4/4\n速度：120\n---\nQ 5 6 7 1 |';
    useStore.getState().setSource(modified);
    expect(useStore.getState().source).toBe(source);
    expect(library.findMyScore(score.id)?.source).toBe(source);

    expect(library.forkCommunityScore(score.id)?.community?.role).toBe('fork');
    useStore.getState().setCommunityPracticeScoreId(null);
    useStore.getState().refreshMyScores();
    useStore.getState().setSource(modified);
    expect(useStore.getState().source).toBe(modified);
    // fork 修改后不再以原社区曲谱统计练习。
    expect(useStore.getState().communityPracticeScoreId).toBeNull();
  });
});
