import { beforeEach, describe, expect, it, vi } from 'vitest';
import { TestDirectory } from './test-directory';
import { TestStorage } from './test-storage';

const directoryMock = vi.hoisted(() => ({ handle: null as unknown }));
vi.mock('../services/storageLocation', () => ({
  getActiveDirectoryHandle: vi.fn(async () => directoryMock.handle),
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
});

describe('共享练习会话', () => {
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
