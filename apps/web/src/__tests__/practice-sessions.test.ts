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
});
