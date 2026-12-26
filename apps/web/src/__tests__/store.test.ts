import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { TestStorage } from './test-storage';

const recognition = vi.hoisted(() => ({
  decode: vi.fn<typeof import('../services/ocr/recognitionImage').loadRecognitionImage>(),
  run: vi.fn<typeof import('../services/ocr/browser-engine').recognizeInBrowser>(),
}));
vi.mock('../services/ocr/browser-engine', () => ({ recognizeInBrowser: recognition.run }));
vi.mock('../services/ocr/recognitionImage', async importOriginal => ({
  ...await importOriginal<typeof import('../services/ocr/recognitionImage')>(),
  loadRecognitionImage: recognition.decode,
}));

vi.mock('../adapters/audio/synth', () => {
  return {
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
  };
});
vi.mock('../services/storageLocation', () => ({
  getActiveDirectoryHandle: vi.fn(async () => null),
  getSavedDirectoryHandle: vi.fn(async () => null),
  requestDirectoryPermission: vi.fn(async () => false),
  getStorageLocation: vi.fn(async () => ({ type: 'localStorage' })),
}));

const LIBRARY_KEY = 'hh-jianpu-my-scores';
const DRAFT_KEY = 'hh-jianpu-state';
const source = (title: string, notes = '1 2 3 4') => `---\n标题：${title}\n调号：C\n拍号：4/4\n速度：120\n---\nQ | ${notes} |`;
let storage: TestStorage;
let events: EventTarget;

async function setup() {
  const { useStore } = await import('../store/useStore');
  const library = await import('../services/myScores');
  return { useStore, library };
}

beforeEach(() => {
  vi.resetModules();
  vi.useFakeTimers();
  storage = new TestStorage();
  events = new EventTarget();
  vi.stubGlobal('localStorage', storage);
  vi.stubGlobal('window', events);
  vi.spyOn(console, 'error').mockImplementation(() => undefined);
});

describe('识谱结果保存', () => {
  it('换图后取消旧识别，延迟回调与结果不会覆盖新图', async () => {
    const { useStore } = await setup();
    const image = new File(['image'], 'score.png', { type: 'image/png' });
    const draft = (title: string) => ({ source: source(title), rows: [], issues: [] });
    recognition.decode.mockResolvedValue({
      name: image.name, original: image, preview: image, canvas: { width: 10, height: 10 } as HTMLCanvasElement,
    });
    let finishOld!: (value: ReturnType<typeof draft>) => void;
    recognition.run.mockImplementationOnce(() => new Promise(resolve => { finishOld = resolve; }));
    recognition.run.mockResolvedValueOnce(draft('新图'));
    const pending = useStore.getState().recognizeImage(image);
    await Promise.resolve();
    const options = recognition.run.mock.lastCall?.[1];
    useStore.getState().clearOCRState();
    expect(options?.signal?.aborted).toBe(true);
    await useStore.getState().recognizeImage(image);
    options?.onProgress?.({ stage: 'assemble', label: '旧进度', fraction: 1 });
    finishOld(draft('旧图'));
    await expect(pending).resolves.toBeNull();
    expect(useStore.getState()).toMatchObject({
      ocrStatus: 'done', ocrResult: { source: source('新图') }, ocrProgress: null, ocrError: null,
    });
  });
  it.each(['replace', 'append'] as const)('没有挂载编辑器时，%s 也会立即更新预览并在切谱时保存', async mode => {
    const { useStore, library } = await setup();
    const a = library.createMyScore(source('A'), 'A');
    const b = library.createMyScore(source('B'), 'B');
    const recognized = source('识别结果', '5 6 7 1');
    const expected = mode === 'replace' ? recognized : a.source + '\n\nQ | 5 6 7 1 |';
    useStore.getState().loadMyScore(a.id);
    useStore.setState({ ocrResult: { source: recognized, warnings: [], duration: 1 } });

    useStore.getState().applyOCRResult(mode);
    expect(useStore.getState().source).toBe(expected);
    expect(useStore.getState().score?.measures).toHaveLength(mode === 'replace' ? 1 : 2);
    expect(useStore.getState().parseErrors).toEqual([]);
    useStore.getState().loadMyScore(b.id);
    useStore.getState().loadMyScore(a.id);
    expect(useStore.getState().source).toBe(expected);
    expect(library.loadMyScores()).toHaveLength(2);
  });

  it('保存失败时保留识谱稿，重试成功后可切谱并恢复', async () => {
    const { useStore, library } = await setup();
    const a = library.createMyScore(source('A'), 'A');
    const b = library.createMyScore(source('B'), 'B');
    const recognized = source('识别结果');
    useStore.getState().loadMyScore(a.id);
    storage.failWritesFor = LIBRARY_KEY;
    useStore.setState({ ocrResult: { source: recognized, warnings: [], duration: 1 } });

    useStore.getState().applyOCRResult('replace');
    vi.advanceTimersByTime(2000);
    useStore.getState().loadMyScore(b.id);
    expect(useStore.getState()).toMatchObject({ source: recognized, currentScoreId: a.id, saveStatus: 'error' });

    storage.failWritesFor = null;
    useStore.getState().retrySave();
    vi.resetModules();
    const reloaded = await setup();
    expect(reloaded.useStore.getState()).toMatchObject({ source: recognized, currentScoreId: a.id });
    expect(reloaded.library.loadMyScores()).toHaveLength(2);
  });

  it('新稿已写入曲库但草稿写入失败时，切谱重试不重复建谱', async () => {
    const { useStore, library } = await setup();
    const a = library.createMyScore(source('A'), 'A');
    const recognized = source('识别的新谱');
    storage.failWritesFor = DRAFT_KEY;
    useStore.setState({ ocrResult: { source: recognized, warnings: [], duration: 1 } });

    useStore.getState().applyOCRResult('replace');
    vi.advanceTimersByTime(2000);
    expect(useStore.getState().saveStatus).toBe('error');
    storage.failWritesFor = null;
    useStore.getState().loadMyScore(a.id);
    expect(useStore.getState().currentScoreId).toBe(a.id);
    expect(library.loadMyScores().filter(score => score.source === recognized)).toHaveLength(1);
  });
});
afterEach(() => {
  vi.clearAllTimers();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('播放音色偏好', () => {
  it('保存无声音偏好，并可切回钢琴', async () => {
    const { useStore } = await setup();
    const { player, setInstrument } = useStore.getState();
    setInstrument('silent');
    expect(player.setInstrument).toHaveBeenCalledWith('silent');
    expect(storage.getItem('hh-jianpu-instrument')).toBe('silent');
    setInstrument('natural-piano');
    expect(useStore.getState().instrumentId).toBe('natural-piano');
  });

  it('默认使用钢琴，播放中切换到古典吉他会停止播放并保存偏好', async () => {
    const { useStore } = await setup();
    expect(useStore.getState().instrumentId).toBe('natural-piano');
    await useStore.getState().play();
    const { player, setInstrument } = useStore.getState();
    setInstrument('guitar');
    expect(player.stop).toHaveBeenCalled();
    expect(player.setInstrument).toHaveBeenCalledWith('guitar');
    expect(useStore.getState().instrumentId).toBe('guitar');
    expect(storage.getItem('hh-jianpu-instrument')).toBe('guitar');
  });

  it.each(['missing', 'piano', 'triangle', 'harmonica', 'harmonica-c', 'xiao', 'dizi'])('已下架或未知音色 %s 回退到钢琴，拒绝选择且不打断播放', async (id) => {
    storage.setItem('hh-jianpu-instrument', id);
    const { useStore } = await setup();
    const original = useStore.getState().source;
    expect(useStore.getState().instrumentId).toBe('natural-piano');
    await useStore.getState().play();
    useStore.getState().setInstrument(id);
    expect(useStore.getState().instrumentId).toBe('natural-piano');
    expect(useStore.getState().player.setInstrument).not.toHaveBeenCalled();
    expect(useStore.getState().player.stop).not.toHaveBeenCalled();
    expect(useStore.getState().source).toBe(original);
  });

  it.each(['natural-piano', 'guitar', 'violin'])('恢复已保存的音色偏好 %s', async (id) => {
    storage.setItem('hh-jianpu-instrument', id);
    const { useStore } = await setup();
    expect(useStore.getState().instrumentId).toBe(id);
  });

  it('正式播放的可选音色直接来自 Labs 音色目录', async () => {
    const { HOME_PRESETS, PLAYBACK_INSTRUMENTS, SELECTABLE_TIMBRES } = await import('../services/timbres');
    const { LAB_INSTRUMENTS } = await import('../services/labTimbres');
    [0, 24, 40].forEach((program, i) => expect(HOME_PRESETS[i].load).toBe(LAB_INSTRUMENTS[program].load));
    expect(PLAYBACK_INSTRUMENTS.map(instrument => instrument.label)).toEqual(['钢琴', '古典吉他', '小提琴']);
    SELECTABLE_TIMBRES.forEach(({ voice }, index) => expect(PLAYBACK_INSTRUMENTS[index]).toBe(voice));
  });
});

describe('页面宠物', () => {
  it('默认显示，隐藏状态会持久化并在重新加载后恢复', async () => {
    const { useStore } = await setup();
    expect(useStore.getState().pagePetHidden).toBe(false);

    useStore.getState().setPagePetHidden(true);
    expect(useStore.getState().pagePetHidden).toBe(true);
    expect(storage.getItem('hh-jianpu:page-pet-hidden')).toBe('1');

    vi.resetModules();
    const reloaded = await setup();
    expect(reloaded.useStore.getState().pagePetHidden).toBe(true);

    reloaded.useStore.getState().setPagePetHidden(false);
    expect(reloaded.useStore.getState().pagePetHidden).toBe(false);
    expect(storage.getItem('hh-jianpu:page-pet-hidden')).toBeNull();
  });
});

describe('默认偏好', () => {
  it('桌面新用户默认 4 拍预备拍和「大杯」字号 24', async () => {
    const { useStore } = await setup();
    expect(useStore.getState().playDelay).toBe(4);
    expect(useStore.getState().noteFontSize).toBe(24);
  });

  it('手机布局新用户默认 4 拍预备拍和「演奏」字号 36', async () => {
    Object.assign(events, { matchMedia: () => ({ matches: true }) });
    const { useStore } = await setup();
    expect(useStore.getState().playDelay).toBe(4);
    expect(useStore.getState().noteFontSize).toBe(36);
  });

  it('旧版本保存的 0 在首次升级时迁移为 4 拍', async () => {
    storage.setItem(DRAFT_KEY, JSON.stringify({ source: source('无预备拍'), tempo: 120, playDelay: 0 }));
    const { useStore } = await setup();
    expect(useStore.getState().playDelay).toBe(4);
    expect(storage.getItem('hh-jianpu:play-delay-default-4')).toBe('1');
    expect(JSON.parse(storage.getItem(DRAFT_KEY)!).playDelay).toBe(4);

    vi.resetModules();
    const reloaded = await setup();
    expect(reloaded.useStore.getState().playDelay).toBe(4);
  });

  it('迁移完成后尊重用户明确选择的 0 拍', async () => {
    storage.setItem('hh-jianpu:play-delay-default-4', '1');
    storage.setItem(DRAFT_KEY, JSON.stringify({ source: source('无预备拍'), tempo: 120, playDelay: 0 }));
    const { useStore } = await setup();
    expect(useStore.getState().playDelay).toBe(0);
  });
});

describe('节拍器偏好', () => {
  it('默认开启，关闭后持久化并在重新加载后恢复', async () => {
    const { useStore } = await setup();
    expect(useStore.getState().metronomeEnabled).toBe(true);

    useStore.getState().setMetronomeEnabled(false);
    expect(useStore.getState().metronomeEnabled).toBe(false);
    expect(storage.getItem('hh-jianpu:metronome-enabled')).toBe('0');

    vi.resetModules();
    const reloaded = await setup();
    expect(reloaded.useStore.getState().metronomeEnabled).toBe(false);
    expect(reloaded.useStore.getState().player.setMetronomeEnabled).toHaveBeenLastCalledWith(false);
  });

  it('播放中切换节拍器会停止播放，等待重新起播后生效', async () => {
    const { useStore } = await setup();
    await useStore.getState().play();
    const player = useStore.getState().player;

    useStore.getState().setMetronomeEnabled(false);

    expect(player.stop).toHaveBeenCalled();
    expect(useStore.getState().playbackStatus).toBe('idle');
    expect(player.setMetronomeEnabled).toHaveBeenLastCalledWith(false);
  });
});

describe('新建曲谱', () => {
  it('生成可解析的空白曲谱，不显示解析错误', async () => {
    const { useStore } = await setup();

    useStore.getState().newScore();

    const state = useStore.getState();
    expect(state.source).toContain('Q 1 2 3 1 |');
    expect(state.parseErrors).toEqual([]);
    expect(state.score?.metadata.title).toBe('未命名曲谱');
  });
});

describe('文档保存与切换', () => {
  it('防抖结束前从 A 切到 B，会保存 A 的快照且不会覆盖 B', async () => {
    const { useStore, library } = await setup();
    const a = library.createMyScore(source('A'), 'A');
    const b = library.createMyScore(source('B'), 'B');
    useStore.getState().loadMyScore(a.id);
    useStore.getState().setSource(source('A 修改', '5 6 7 1'));
    useStore.getState().loadMyScore(b.id);
    await vi.advanceTimersByTimeAsync(1500);
    expect(library.findMyScore(a.id)?.source).toBe(source('A 修改', '5 6 7 1'));
    expect(library.findMyScore(b.id)?.source).toBe(source('B'));
    expect(useStore.getState().currentScoreId).toBe(b.id);
    expect(useStore.getState().score?.metadata.title).toBe('B');
  });

  it('快速连续切换、新建和移调另存各自保存独立曲谱', async () => {
    const { useStore, library } = await setup();
    const a = library.createMyScore(source('A'), 'A');
    const b = library.createMyScore(source('B'), 'B');
    useStore.getState().loadMyScore(a.id);
    useStore.getState().setSource(source('A 改'));
    useStore.getState().loadMyScore(b.id);
    useStore.getState().setSource(source('B 改'));
    useStore.getState().newScore();
    useStore.getState().saveAsNewScore(source('移调副本'));
    const copyId = useStore.getState().currentScoreId;
    await vi.advanceTimersByTimeAsync(1500);
    expect(library.findMyScore(a.id)?.title).toBe('A 改');
    expect(library.findMyScore(b.id)?.title).toBe('B 改');
    expect(copyId).not.toBe(a.id);
    expect(copyId).not.toBe(b.id);
    expect(library.findMyScore(copyId!)?.source).toBe(source('移调副本'));
  });

  it('删除正在编辑的曲谱后过期计时器不会使曲谱复活', async () => {
    const { useStore, library } = await setup();
    const a = library.createMyScore(source('A'), 'A');
    useStore.getState().loadMyScore(a.id);
    useStore.getState().setSource(source('A 改'));
    useStore.getState().deleteScore(a.id);
    await vi.advanceTimersByTimeAsync(1500);
    expect(library.findMyScore(a.id)).toBeNull();
    expect(library.loadMyScores()).toHaveLength(0);
  });

  it('pagehide 同步提交最新编辑，不依赖防抖计时器', async () => {
    const { useStore, library } = await setup();
    const a = library.createMyScore(source('A'), 'A');
    useStore.getState().loadMyScore(a.id);
    useStore.getState().setSource(source('离开前编辑'));
    events.dispatchEvent(new Event('pagehide'));
    expect(library.findMyScore(a.id)?.source).toBe(source('离开前编辑'));
  });

  it('启动时将恢复草稿按绑定 ID 回写曲谱库', async () => {
    storage.setItem(LIBRARY_KEY, JSON.stringify([{ id: 'score-a', title: 'A', source: source('A'), createdAt: 1, updatedAt: 1 }]));
    storage.setItem(DRAFT_KEY, JSON.stringify({ source: source('恢复草稿'), currentScoreId: 'score-a', tempo: 120, playDelay: 0 }));
    const { useStore, library } = await setup();
    expect(useStore.getState().currentScoreId).toBe('score-a');
    expect(library.findMyScore('score-a')?.source).toBe(source('恢复草稿'));
  });

  it('本地写入失败时不更新成功时间，保留源码且重试可恢复', async () => {
    const { useStore, library } = await setup();
    const a = library.createMyScore(source('A'), 'A');
    useStore.getState().loadMyScore(a.id);
    storage.failWritesFor = LIBRARY_KEY;
    useStore.getState().setSource(source('失败草稿'));
    await vi.advanceTimersByTimeAsync(1000);
    expect(useStore.getState().saveStatus).toBe('error');
    expect(useStore.getState().lastSavedAt).toBeNull();
    expect(useStore.getState().source).toBe(source('失败草稿'));
    expect(library.findMyScore(a.id)?.source).toBe(source('A'));
    storage.failWritesFor = null;
    useStore.getState().retrySave();
    expect(useStore.getState().saveStatus).toBe('saved');
    expect(library.findMyScore(a.id)?.source).toBe(source('失败草稿'));
  });

  it('解析在 300ms 更新，保存仍独立等待 1000ms', async () => {
    const { useStore, library } = await setup();
    useStore.getState().setSource(source('解析先完成'));
    await vi.advanceTimersByTimeAsync(300);
    const preview = useStore.getState().score;
    expect(preview?.metadata.title).toBe('解析先完成');
    expect(library.loadMyScores()).toHaveLength(0);
    await vi.advanceTimersByTimeAsync(700);
    expect(library.loadMyScores()[0].title).toBe('解析先完成');
    expect(useStore.getState().score).toBe(preview);
  });

  it('刚输入立即播放使用当前源码，暂停恢复不重新加载曲谱', async () => {
    const { useStore } = await setup();
    useStore.getState().setPlayDelay(0);
    useStore.getState().setSource(source('立即播放', '5 5 5 5'));
    await useStore.getState().play();
    const player = useStore.getState().player;
    expect(player.loadScore).toHaveBeenCalledWith(expect.objectContaining({ metadata: expect.objectContaining({ title: '立即播放' }) }));
    useStore.getState().pause();
    await useStore.getState().play();
    expect(player.loadScore).toHaveBeenCalledTimes(1);
    expect(player.play).toHaveBeenCalledTimes(2);
  });

  it('临时调号只用于本次播放，不修改源码、当前曲谱或持久化草稿', async () => {
    const { useStore } = await setup();
    useStore.getState().setPlayDelay(0);
    const originalSource = useStore.getState().source;
    const originalScore = useStore.getState().score!;
    const override = { ...originalScore, metadata: { ...originalScore.metadata, key: 'G' as const } };

    await useStore.getState().play(override);

    expect(useStore.getState().player.loadScore).toHaveBeenCalledWith(override);
    expect(useStore.getState().source).toBe(originalSource);
    expect(useStore.getState().score).toBe(originalScore);
    expect(useStore.getState().currentScoreId).toBeNull();
  });

  it('保存失败时阻止切换，修复存储后仍能保存原稿并进入目标文档', async () => {
    const { useStore, library } = await setup();
    const a = library.createMyScore(source('A'), 'A');
    const b = library.createMyScore(source('B'), 'B');
    useStore.getState().loadMyScore(a.id);
    useStore.getState().setSource(source('不能丢失的原稿'));
    storage.failWritesFor = LIBRARY_KEY;
    useStore.getState().loadMyScore(b.id);
    expect(useStore.getState().currentScoreId).toBe(a.id);
    expect(useStore.getState().source).toBe(source('不能丢失的原稿'));
    expect(useStore.getState().saveStatus).toBe('error');
    storage.failWritesFor = null;
    useStore.getState().loadMyScore(b.id);
    expect(library.findMyScore(a.id)?.source).toBe(source('不能丢失的原稿'));
    expect(useStore.getState().currentScoreId).toBe(b.id);
  });

  it('恢复草稿写入失败不会阻止启动，错误可见且草稿可重试', async () => {
    storage.setItem(LIBRARY_KEY, JSON.stringify([{ id: 'score-a', title: 'A', source: source('A'), createdAt: 1, updatedAt: 1 }]));
    storage.setItem(DRAFT_KEY, JSON.stringify({ source: source('恢复失败的草稿'), currentScoreId: 'score-a', tempo: 120, playDelay: 0 }));
    storage.failWritesFor = LIBRARY_KEY;
    const { useStore, library } = await setup();
    expect(useStore.getState().source).toBe(source('恢复失败的草稿'));
    expect(useStore.getState().saveStatus).toBe('error');
    storage.failWritesFor = null;
    useStore.getState().retrySave();
    expect(library.findMyScore('score-a')?.source).toBe(source('恢复失败的草稿'));
  });

  it('重命名前提交待保存的正文，后续防抖不会覆盖新标题', async () => {
    const { useStore, library } = await setup();
    const a = library.createMyScore(source('A'), 'A');
    useStore.getState().loadMyScore(a.id);
    useStore.getState().setSource(source('A', '7 7 7 7'));
    useStore.getState().renameScore(a.id, '重命名');
    await vi.advanceTimersByTimeAsync(1500);
    expect(library.findMyScore(a.id)?.title).toBe('重命名');
    expect(library.findMyScore(a.id)?.source).toContain('7 7 7 7');
    expect(useStore.getState().source).toContain('重命名');
  });

  it('音频初始化失败可见，停止后清除错误并可重试', async () => {
    const { useStore } = await setup();
    useStore.getState().setPlayDelay(0);
    vi.mocked(useStore.getState().player.play).mockRejectedValueOnce(new Error('Permission denied'));
    await useStore.getState().play();
    expect(useStore.getState().playbackError).toContain('重试');
    expect(useStore.getState().isLoading).toBe(false);
    useStore.getState().stop();
    expect(useStore.getState().playbackError).toBeNull();
    await useStore.getState().play();
    expect(useStore.getState().playbackError).toBeNull();
  });

  it('反复结构诊断会阻止单声部播放并显示修正提示', async () => {
    const { useStore } = await setup();
    useStore.getState().setSourceImmediate('||: 1 2 3 4 | 5 6 7 1 |');
    await useStore.getState().play();
    expect(useStore.getState().parseErrors.some(error => error.message.includes('反复'))).toBe(true);
    expect(useStore.getState().player.play).not.toHaveBeenCalled();
    expect(useStore.getState().playbackError).toContain('反复记号诊断');
  });
});


describe('草稿新旧比较与练习速度', () => {
  it('较旧的恢复草稿不会覆盖目录恢复后的较新曲谱', async () => {
    storage.setItem(LIBRARY_KEY, JSON.stringify([{ id: 'score-a', title: '目录较新版本', source: source('目录较新版本'), createdAt: 1, updatedAt: 200 }]));
    storage.setItem(DRAFT_KEY, JSON.stringify({ source: source('旧草稿'), currentScoreId: 'score-a', sourceUpdatedAt: 100, tempo: 120, playDelay: 0 }));
    const { useStore, library } = await setup();
    expect(useStore.getState().source).toBe(source('目录较新版本'));
    expect(library.findMyScore('score-a')?.source).toBe(source('目录较新版本'));
    expect(JSON.parse(storage.getItem(DRAFT_KEY)!).source).toBe(source('目录较新版本'));
  });

  it('练习倍率改变实际 BPM 而不改源码或原始速度，暂停后继续不再预热', async () => {
    const { useStore } = await setup();
    useStore.getState().setPlayDelay(0);
    const original = useStore.getState().source;
    useStore.getState().setTempo(120);
    useStore.getState().setPracticeSpeed(0.75);
    expect(useStore.getState().tempo).toBe(120);
    expect(useStore.getState().source).toBe(original);
    expect(useStore.getState().player.setTempo).toHaveBeenLastCalledWith(90);
    await useStore.getState().play();
    useStore.getState().pause();
    useStore.getState().setPlayDelay(4);
    await useStore.getState().play();
    expect(useStore.getState().player.startMetronomeWarmup).not.toHaveBeenCalled();
    expect(useStore.getState().player.play).toHaveBeenCalledTimes(2);
  });
});


describe('播放与练习统计', () => {
  it('仅社区曲谱草稿起播的练习会话携带社区曲谱来源，切到本地曲谱后清空', async () => {
    const { useStore, library } = await setup();
    const { loadPracticeSessions } = await import('../services/practiceSessions');
    const communityScoreId = '11111111-1111-4111-8111-111111111111';
    expect(useStore.getState().loadSourceAsDraft(source('社区来源练习'))).toBe(true);
    useStore.getState().setCommunityPracticeScoreId(communityScoreId);
    expect(useStore.getState().communityPracticeScoreId).toBe(communityScoreId);

    const callback = vi.mocked(useStore.getState().player.setStatusChangeCallback).mock.calls[0][0];
    callback('playing');
    const communityLocalId = useStore.getState().currentScoreId;
    expect(communityLocalId).not.toBeNull();
    expect(loadPracticeSessions().sessions.find(session => session.scoreId === communityLocalId)?.communityScoreId)
      .toBe(communityScoreId);

    callback('idle');
    const local = library.createMyScore(source('本地曲谱练习'), '本地曲谱练习');
    useStore.getState().loadMyScore(local.id);
    expect(useStore.getState().communityPracticeScoreId).toBeNull();
    callback('playing');
    expect(loadPracticeSessions().sessions.find(session => session.scoreId === local.id))
      .not.toHaveProperty('communityScoreId');

    callback('idle');
    useStore.getState().setCommunityPracticeScoreId(communityScoreId);
    expect(useStore.getState().loadSourceAsDraft(source('清空来源'))).toBe(true);
    expect(useStore.getState().communityPracticeScoreId).toBeNull();
  });

  it('社区练习来源仅在完整源码哈希一致时生效，源码改动后不计入原社区曲谱', async () => {
    const { useStore } = await setup();
    const { scoreSourceHash } = await import('../services/scoreHash');
    const { loadPracticeSessions } = await import('../services/practiceSessions');
    const communityScoreId = '11111111-1111-4111-8111-111111111111';
    const original = source('社区哈希一致练习');
    const modified = source('社区哈希修改练习');
    const originalHash = scoreSourceHash(original);

    expect(useStore.getState().loadSourceAsDraft(original)).toBe(true);
    useStore.getState().setCommunityPracticeScoreId(communityScoreId, originalHash);
    expect(useStore.getState().communityPracticeSourceHash).toBe(originalHash);
    const callback = vi.mocked(useStore.getState().player.setStatusChangeCallback).mock.calls[0][0];

    useStore.getState().setSourceImmediate(modified);
    callback('playing');
    const localId = useStore.getState().currentScoreId;
    expect(localId).not.toBeNull();
    expect(loadPracticeSessions().sessions.find(session => session.scoreId === localId))
      .not.toHaveProperty('communityScoreId');
    callback('idle');

    vi.setSystemTime(Date.now() + 1);
    useStore.getState().setSourceImmediate(original);
    callback('playing');
    const sessionsAfterMatch = loadPracticeSessions().sessions.filter(session => session.scoreId === localId);
    expect(sessionsAfterMatch).toHaveLength(2);
    expect(sessionsAfterMatch[1].communityScoreId).toBe(communityScoreId);
    callback('idle');

    useStore.getState().setCommunityPracticeScoreId(communityScoreId, 'bad');
    expect(useStore.getState().communityPracticeScoreId).toBeNull();
    expect(useStore.getState().communityPracticeSourceHash).toBeNull();
  });

  it('播放开始时记录一次练习，暂停恢复不重复，重新播放再记一次', async () => {
    const { useStore, library } = await setup();
    const { loadPracticeLog, toPracticeDateKey } = await import('../services/practiceLog');
    const score = library.createMyScore(source('播放练习'), '播放练习');
    useStore.getState().loadMyScore(score.id);

    const callback = vi.mocked(useStore.getState().player.setStatusChangeCallback).mock.calls[0][0];
    callback('playing');
    expect(library.findMyScore(score.id)?.practiceCount).toBe(1);
    expect(loadPracticeLog()[toPracticeDateKey(new Date())]).toBe(1);

    callback('paused');
    callback('playing');
    expect(library.findMyScore(score.id)?.practiceCount).toBe(1);

    callback('idle');
    callback('playing');
    expect(library.findMyScore(score.id)?.practiceCount).toBe(2);
    expect(loadPracticeLog()[toPracticeDateKey(new Date())]).toBe(2);
  });

  it('播放计时累计实际播放时长，暂停期间不计，停止后结算到本次会话', async () => {
    const { useStore, library } = await setup();
    const { loadPracticeSessions } = await import('../services/practiceSessions');
    const score = library.createMyScore(source('计时练习'), '计时练习');
    useStore.getState().loadMyScore(score.id);
    const base = new Date(2026, 11, 19, 10, 0, 0).getTime();
    vi.setSystemTime(base);

    const callback = vi.mocked(useStore.getState().player.setStatusChangeCallback).mock.calls[0][0];
    callback('playing');
    vi.advanceTimersByTime(10_000);
    callback('paused');
    vi.advanceTimersByTime(60_000);
    expect(loadPracticeSessions().sessions.find(session => session.scoreId === score.id)?.durationSec).toBe(10);

    callback('playing');
    vi.advanceTimersByTime(5_000);
    callback('idle');
    const stored = loadPracticeSessions().sessions.filter(session => session.scoreId === score.id);
    expect(stored).toHaveLength(1);
    expect(stored[0].durationSec).toBe(15);
    expect(library.findMyScore(score.id)?.practiceCount).toBe(1);
  });

  it('未保存草稿起播自动进入我的谱子、记录练习，后续编辑不重复建谱', async () => {
    const { useStore, library } = await setup();
    const { loadPracticeLog, toPracticeDateKey } = await import('../services/practiceLog');
    expect(useStore.getState().currentScoreId).toBeNull();
    const draftSource = source('草稿练习');
    useStore.getState().setSource(draftSource);

    const callback = vi.mocked(useStore.getState().player.setStatusChangeCallback).mock.calls[0][0];
    callback('playing');
    const id = useStore.getState().currentScoreId;
    expect(id).not.toBeNull();
    expect(library.findMyScore(id!)).toMatchObject({
      title: '草稿练习',
      source: draftSource,
      practiceCount: 1,
    });
    expect(library.findMyScore(id!)?.lastPracticedAt).toBeGreaterThan(0);
    expect(library.loadMyScores()).toHaveLength(1);
    expect(loadPracticeLog()).toEqual({ [toPracticeDateKey(new Date())]: 1 });
    expect(JSON.parse(storage.getItem(DRAFT_KEY)!).currentScoreId).toBe(id);

    await vi.advanceTimersByTimeAsync(1200);
    expect(library.loadMyScores()).toHaveLength(1);

    callback('paused');
    callback('playing');
    expect(library.findMyScore(id!)?.practiceCount).toBe(1);
    callback('idle');
    callback('playing');
    expect(library.findMyScore(id!)?.practiceCount).toBe(2);
    expect(library.loadMyScores()).toHaveLength(1);
    expect(useStore.getState().currentScoreId).toBe(id);
  });

  it('公共曲谱起播自动创建我的谱子副本并绑定，之后编辑同一首', async () => {
    const { useStore, library } = await setup();
    const lesson = { id: 'bamboo-test', name: '竹笛测试曲目', source: source('竹笛测试曲目') };
    expect(useStore.getState().loadTemplate(lesson)).toBe(true);
    expect(useStore.getState().currentScoreId).toBeNull();
    expect(library.loadMyScores()).toHaveLength(0);

    const callback = vi.mocked(useStore.getState().player.setStatusChangeCallback).mock.calls[0][0];
    callback('playing');
    const id = useStore.getState().currentScoreId!;
    expect(id).not.toBeNull();
    expect(library.findMyScore(id)).toMatchObject({
      title: '竹笛测试曲目',
      source: lesson.source,
      practiceCount: 1,
    });

    useStore.getState().setSource(source('我的竹笛副本', '5 6 7 1'));
    await vi.advanceTimersByTimeAsync(1200);
    expect(library.loadMyScores()).toHaveLength(1);
    expect(useStore.getState().currentScoreId).toBe(id);
    expect(library.findMyScore(id)?.source).toBe(source('我的竹笛副本', '5 6 7 1'));
  });

  it('草稿与已有个人曲谱逐字相同时绑到已有曲谱，不重复创建', async () => {
    const { useStore, library } = await setup();
    const sameSource = source('已有曲谱');
    const existing = library.createMyScore(sameSource, '已有曲谱');
    expect(useStore.getState().loadTemplate({ id: 'same', name: '已有曲谱', source: sameSource })).toBe(true);
    expect(useStore.getState().currentScoreId).toBeNull();

    const callback = vi.mocked(useStore.getState().player.setStatusChangeCallback).mock.calls[0][0];
    callback('playing');
    expect(useStore.getState().currentScoreId).toBe(existing.id);
    expect(library.loadMyScores()).toHaveLength(1);
    expect(library.findMyScore(existing.id)?.practiceCount).toBe(1);
  });

  it('打开曲谱记录上次打开时间，不改变上次编辑时间', async () => {
    const { useStore, library } = await setup();
    const score = library.createMyScore(source('打开记录'), '打开记录');
    const originalUpdatedAt = score.updatedAt;
    vi.setSystemTime(new Date(originalUpdatedAt + 60_000));
    useStore.getState().loadMyScore(score.id);
    const opened = library.findMyScore(score.id)!;
    expect(opened.updatedAt).toBe(originalUpdatedAt);
    expect(opened.lastOpenedAt).toBe(originalUpdatedAt + 60_000);
    expect(useStore.getState().myScores.find(item => item.id === score.id)?.lastOpenedAt)
      .toBe(originalUpdatedAt + 60_000);
  });
});


describe('恢复输入校验', () => {
  it.each(['null', '"broken"', '{"source":42,"tempo":-1}'])('损坏的恢复状态 %s 不阻止启动', async (raw) => {
    storage.setItem(DRAFT_KEY, raw);
    const { useStore } = await setup();
    expect(typeof useStore.getState().source).toBe('string');
    expect(useStore.getState().score).not.toBeNull();
  });
});


describe('部分保存失败重试', () => {
  it('主库写入成功而恢复状态写入失败，重试不会重复创建曲谱', async () => {
    const { useStore, library } = await setup();
    storage.failWritesFor = DRAFT_KEY;
    useStore.getState().setSource(source('恢复状态失败'));
    await vi.advanceTimersByTimeAsync(1000);
    expect(useStore.getState().saveStatus).toBe('error');
    const id = useStore.getState().currentScoreId;
    expect(id).not.toBeNull();
    expect(library.loadMyScores()).toHaveLength(1);
    storage.failWritesFor = null;
    useStore.getState().retrySave();
    expect(useStore.getState().saveStatus).toBe('saved');
    expect(useStore.getState().currentScoreId).toBe(id);
    expect(library.loadMyScores()).toHaveLength(1);
  });
});


describe('双声部编辑与播放入口', () => {
  const duet = 'Q[upper] 1 2 3 4 |\nQ[lower] 1 0 0 1 |';

  it('keeps both voice lines through saving and loading and routes independent mute controls', async () => {
    const { useStore, library } = await setup();
    useStore.getState().setPlayDelay(0);
    useStore.getState().newScore();
    useStore.getState().setSource(duet);
    await vi.advanceTimersByTimeAsync(1200);
    const id = useStore.getState().currentScoreId!;
    expect(library.findMyScore(id)?.source).toBe(duet);
    const backup = library.serializeMyScoresBackup();
    storage.removeItem(LIBRARY_KEY);
    expect(library.importScoreFile(backup).imported).toBe(1);
    expect(library.findMyScore(id)?.source).toBe(duet);
    useStore.getState().setVoiceMuted('lower', true);
    expect(useStore.getState().player.setVoiceMuted).toHaveBeenCalledWith('lower', true);
    expect(useStore.getState().mutedVoices).toEqual(['lower']);
    useStore.getState().setVoiceMuted('lower', false);
    expect(useStore.getState().mutedVoices).toEqual([]);
    useStore.getState().newScore();
    useStore.getState().loadMyScore(id);
    expect(useStore.getState().score?.secondaryVoice?.measures).toHaveLength(1);
    await useStore.getState().play();
    expect(useStore.getState().player.loadScore).toHaveBeenCalledWith(expect.objectContaining({ secondaryVoice: expect.any(Object) }));
  });

  it('blocks playback when either staff has a missing or incomplete measure', async () => {
    const { useStore } = await setup();
    useStore.getState().setSourceImmediate(duet.replace('1 0 0 1', '1 0'));
    await useStore.getState().play();
    expect(useStore.getState().player.play).not.toHaveBeenCalled();
    expect(useStore.getState().playbackError).toContain('双声部');
  });
});

describe('公共曲谱模板加载', () => {
  const lesson = { id: 'bamboo-test', name: '竹笛测试曲目', source: source('竹笛测试曲目') };

  it('加载模板先保存个人原稿并解除绑定，首次编辑创建副本且不会回写原稿', async () => {
    const { useStore, library } = await setup();
    const a = library.createMyScore(source('A'), 'A');
    useStore.getState().loadMyScore(a.id);
    useStore.getState().setSource(source('A 最新编辑'));
    useStore.getState().toggleLoopMode();
    useStore.getState().selectLoopMeasure(1);
    useStore.getState().selectLoopMeasure(2);
    expect(useStore.getState().loopSelection).toEqual({ startMeasure: 1, endMeasure: 2 });
    useStore.setState({ countdownValue: 4, isMetronomeActive: true, currentNoteIndex: 2, activeNoteIndices: [2] });
    expect(useStore.getState().loadTemplate(lesson)).toBe(true);
    expect(library.findMyScore(a.id)?.source).toBe(source('A 最新编辑'));
    expect(library.loadMyScores()).toHaveLength(1);
    expect(useStore.getState()).toMatchObject({
      source: lesson.source, currentScoreId: null, loopSelection: null, loopModeActive: false,
      countdownValue: 0, isMetronomeActive: false, currentNoteIndex: -1, activeNoteIndices: [],
    });
    expect(useStore.getState().player.stop).toHaveBeenCalled();
    expect(useStore.getState().player.stopMetronomeWarmup).toHaveBeenCalled();
    expect(JSON.parse(storage.getItem(DRAFT_KEY)!)).toMatchObject({ source: lesson.source, currentScoreId: null });
    useStore.getState().setSource(source('我的竹笛副本', '5 6 7 1'));
    await vi.advanceTimersByTimeAsync(1200);
    expect(library.loadMyScores()).toHaveLength(2);
    expect(useStore.getState().currentScoreId).not.toBe(a.id);
    expect(library.findMyScore(a.id)?.source).toBe(source('A 最新编辑'));
    expect(lesson.source).toBe(source('竹笛测试曲目'));
  });

  it('模板与副本刷新恢复、移调后仍与原个人曲谱隔离', async () => {
    const { useStore, library } = await setup();
    const a = library.createMyScore(source('A'), 'A');
    useStore.getState().loadMyScore(a.id);
    expect(useStore.getState().loadTemplate(lesson)).toBe(true);
    vi.resetModules();
    const restored = await setup();
    expect(restored.useStore.getState().source).toBe(lesson.source);
    expect(restored.useStore.getState().currentScoreId).toBeNull();
    const { transposeScore, scoreToSource } = await import('@hh-jianpu/core');
    const score = restored.useStore.getState().score!;
    restored.useStore.getState().setSource(scoreToSource(transposeScore(score, 2)));
    await vi.advanceTimersByTimeAsync(1200);
    const copyId = restored.useStore.getState().currentScoreId;
    expect(copyId).not.toBeNull();
    expect(copyId).not.toBe(a.id);
    vi.resetModules();
    const copyRestored = await setup();
    expect(copyRestored.useStore.getState().currentScoreId).toBe(copyId);
    expect(copyRestored.library.findMyScore(a.id)?.source).toBe(source('A'));
  });

  it('个人原稿保存失败返回 false，保留源码和绑定，重试后才能加载模板', async () => {
    const { useStore, library } = await setup();
    const a = library.createMyScore(source('A'), 'A');
    useStore.getState().loadMyScore(a.id);
    useStore.getState().setSource(source('A 未保存修改'));
    storage.failWritesFor = LIBRARY_KEY;
    expect(useStore.getState().loadTemplate(lesson)).toBe(false);
    expect(useStore.getState()).toMatchObject({ source: source('A 未保存修改'), currentScoreId: a.id, saveStatus: 'error' });
    storage.failWritesFor = null;
    expect(useStore.getState().loadTemplate(lesson)).toBe(true);
    expect(library.findMyScore(a.id)?.source).toBe(source('A 未保存修改'));
  });

  it('模板恢复草稿写入失败也不切换当前文档', async () => {
    const { useStore, library } = await setup();
    const a = library.createMyScore(source('A'), 'A');
    useStore.getState().loadMyScore(a.id);
    const previousDraft = storage.getItem(DRAFT_KEY);
    storage.failWritesFor = DRAFT_KEY;
    expect(useStore.getState().loadTemplate(lesson)).toBe(false);
    expect(useStore.getState()).toMatchObject({ source: source('A'), currentScoreId: a.id, saveStatus: 'error' });
    expect(storage.getItem(DRAFT_KEY)).toBe(previousDraft);
    expect(library.loadMyScores()).toHaveLength(1);
  });

  it('连续打开示例时，源码和预览始终对应当前曲目', async () => {
    const { useStore } = await setup();
    const { getLibraryScore } = await import('../services/scoreLibrary');
    for (const id of ['l_mxpsrp0uow3a', 'l_mxpsrp0tx50l', 'l_mxpsrp0s4c7f']) {
      const template = getLibraryScore('examples', id)!;
      expect(useStore.getState().loadTemplate(template)).toBe(true);
      expect(useStore.getState().source).toBe(template.source);
      expect(useStore.getState().score?.metadata.title).toBe(template.name);
      expect(useStore.getState().currentScoreId).toBeNull();
    }
  });

  it('示例和静态竹笛曲谱复用安全模板入口，未知曲目返回 false', async () => {
    const { useStore, library } = await setup();
    const { getLibraryScore } = await import('../services/scoreLibrary');
    const practice = getLibraryScore('bamboo', 'l_mxpsrp0r9hl2')!;
    expect(practice).toBeDefined();
    expect(useStore.getState().loadLibraryScore('bamboo', 'missing')).toBe(false);
    expect(useStore.getState().loadLibraryScore('examples', 'missing')).toBe(false);
    expect(useStore.getState().loadLibraryScore('examples', 'toString')).toBe(false);
    expect(useStore.getState().loadLibraryScore('bamboo', practice.id)).toBe(true);
    expect(useStore.getState().source).toBe(practice.source);
    expect(useStore.getState().parseErrors).toEqual([]);
    expect(useStore.getState().currentScoreId).toBeNull();
    expect(library.loadMyScores()).toHaveLength(0);
    expect(useStore.getState().loadLibraryScore('examples', 'l_mxpsrp0s4c7f')).toBe(true);
    expect(useStore.getState().currentScoreId).toBeNull();
    expect(library.loadMyScores()).toHaveLength(0);
  });

  it('社区曲谱按临时草稿载入编辑页，编辑后才生成我的谱子副本', async () => {
    const { useStore, library } = await setup();
    const a = library.createMyScore(source('A'), 'A');
    useStore.getState().loadMyScore(a.id);
    const community = source('社区曲谱', '3 3 4 5');
    expect(useStore.getState().loadSourceAsDraft(community)).toBe(true);
    expect(useStore.getState()).toMatchObject({ source: community, currentScoreId: null, saveStatus: 'idle' });
    expect(library.loadMyScores()).toHaveLength(1);
    expect(JSON.parse(storage.getItem(DRAFT_KEY)!)).toMatchObject({ source: community, currentScoreId: null });
    useStore.getState().setSource(source('社区曲谱副本', '5 6 7 1'));
    await vi.advanceTimersByTimeAsync(1200);
    expect(library.loadMyScores()).toHaveLength(2);
    expect(useStore.getState().currentScoreId).not.toBe(a.id);
    expect(library.findMyScore(a.id)?.source).toBe(source('A'));
  });
});

describe('循环练习', () => {
  it('点击循环按钮开启后才允许点击小节设置选段', async () => {
    const { useStore } = await setup();

    useStore.getState().selectLoopMeasure(1);
    expect(useStore.getState().loopSelection).toBeNull();

    useStore.getState().toggleLoopMode();
    expect(useStore.getState().loopModeActive).toBe(true);

    useStore.getState().selectLoopMeasure(1);
    expect(useStore.getState().loopSelection).toEqual({ startMeasure: 1, endMeasure: null });
    useStore.getState().selectLoopMeasure(3);
    expect(useStore.getState().loopSelection).toEqual({ startMeasure: 1, endMeasure: 3 });
    expect(useStore.getState().player.setLoopRange).toHaveBeenCalledWith({ startMeasure: 1, endMeasure: 3 });

    useStore.getState().clearLoopSelection();
    expect(useStore.getState().loopSelection).toBeNull();
    expect(useStore.getState().loopModeActive).toBe(false);
    expect(useStore.getState().player.setLoopRange).toHaveBeenLastCalledWith(null);
  });

  it('全曲循环覆盖首尾小节并应用间歇', async () => {
    const { useStore } = await setup();
    const { player, loopWholeScore, score } = useStore.getState();
    const measures = score!.measures;
    loopWholeScore(4);
    const range = { startMeasure: measures[0].number, endMeasure: measures[measures.length - 1].number };
    expect(useStore.getState()).toMatchObject({ loopModeActive: true, loopSelection: range });
    expect(player.setLoopRange).toHaveBeenLastCalledWith(range);
    expect(player.setLoopGapBeats).toHaveBeenCalledWith(4);
  });

  it('长按小节直接开启循环并设置起点，再点终点完成范围', async () => {
    const { useStore } = await setup();
    useStore.getState().setPlayDelay(0);
    await useStore.getState().play();

    useStore.getState().startLoopAt(3);
    expect(useStore.getState().player.stop).toHaveBeenCalled();
    expect(useStore.getState().loopModeActive).toBe(true);
    expect(useStore.getState().loopSelection).toEqual({ startMeasure: 3, endMeasure: null });
    expect(useStore.getState().player.setLoopRange).toHaveBeenCalledWith(null);

    useStore.getState().selectLoopMeasure(6);
    expect(useStore.getState().loopSelection).toEqual({ startMeasure: 3, endMeasure: 6 });
    expect(useStore.getState().player.setLoopRange).toHaveBeenLastCalledWith({ startMeasure: 3, endMeasure: 6 });
  });

  it('关闭循环按钮会清除已设置的选段', async () => {
    const { useStore } = await setup();
    useStore.getState().toggleLoopMode();
    useStore.getState().selectLoopMeasure(2);
    useStore.getState().selectLoopMeasure(4);

    useStore.getState().toggleLoopMode();
    expect(useStore.getState().loopModeActive).toBe(false);
    expect(useStore.getState().loopSelection).toBeNull();
    expect(useStore.getState().player.setLoopRange).toHaveBeenLastCalledWith(null);
  });
});

describe('保存前检测完全相同的曲谱', () => {
  it('改成与另一首逐字一致时不写曲谱库，保留草稿并提示', async () => {
    const { useStore, library } = await setup();
    const a = library.createMyScore(source('A'), 'A');
    const b = library.createMyScore(source('B'), 'B');
    useStore.getState().loadMyScore(a.id);

    useStore.getState().setSource(source('B'));
    await vi.advanceTimersByTimeAsync(1200);

    expect(library.findMyScore(a.id)?.source).toBe(source('A'));
    expect(useStore.getState().saveStatus).toBe('duplicate');
    expect(useStore.getState().duplicateScore).toEqual({ id: b.id, title: 'B' });
    expect(useStore.getState().source).toBe(source('B'));
    expect(JSON.parse(storage.getItem(DRAFT_KEY)!).source).toBe(source('B'));
  });

  it('点击保存可以强制写入并清除重复状态', async () => {
    const { useStore, library } = await setup();
    const a = library.createMyScore(source('A'), 'A');
    const b = library.createMyScore(source('B'), 'B');
    useStore.getState().loadMyScore(a.id);
    useStore.getState().setSource(source('B'));
    await vi.advanceTimersByTimeAsync(1200);

    useStore.getState().forceSave();

    expect(library.findMyScore(a.id)?.source).toBe(source('B'));
    expect(library.findMyScore(b.id)?.source).toBe(source('B'));
    expect(useStore.getState().saveStatus).toBe('saved');
    expect(useStore.getState().duplicateScore).toBeNull();
  });

  it('与自己当前内容一致时正常保存，不会被当成重复', async () => {
    const { useStore, library } = await setup();
    const a = library.createMyScore(source('A'), 'A');
    useStore.getState().loadMyScore(a.id);

    useStore.getState().setSource(source('A'));
    await vi.advanceTimersByTimeAsync(1200);

    expect(useStore.getState().saveStatus).toBe('saved');
    expect(useStore.getState().duplicateScore).toBeNull();
    expect(library.findMyScore(a.id)?.source).toBe(source('A'));
  });

  it('pagehide 时重复内容不写曲谱库，但草稿保留最新源码', async () => {
    const { useStore, library } = await setup();
    const a = library.createMyScore(source('A'), 'A');
    library.createMyScore(source('B'), 'B');
    useStore.getState().loadMyScore(a.id);
    useStore.getState().setSource(source('B'));

    events.dispatchEvent(new Event('pagehide'));

    expect(library.findMyScore(a.id)?.source).toBe(source('A'));
    expect(useStore.getState().saveStatus).toBe('duplicate');
    expect(JSON.parse(storage.getItem(DRAFT_KEY)!).source).toBe(source('B'));
  });

  it('启动恢复遇到重复草稿时不静默写入，仍保留提示', async () => {
    storage.setItem(LIBRARY_KEY, JSON.stringify([
      { id: 'score-a', title: 'A', source: source('A'), createdAt: 1, updatedAt: 1 },
      { id: 'score-b', title: 'B', source: source('B'), createdAt: 1, updatedAt: 1 },
    ]));
    storage.setItem(DRAFT_KEY, JSON.stringify({
      source: source('B'),
      currentScoreId: 'score-a',
      sourceUpdatedAt: 5,
      tempo: 120,
      playDelay: 0,
    }));

    const { useStore, library } = await setup();

    expect(library.findMyScore('score-a')?.source).toBe(source('A'));
    expect(useStore.getState().source).toBe(source('B'));
    expect(useStore.getState().saveStatus).toBe('duplicate');
    expect(useStore.getState().duplicateScore).toEqual({ id: 'score-b', title: 'B' });
  });

  it('重命名后与另一首逐字一致时放弃写入并返回重复标题', async () => {
    const { useStore, library } = await setup();
    const a = library.createMyScore(source('A'), 'A');
    library.createMyScore(source('B'), 'B');

    const result = useStore.getState().renameScore(a.id, 'B');

    expect(result).toEqual({ status: 'duplicate', duplicateTitle: 'B' });
    expect(library.findMyScore(a.id)?.title).toBe('A');
    expect(library.findMyScore(a.id)?.source).toBe(source('A'));
  });

  it('标题和谱文都没有变化时，空重命名不会被已有重复谱误报', async () => {
    const { useStore, library } = await setup();
    const a = library.createMyScore('标题：A\n1 2 3 4', 'A');
    library.createMyScore('标题：A\n1 2 3 4', 'A');

    const result = useStore.getState().renameScore(a.id, 'A');

    expect(result).toEqual({ status: 'saved' });
    expect(library.findMyScore(a.id)?.source).toBe('标题：A\n1 2 3 4');
  });

  it('重复状态下切换曲谱允许离开，并清空提示', async () => {
    const { useStore, library } = await setup();
    const a = library.createMyScore(source('A'), 'A');
    const b = library.createMyScore(source('B'), 'B');
    useStore.getState().loadMyScore(a.id);
    useStore.getState().setSource(source('B'));
    await vi.advanceTimersByTimeAsync(1200);
    expect(useStore.getState().saveStatus).toBe('duplicate');

    useStore.getState().loadMyScore(b.id);

    expect(useStore.getState().currentScoreId).toBe(b.id);
    expect(useStore.getState().saveStatus).not.toBe('duplicate');
    expect(useStore.getState().duplicateScore).toBeNull();
    expect(library.findMyScore(a.id)?.source).toBe(source('A'));
  });

  it('删除提示中的重复曲谱后，下一次保存可以正常写入', async () => {
    const { useStore, library } = await setup();
    const a = library.createMyScore(source('A'), 'A');
    const b = library.createMyScore(source('B'), 'B');
    useStore.getState().loadMyScore(a.id);
    useStore.getState().setSource(source('B'));
    await vi.advanceTimersByTimeAsync(1200);

    useStore.getState().deleteScore(b.id);
    expect(useStore.getState().duplicateScore).toBeNull();
    expect(useStore.getState().saveStatus).not.toBe('duplicate');

    useStore.getState().forceSave();
    expect(library.findMyScore(a.id)?.source).toBe(source('B'));
  });
});

it('暂停后修改源码会结束旧会话，再次播放只加载最新谱面', async () => {
  const { useStore } = await setup();
  const state = useStore.getState;
  state().setPlayDelay(0);
  state().setSourceImmediate(source('A'));
  await state().play();
  state().pause();
  state().setSource(source('B', '4 3 2 1'));
  await state().play();
  expect(vi.mocked(state().player.loadScore).mock.calls.map(([score]) => score.metadata.title))
    .toEqual(['A', 'B']);
});

it('倒计时内改谱会取消旧播放回调', async () => {
  const { useStore } = await setup();
  const state = useStore.getState;
  state().setSourceImmediate(source('A'));
  state().setPlayDelay(4);
  await state().play();
  const [, onComplete] = vi.mocked(state().player.startMetronomeWarmup).mock.calls[0];
  state().setSource(source('B'));
  onComplete();
  expect(state().isLoading).toBe(false);
  expect(state().player.play).not.toHaveBeenCalled();
});
