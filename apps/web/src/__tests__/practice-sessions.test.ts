import { beforeEach, describe, expect, it, vi } from 'vitest';
import { TestDirectory } from './test-directory';
import { TestStorage } from './test-storage';

const directoryMock = vi.hoisted(() => ({ handle: null as unknown, location: 'localStorage' }));
vi.mock('../services/storageLocation', () => ({
  getActiveDirectoryHandle: vi.fn(async () => directoryMock.handle),
  getStorageLocation: vi.fn(async () => ({ type: directoryMock.location })),
}));

const SESSION_FILE = 'hh-jianpu-practice-sessions.json';
const snapshotFile = (sessions: unknown[], baselines: Record<string, unknown> = {}, deleted: Record<string, number> = {}) => JSON.stringify({
  format: 'hh-jianpu-practice-sessions',
  version: 1,
  sessions,
  baselines,
  deleted,
});

let storage: TestStorage;

beforeEach(() => {
  vi.resetModules();
  storage = new TestStorage();
  vi.stubGlobal('localStorage', storage);
  directoryMock.handle = null;
  directoryMock.location = 'localStorage';
});

describe('共享练习会话', () => {
  it('超过两万条时归档旧会话，重读与重复导入均保留历史和最新记录', async () => {
    const practice = await import('../services/practiceSessions');
    const original = Array.from({ length: 19_999 }, (_, index) => ({
      id: `s-${String(index).padStart(5, '0')}`, scoreId: 'score-1', at: 1000 + index, durationSec: 3,
    }));
    practice.mergePracticeSessionsIntoStorage({ sessions: original });
    expect(practice.getDerivedPractice('score-1').practiceCount).toBe(19_999);
    practice.mergePracticeSessionsIntoStorage({ sessions: [{ id: 'at-limit', scoreId: 'score-1', at: 30_000 }] });
    expect(practice.getDerivedPractice('score-1').practiceCount).toBe(20_000);
    const directory = new TestDirectory();
    directoryMock.handle = directory;
    const latest = practice.recordPracticeSessionWithId('score-1', 40_000);
    await practice.scanPracticeSessionsFromFileSystem();
    const disk = JSON.parse(directory.files.get(SESSION_FILE)!);
    expect(disk.version).toBe(2);
    expect(disk.sessions).toHaveLength(20_000);
    expect(disk.archivedSessions[0]).toEqual(['s-00000', 'score-1', 1000, 3]);

    vi.resetModules();
    const restored = await import('../services/practiceSessions');
    expect(restored.loadPracticeSessions().sessions[20_000]?.id).toBe(latest.sessionId);
    expect(Object.values(restored.practiceSessionDays()).reduce((sum, day) => sum + day, 0)).toBe(20_001);
    const merged = restored.mergePracticeSessionsIntoStorage({ sessions: [original[0]] });
    expect(merged.sessions).toHaveLength(20_001);
    expect(merged.sessions[0].durationSec).toBe(3);
    restored.deletePracticeForScore('score-1');
    restored.mergePracticeSessionsIntoStorage(disk);
    expect(restored.getDerivedPractice('score-1').practiceCount).toBe(0);
  });
  it('慢速目录读取期间更新的时长同时保留在浏览器和目录', async () => {
    const sessions = await import('../services/practiceSessions');
    const directory = new TestDirectory();
    directoryMock.handle = directory;
    let startRead!: () => void;
    let finishRead!: () => void;
    const reading = new Promise<void>(resolve => { startRead = resolve; });
    const resumeRead = new Promise<void>(resolve => { finishRead = resolve; });
    const readFile = directory.getFileHandle.bind(directory);
    vi.spyOn(directory, 'getFileHandle').mockImplementationOnce(async (name, options) => {
      startRead();
      await resumeRead;
      return readFile(name, options);
    });

    const { sessionId } = sessions.recordPracticeSessionWithId('score-1', 1000);
    await reading;
    sessions.updatePracticeSessionDuration(sessionId, 42);
    finishRead();
    await sessions.scanPracticeSessionsFromFileSystem();
    expect(sessions.loadPracticeSessions().sessions).toMatchObject([{ id: sessionId, durationSec: 42 }]);
    expect(JSON.parse(directory.files.get(SESSION_FILE)!).sessions).toMatchObject([{ id: sessionId, durationSec: 42 }]);
  });

  it('读盘期间切换目录时不合并旧目录记录，也不回写旧目录', async () => {
    const sessions = await import('../services/practiceSessions');
    const oldDirectory = new TestDirectory();
    const newDirectory = new TestDirectory();
    const original = snapshotFile([{ id: 'old-event', scoreId: 'old-score', at: 1000 }]);
    oldDirectory.files.set(SESSION_FILE, original);
    directoryMock.handle = oldDirectory;
    const readFile = oldDirectory.getFileHandle.bind(oldDirectory);
    vi.spyOn(oldDirectory, 'getFileHandle').mockImplementationOnce(async (name, options) => {
      directoryMock.handle = newDirectory;
      return readFile(name, options);
    });

    await sessions.scanPracticeSessionsFromFileSystem();
    expect(sessions.loadPracticeSessions().sessions).toEqual([]);
    expect(oldDirectory.files.get(SESSION_FILE)).toBe(original);
    expect(newDirectory.files.has(SESSION_FILE)).toBe(false);
  });

  it('撤销目录授权后保留本机会话，授权恢复后重试备份', async () => {
    const sessions = await import('../services/practiceSessions');
    const directory = new TestDirectory();
    directoryMock.location = 'fileSystem';
    directoryMock.handle = directory;
    const readFile = directory.getFileHandle.bind(directory);
    vi.spyOn(directory, 'getFileHandle').mockImplementationOnce(async (name, options) => {
      directoryMock.handle = null;
      return readFile(name, options);
    });

    const { sessionId } = sessions.recordPracticeSessionWithId('score-1', 1000);
    await sessions.syncPracticeSessionsToFileSystem();
    expect(sessions.getPracticeDirectoryError()?.permissionDenied).toBe(true);
    expect(sessions.loadPracticeSessions().sessions[0]?.id).toBe(sessionId);
    expect(directory.files.has(SESSION_FILE)).toBe(false);

    directoryMock.handle = directory;
    await sessions.syncPracticeSessionsToFileSystem();
    expect(sessions.getPracticeDirectoryError()).toBeNull();
    expect(JSON.parse(directory.files.get(SESSION_FILE)!).sessions[0].id).toBe(sessionId);
  });

  it('写盘时清除评分和删除曲谱，完成后目录保留删除结果', async () => {
    const sessions = await import('../services/practiceSessions');
    const directory = new TestDirectory();
    directoryMock.handle = directory;
    const readFile = directory.getFileHandle.bind(directory);
    sessions.recordPracticeSessionWithId('score-deleted', 1000);
    const scored = sessions.recordPracticeSessionWithId('score-kept', 2000);
    sessions.attachPracticeScore('score-kept', 92, 2000, 'clip');
    let changedDuringWrite = false;
    vi.spyOn(directory, 'getFileHandle').mockImplementation(async (name, options) => {
      const handle = await readFile(name, options);
      return {
        ...handle,
        createWritable: async () => {
          const writer = await handle.createWritable();
          return {
            ...writer,
            write: async (content: string | Blob) => {
              await writer.write(content);
              if (changedDuringWrite) return;
              changedDuringWrite = true;
              sessions.clearPracticeScoreForRecording('score-kept', 2000, 'clip');
              sessions.deletePracticeForScore('score-deleted');
            },
          };
        },
      };
    });
    const snapshot = await sessions.scanPracticeSessionsFromFileSystem();
    const disk = JSON.parse(directory.files.get(SESSION_FILE)!);
    expect(changedDuringWrite).toBe(true);
    expect(disk.sessions).toEqual(snapshot.sessions);
    expect(snapshot.sessions.map(item => item.id)).toEqual([scored.sessionId]);
    expect(disk.sessions[0]).not.toHaveProperty('total');
    expect(disk.sessions[0]).toHaveProperty('scoreClearedAt');
    expect(disk.deleted).toHaveProperty('score-deleted');
  });

  it('新会话固定本地练习日期，合并、评分补写和恢复都保留原日期', async () => {
    const sessions = await import('../services/practiceSessions');
    const at = new Date(2026, 11, 10, 23, 30).getTime();
    const { sessionId } = sessions.recordPracticeSessionWithId('score-1', at);
    let session = sessions.loadPracticeSessions().sessions.find(item => item.id === sessionId);
    expect(session?.practiceDate).toBe('2026-12-10');
    sessions.updatePracticeSessionDuration(sessionId, 42);
    sessions.attachPracticeScore('score-1', 88, at, 'clip-1');
    sessions.clearPracticeScoreForRecording('score-1', at, 'clip-1');
    session = sessions.loadPracticeSessions().sessions.find(item => item.id === sessionId);
    expect(session?.practiceDate).toBe('2026-12-10');
    expect(session?.scoreClearedAt).toBeDefined();
    sessions.mergePracticeSessionsIntoStorage({
      sessions: [{ id: 'merged-old', scoreId: 'score-2', at: new Date(2026, 11, 11, 0, 30).getTime(), practiceDate: '2026-12-10' }],
    });
    expect(sessions.practiceSessionDays()).toEqual({ '2026-12-10': 2 });
  });

  it('基线取升级前次数，新会话精确累加，并按本地日期汇总热力图', async () => {
    const sessions = await import('../services/practiceSessions');
    const at = new Date(2026, 11, 8, 10, 0).getTime();
    sessions.ensurePracticeBaseline({ id: 'score-1', practiceCount: 5, lastPracticedAt: at - 1000 });
    sessions.recordPracticeSession('score-1', at);

    expect(sessions.getDerivedPractice('score-1')).toEqual({ practiceCount: 6, lastPracticedAt: at });
    expect(sessions.practiceSessionDays()).toEqual({ '2026-12-08': 1 });
  });

  it('同一份会话重复写盘不会重复计数', async () => {
    const sessions = await import('../services/practiceSessions');
    const directory = new TestDirectory();
    directoryMock.handle = directory;
    sessions.recordPracticeSession('score-1', 1000);
    await sessions.syncPracticeSessionsToFileSystem();
    await sessions.syncPracticeSessionsToFileSystem();
    expect(sessions.getDerivedPractice('score-1').practiceCount).toBe(1);
    expect(JSON.parse(directory.files.get(SESSION_FILE) ?? '{}').sessions).toHaveLength(1);
  });

  it('读取目录会话并与本地合并：两端练习都累计，基线取较大值', async () => {
    const sessions = await import('../services/practiceSessions');
    const directory = new TestDirectory();
    directoryMock.handle = directory;
    directory.files.set(SESSION_FILE, snapshotFile(
      [{ id: 'remote-1', scoreId: 'score-1', at: 2000 }],
      { 'score-1': { count: 2, lastPracticedAt: 1, seededAt: 1 } },
    ));

    sessions.ensurePracticeBaseline({ id: 'score-1', practiceCount: 4 });
    sessions.recordPracticeSession('score-1', 1000);
    await sessions.scanPracticeSessionsFromFileSystem();

    expect(sessions.getDerivedPractice('score-1')).toEqual({ practiceCount: 6, lastPracticedAt: 2000 });
  });

  it('合并后的旧 ID 会话归到 canonical，基线取较大值', async () => {
    const sessions = await import('../services/practiceSessions');
    const aliases = await import('../services/scoreAliases');
    sessions.ensurePracticeBaseline({ id: 'score-old', practiceCount: 2 });
    sessions.recordPracticeSession('score-old', 1000);
    sessions.ensurePracticeBaseline({ id: 'score-new', practiceCount: 3 });
    sessions.recordPracticeSession('score-new', 2000);

    aliases.saveScoreAliases({ 'score-old': 'score-new' });

    expect(sessions.getDerivedPractice('score-new')).toEqual({ practiceCount: 5, lastPracticedAt: 2000 });
  });

  it('删除曲谱时清除会话与基线，并把删除记录写进共享文件', async () => {
    const sessions = await import('../services/practiceSessions');
    const directory = new TestDirectory();
    directoryMock.handle = directory;
    sessions.ensurePracticeBaseline({ id: 'score-1', practiceCount: 2 });
    sessions.recordPracticeSession('score-1', 1000);
    sessions.recordPracticeSession('score-1', 2000);

    sessions.deletePracticeForScore('score-1');
    await sessions.syncPracticeSessionsToFileSystem();

    expect(sessions.getDerivedPractice('score-1').practiceCount).toBe(0);
    const file = JSON.parse(directory.files.get(SESSION_FILE) ?? '{}');
    expect(file.sessions).toHaveLength(0);
    expect(file.deleted['score-1']).toBeTypeOf('number');
  });

  it('合并两份快照时按会话 ID 去重，删除记录取并集', async () => {
    const sessions = await import('../services/practiceSessions');
    const base = {
      sessions: [{ id: 'a', scoreId: 'score-1', at: 1 }],
      baselines: { 'score-1': { count: 2, lastPracticedAt: 1, seededAt: 1 } },
      deleted: {},
    };
    const merged = sessions.mergePracticeSessions(base, {
      sessions: [{ id: 'a', scoreId: 'score-1', at: 1 }, { id: 'b', scoreId: 'score-1', at: 2 }],
      baselines: { 'score-1': { count: 5, lastPracticedAt: 2, seededAt: 2 } },
      deleted: { 'score-2': 3 },
    });
    expect(merged.sessions.map(session => session.id)).toEqual(['a', 'b']);
    expect(merged.baselines['score-1'].count).toBe(5);
    expect(merged.deleted).toEqual({ 'score-2': 3 });
  });

  it('录音评分补写到最近的练习会话，不重复计次', async () => {
    const sessions = await import('../services/practiceSessions');
    sessions.recordPracticeSession('score-1', 1000);
    sessions.recordPracticeSession('score-1', 10_000);

    expect(sessions.attachPracticeScore('score-1', 88, 20_000)).toBe(true);
    expect(sessions.getDerivedPractice('score-1').practiceCount).toBe(2);

    const stored = sessions.loadPracticeSessions().sessions;
    expect(stored.find(session => session.at === 10_000)?.total).toBe(88);
    expect(stored.find(session => session.at === 1000)?.total).toBeUndefined();
  });

  it('评分不会挂到超出一小时、别的曲谱或不合法分数上', async () => {
    const sessions = await import('../services/practiceSessions');
    sessions.recordPracticeSession('score-1', 1000);
    sessions.recordPracticeSession('score-2', 10_000_000);

    expect(sessions.attachPracticeScore('score-1', 90, 1000 + 60 * 60 * 1000 + 1)).toBe(false);
    // 只有别的曲谱有够近的会话时也不能借用。
    expect(sessions.attachPracticeScore('score-1', 90, 10_000_000)).toBe(false);
    expect(sessions.attachPracticeScore('score-1', 400, 1500)).toBe(false);
    expect(sessions.loadPracticeSessions().sessions.every(session => session.total === undefined)).toBe(true);
  });

  it('合并同一会话时保留已经算出的评分', async () => {
    const sessions = await import('../services/practiceSessions');
    const merged = sessions.mergePracticeSessions(
      { sessions: [{ id: 'a', scoreId: 'score-1', at: 1, total: 90 }], baselines: {}, deleted: {} },
      { sessions: [{ id: 'a', scoreId: 'score-1', at: 1 }], baselines: {}, deleted: {} },
    );
    expect(merged.sessions[0].total).toBe(90);
  });

  it('读取会话时把评分取整并丢弃越界值', async () => {
    storage.setItem('hh-jianpu-practice-sessions', JSON.stringify({
      sessions: [
        { id: 'a', scoreId: 'score-1', at: 1000, total: 88.6 },
        { id: 'b', scoreId: 'score-1', at: 2000, total: 200 },
        { id: 'c', scoreId: 'score-1', at: 3000, total: '90' },
      ],
      baselines: {},
      deleted: {},
    }));

    const sessions = await import('../services/practiceSessions');
    expect(sessions.loadPracticeSessions().sessions.map(session => session.total)).toEqual([89, undefined, undefined]);
  });

  it('删除录音分数时按录音 ID 清除评分，保留练习次数且不重复清除', async () => {
    const sessions = await import('../services/practiceSessions');
    sessions.recordPracticeSession('score-1', 1000);
    sessions.recordPracticeSession('score-1', 10_000);

    expect(sessions.attachPracticeScore('score-1', 88, 20_000, 'clip-1')).toBe(true);
    expect(sessions.loadPracticeSessions().sessions.find(session => session.at === 10_000))
      .toMatchObject({ total: 88, clipId: 'clip-1' });

    expect(sessions.clearPracticeScoreForRecording('score-1', 20_000, 'clip-1')).toBe(true);
    const stored = sessions.loadPracticeSessions().sessions;
    expect(stored.find(session => session.at === 10_000)?.total).toBeUndefined();
    expect(stored.find(session => session.at === 10_000)?.scoreClearedAt).toBeTypeOf('number');
    expect(sessions.getDerivedPractice('score-1').practiceCount).toBe(2);

    expect(sessions.attachPracticeScore('score-1', 99, 20_000, 'clip-1')).toBe(false);
    expect(sessions.clearPracticeScoreForRecording('score-1', 20_000, 'clip-1')).toBe(false);
    expect(sessions.loadPracticeSessions().sessions.find(session => session.at === 10_000)?.total).toBeUndefined();
  });

  it('旧录音没有 clipId 时按补分时间兜底，且不误清新录音的分数', async () => {
    const sessions = await import('../services/practiceSessions');
    sessions.recordPracticeSession('score-1', 1000);
    expect(sessions.attachPracticeScore('score-1', 80, 2000)).toBe(true);
    sessions.recordPracticeSession('score-1', 100_000);
    expect(sessions.attachPracticeScore('score-1', 90, 101_000, 'clip-2')).toBe(true);

    expect(sessions.clearPracticeScoreForRecording('score-1', 2000, 'legacy-clip')).toBe(true);
    const stored = sessions.loadPracticeSessions().sessions;
    expect(stored.find(session => session.at === 1000)?.total).toBeUndefined();
    expect(stored.find(session => session.at === 1000)?.scoreClearedAt).toBeTypeOf('number');
    expect(stored.find(session => session.at === 100_000)).toMatchObject({ total: 90, clipId: 'clip-2' });
    expect(sessions.getDerivedPractice('score-1').practiceCount).toBe(2);
  });

  it('合并时清除标记优先于另一环境的旧分数', async () => {
    const sessions = await import('../services/practiceSessions');
    const scored = {
      sessions: [{ id: 'a', scoreId: 'score-1', at: 1, total: 90, clipId: 'clip-1' }],
      baselines: {},
      deleted: {},
    };
    const cleared = {
      sessions: [{ id: 'a', scoreId: 'score-1', at: 1, clipId: 'clip-1', scoreClearedAt: 100 }],
      baselines: {},
      deleted: {},
    };
    for (const merged of [
      sessions.mergePracticeSessions(scored, cleared),
      sessions.mergePracticeSessions(cleared, scored),
    ]) {
      expect(merged.sessions[0]).toMatchObject({
        id: 'a',
        clipId: 'clip-1',
        scoreClearedAt: 100,
      });
      expect(merged.sessions[0].total).toBeUndefined();
    }
  });

  it('读取会话时清理已删分数的旧 total 与不合法的关联字段', async () => {
    storage.setItem('hh-jianpu-practice-sessions', JSON.stringify({
      sessions: [
        { id: 'a', scoreId: 'score-1', at: 1000, total: 88, clipId: 'clip-1', scoreClearedAt: 2000 },
        { id: 'b', scoreId: 'score-1', at: 2000, total: 70, clipId: 'bad id', scoreClearedAt: -1 },
      ],
      baselines: {},
      deleted: {},
    }));

    const sessions = await import('../services/practiceSessions');
    const [cleared, kept] = sessions.loadPracticeSessions().sessions;
    expect(cleared).toMatchObject({ clipId: 'clip-1', scoreClearedAt: 2000 });
    expect(cleared.total).toBeUndefined();
    expect(kept).toMatchObject({ total: 70 });
    expect(kept.clipId).toBeUndefined();
    expect(kept.scoreClearedAt).toBeUndefined();
  });

  it('清除分数后同步到目录，目录中的旧评分快照不会复活分数', async () => {
    const sessions = await import('../services/practiceSessions');
    sessions.recordPracticeSession('score-1', 1000);
    sessions.attachPracticeScore('score-1', 88, 2000, 'clip-1');
    const scored = sessions.loadPracticeSessions().sessions.find(session => session.clipId === 'clip-1');
    if (!scored) throw new Error('未找到带录音 ID 的练习会话');
    expect(scored.total).toBe(88);
    sessions.clearPracticeScoreForRecording('score-1', 2000, 'clip-1');

    const directory = new TestDirectory();
    directoryMock.handle = directory;
    directory.files.set(SESSION_FILE, snapshotFile([scored]));
    await sessions.syncPracticeSessionsToFileSystem();

    const file = JSON.parse(directory.files.get(SESSION_FILE) ?? '{}');
    const written = file.sessions.find((session: { scoreId: string }) => session.scoreId === 'score-1');
    expect(written.total).toBeUndefined();
    expect(written.scoreClearedAt).toBeTypeOf('number');
  });
});

describe('练习会话的社区曲谱来源', () => {
  const COMMUNITY_SCORE = '11111111-1111-4111-8111-111111111111';

  it('记录时只接受标准 UUID 并规范为小写，旧会话缺省兼容', async () => {
    const sessions = await import('../services/practiceSessions');
    sessions.recordPracticeSession('score-1', 1000, COMMUNITY_SCORE.toUpperCase());
    sessions.recordPracticeSession('score-2', 2000, 'not-a-uuid');
    sessions.recordPracticeSession('score-3', 3000);

    const stored = sessions.loadPracticeSessions().sessions;
    expect(stored[0].communityScoreId).toBe(COMMUNITY_SCORE);
    expect(stored[1]).not.toHaveProperty('communityScoreId');
    expect(stored[2]).not.toHaveProperty('communityScoreId');
  });

  it('合并与清除分数时保留来源，非法来源在读取时丢弃', async () => {
    const sessions = await import('../services/practiceSessions');
    sessions.recordPracticeSessionWithId('score-1', 1000, COMMUNITY_SCORE);
    sessions.recordPracticeSessionWithId('score-1', 2000);
    sessions.attachPracticeScore('score-1', 88, 3000, 'clip-1');

    const stored = sessions.loadPracticeSessions().sessions;
    const second = stored.find(session => session.at === 2000);
    expect(second?.communityScoreId).toBeUndefined();
    expect(second?.clipId).toBe('clip-1');
    expect(sessions.clearPracticeScoreForRecording('score-1', 3000, 'clip-1')).toBe(true);
    expect(sessions.loadPracticeSessions().sessions.find(session => session.at === 2000)?.communityScoreId)
      .toBeUndefined();

    // 清除有来源会话的评分后，来源仍保留。
    sessions.attachPracticeScore('score-1', 90, 1000 + 500);
    expect(sessions.clearPracticeScoreForRecording('score-1', 1500)).toBe(true);
    const cleared = sessions.loadPracticeSessions().sessions.find(session => session.at === 1000);
    expect(cleared?.communityScoreId).toBe(COMMUNITY_SCORE);
    expect(cleared?.total).toBeUndefined();

    const merged = sessions.mergePracticeSessions(
      { sessions: [{ id: 'a', scoreId: 'score-1', at: 1 }], baselines: {}, deleted: {} },
      { sessions: [{ id: 'a', scoreId: 'score-1', at: 1, communityScoreId: COMMUNITY_SCORE }], baselines: {}, deleted: {} },
    );
    expect(merged.sessions[0].communityScoreId).toBe(COMMUNITY_SCORE);

    storage.setItem('hh-jianpu-practice-sessions', JSON.stringify({
      sessions: [
        { id: 'ok', scoreId: 'score-1', at: 1000, communityScoreId: COMMUNITY_SCORE },
        { id: 'bad', scoreId: 'score-1', at: 2000, communityScoreId: 'bad' },
      ],
      baselines: {},
      deleted: {},
    }));
    const loaded = sessions.loadPracticeSessions().sessions;
    expect(loaded.find(session => session.id === 'ok')?.communityScoreId).toBe(COMMUNITY_SCORE);
    expect(loaded.find(session => session.id === 'bad')).not.toHaveProperty('communityScoreId');
  });

  it('为本地曲谱已有会话回填缺失的社区来源，不覆盖已有来源或其他曲谱', async () => {
    const sessions = await import('../services/practiceSessions');
    const otherCommunity = '22222222-2222-4222-8222-222222222222';
    sessions.recordPracticeSession('score-1', 1000);
    sessions.recordPracticeSession('score-1', 2000, otherCommunity);
    sessions.recordPracticeSession('score-1', 3000);
    sessions.recordPracticeSession('score-2', 4000);

    expect(sessions.attachCommunityScoreToPracticeSessions('score-1', COMMUNITY_SCORE)).toBe(true);
    const stored = sessions.loadPracticeSessions().sessions;
    expect(stored.filter(session => session.scoreId === 'score-1').map(session => session.communityScoreId))
      .toEqual([COMMUNITY_SCORE, otherCommunity, COMMUNITY_SCORE]);
    expect(stored.find(session => session.scoreId === 'score-2')).not.toHaveProperty('communityScoreId');

    expect(sessions.attachCommunityScoreToPracticeSessions('score-1', COMMUNITY_SCORE)).toBe(false);
    expect(sessions.attachCommunityScoreToPracticeSessions('score-1', 'bad')).toBe(false);
    expect(sessions.loadPracticeSessions().sessions.filter(session => session.scoreId === 'score-1')
      .map(session => session.communityScoreId)).toEqual([COMMUNITY_SCORE, otherCommunity, COMMUNITY_SCORE]);
  });
});

describe('练习时长记录', () => {
  it('按会话累计并更新时长，只增不减，兼容旧会话缺省时长', async () => {
    const sessions = await import('../services/practiceSessions');
    const recorded = sessions.recordPracticeSessionWithId('score-1', 1000);
    expect(recorded.sessionId).toBeTruthy();
    expect(sessions.updatePracticeSessionDuration(recorded.sessionId, 12.6)).not.toBeNull();
    expect(sessions.loadPracticeSessions().sessions[0].durationSec).toBe(13);

    sessions.updatePracticeSessionDuration(recorded.sessionId, 5);
    expect(sessions.loadPracticeSessions().sessions[0].durationSec).toBe(13);

    sessions.recordPracticeSession('score-1', 2000);
    expect(sessions.loadPracticeSessions().sessions[1].durationSec).toBeUndefined();
    expect(sessions.getDerivedPractice('score-1').practiceCount).toBe(2);

    expect(sessions.updatePracticeSessionDuration(recorded.sessionId, -1)).toBeNull();
    expect(sessions.updatePracticeSessionDuration(recorded.sessionId, 24 * 60 * 60 + 1)).toBeNull();
    expect(sessions.updatePracticeSessionDuration('missing', 10)).toBeNull();
    expect(sessions.updatePracticeSessionDuration(recorded.sessionId, 0)).toBeNull();
  });

  it('合并同一会话时取较大时长，耐清除分数分支', async () => {
    const sessions = await import('../services/practiceSessions');
    const base = {
      sessions: [{ id: 'a', scoreId: 'score-1', at: 1, durationSec: 20, total: 88 }],
      baselines: {},
      deleted: {},
    };
    const incoming = {
      sessions: [{ id: 'a', scoreId: 'score-1', at: 1, durationSec: 35 }],
      baselines: {},
      deleted: {},
    };
    for (const merged of [
      sessions.mergePracticeSessions(base, incoming),
      sessions.mergePracticeSessions(incoming, base),
    ]) {
      expect(merged.sessions[0].durationSec).toBe(35);
    }
    const cleared = sessions.mergePracticeSessions(
      base,
      { sessions: [{ id: 'a', scoreId: 'score-1', at: 1, scoreClearedAt: 100 }], baselines: {}, deleted: {} },
    );
    expect(cleared.sessions[0]).toMatchObject({ durationSec: 20, scoreClearedAt: 100 });
    expect(cleared.sessions[0].total).toBeUndefined();
  });

  it('练习时长随目录镜像与备份往返保留，异常时长被忽略', async () => {
    const sessions = await import('../services/practiceSessions');
    const directory = new TestDirectory();
    directoryMock.handle = directory;
    const recorded = sessions.recordPracticeSessionWithId('score-1', 1000);
    sessions.updatePracticeSessionDuration(recorded.sessionId, 42);
    await sessions.syncPracticeSessionsToFileSystem();
    const file = JSON.parse(directory.files.get(SESSION_FILE) ?? '{}');
    expect(file.sessions[0].durationSec).toBe(42);

    storage.clear();
    await sessions.scanPracticeSessionsFromFileSystem();
    expect(sessions.loadPracticeSessions().sessions[0].durationSec).toBe(42);

    const backup = sessions.serializePracticeSessionsSnapshot();
    expect(backup.sessions[0].durationSec).toBe(42);
    storage.clear();
    const merged = sessions.mergePracticeSessionsIntoStorage(backup);
    expect(merged.sessions[0].durationSec).toBe(42);

    storage.setItem('hh-jianpu-practice-sessions', JSON.stringify({
      sessions: [
        { id: 'bad', scoreId: 'score-1', at: 1000, durationSec: -3 },
        { id: 'huge', scoreId: 'score-1', at: 2000, durationSec: 24 * 60 * 60 + 1 },
        { id: 'ok', scoreId: 'score-1', at: 3000, durationSec: 8.6 },
      ],
      baselines: {},
      deleted: {},
    }));
    const loaded = sessions.loadPracticeSessions().sessions;
    expect(loaded.find(session => session.id === 'bad')?.durationSec).toBeUndefined();
    expect(loaded.find(session => session.id === 'huge')?.durationSec).toBeUndefined();
    expect(loaded.find(session => session.id === 'ok')?.durationSec).toBe(9);
  });
});
