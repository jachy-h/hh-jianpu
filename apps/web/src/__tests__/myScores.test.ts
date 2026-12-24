import { parse as parseJsonc } from 'jsonc-parser';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { TestStorage } from './test-storage';
import { TestDirectory } from './test-directory';
import type { MyScore } from '../services/myScores';

const location = vi.hoisted(() => ({
  handle: null as unknown,
  savedHandle: null as unknown,
  permissionGranted: true,
  type: 'localStorage',
}));
vi.mock('../services/storageLocation', () => ({
  getActiveDirectoryHandle: vi.fn(async () => location.handle),
  getSavedDirectoryHandle: vi.fn(async () => location.savedHandle),
  requestDirectoryPermission: vi.fn(async () => location.permissionGranted),
  getStorageLocation: vi.fn(async () => ({ type: location.type })),
}));

const score = (id: string, source = '1 2 3 4', updatedAt = 1): MyScore => ({ id, source, title: '同名曲谱', createdAt: 1, updatedAt });
const scoresDir = (directory: TestDirectory): TestDirectory => {
  const dir = directory.directories.get('曲谱');
  if (!dir) throw new Error('曲谱 目录尚未创建');
  return dir;
};
let storage: TestStorage;
beforeEach(() => {
  vi.resetModules();
  storage = new TestStorage();
  vi.stubGlobal('localStorage', storage);
  location.handle = null;
  location.savedHandle = null;
  location.permissionGranted = true;
  location.type = 'localStorage';
});

describe('本地曲谱 ID', () => {
  it('批量对账只写一次练习基线，重复对账不再写入', async () => {
    const service = await import('../services/myScores');
    const key = 'hh-jianpu-practice-sessions';
    const samples = Array.from({ length: 300 }, (_, index) =>
      ({ ...score(`batch-${index}`, `Q 1 2 3 4 | // ${index}`), title: `曲谱 ${index}` }));
    storage.setItem('hh-jianpu-my-scores', JSON.stringify(samples));
    storage.setItem(key, JSON.stringify({
      sessions: Array.from({ length: 10_000 }, (_, index) => ({
        id: `event-${index}`, scoreId: `batch-${index % 300}`, at: index + 1,
      })),
    }));
    const write = vi.spyOn(storage, 'setItem');
    expect(service.reconcileLocalScores().find(item => item.id === 'batch-1')?.practiceCount).toBe(34);
    expect(write.mock.calls.filter(([name]) => name === key)).toHaveLength(1);
    service.reconcileLocalScores();
    expect(write.mock.calls.filter(([name]) => name === key)).toHaveLength(1);
  });
  it('新建曲谱使用 14 位 m_ 短 ID，旧 ID 仍可读取', async () => {
    const service = await import('../services/myScores');
    const created = service.createMyScore('1 2 3 4', '新谱');
    expect(created.id).toMatch(/^m_[0-9a-z]{12}$/);
    expect(created.id).toHaveLength(14);
    expect(created.id.startsWith('score-')).toBe(false);
    storage.setItem('hh-jianpu-my-scores', JSON.stringify([{ id: 'score-legacy', title: '旧谱', source: '1 2 3 4', createdAt: 1, updatedAt: 1 }]));
    expect(service.findMyScore('score-legacy')?.title).toBe('旧谱');
  });

  it('旧版十进制时间戳 ID 迁移为 36 进制短 ID，并保留别名、草稿与兼容引用', async () => {
    const service = await import('../services/myScores');
    const legacyId = 'score-1796654260119-v3wjvx';
    const migratedId = 'm_mxddk3h3v3wj';
    storage.setItem('hh-jianpu-my-scores', JSON.stringify([{
      id: legacyId, title: '旧谱', source: '1 2 3 4', createdAt: 1796654260119, updatedAt: 1796654260119,
    }]));
    storage.setItem('hh-jianpu-state', JSON.stringify({
      source: '1 2 3 4', tempo: 120, playDelay: 4, currentScoreId: legacyId, sourceUpdatedAt: 1,
    }));
    storage.setItem('hh-jianpu-known-score-ids', JSON.stringify([legacyId]));
    storage.setItem('hh-jianpu-score-deletions', JSON.stringify({
      [legacyId]: { id: legacyId, at: 1, recordings: 'kept' },
    }));

    const scores = service.loadMyScores();
    expect(scores.map(item => item.id)).toEqual([migratedId]);
    expect(JSON.parse(storage.getItem('hh-jianpu-my-scores') ?? '[]')[0].id).toBe(migratedId);
    expect(JSON.parse(storage.getItem('hh-jianpu-state') ?? '{}').currentScoreId).toBe(migratedId);
    expect(JSON.parse(storage.getItem('hh-jianpu-known-score-ids') ?? '[]')).toEqual([migratedId]);
    expect(JSON.parse(storage.getItem('hh-jianpu-score-deletions') ?? '{}')[migratedId]).toMatchObject({
      id: migratedId, at: 1, recordings: 'kept',
    });
    expect(service.findMyScore(legacyId)?.title).toBe('旧谱');
    expect(service.resolveScoreId(legacyId)).toBe(migratedId);
  });

  it('旧 ID 迁移到已占用短 ID 时随机后缀顺延，非旧自动格式保持不变', async () => {
    const service = await import('../services/myScores');
    const legacyId = 'score-1796654260119-v3wjvx';
    storage.setItem('hh-jianpu-my-scores', JSON.stringify([
      { id: 'm_mxddk3h3v3wj', title: '已占用', source: '5 6 7 1', createdAt: 1, updatedAt: 1 },
      { id: legacyId, title: '旧谱', source: '1 2 3 4', createdAt: 2, updatedAt: 2 },
      { id: 'score-legacy', title: '手工旧 ID', source: '1 1 5 5', createdAt: 3, updatedAt: 3 },
    ]));
    const ids = service.loadMyScores().map(item => item.id);
    expect(ids).toContain('m_mxddk3h3v3wj');
    expect(ids).toContain('m_mxddk3h3v3wk');
    expect(ids).toContain('score-legacy');
    expect(service.findMyScore(legacyId)?.title).toBe('旧谱');
  });

  it('导入含旧本地 ID 的备份时迁移为新短 ID 并保留旧 ID 链接', async () => {
    const service = await import('../services/myScores');
    const legacyId = 'score-1796654260119-v3wjvx';
    const backup = JSON.stringify({
      format: 'hh-jianpu-backup',
      version: 1,
      scores: [{ id: legacyId, title: '导入旧谱', source: '1 2 3 4', createdAt: 1, updatedAt: 1 }],
    });
    expect(service.importScoreFile(backup)).toEqual({ imported: 1, skipped: 0 });
    expect(service.findMyScore(legacyId)).toMatchObject({ id: 'm_mxddk3h3v3wj', title: '导入旧谱' });
    expect(JSON.parse(storage.getItem('hh-jianpu-my-scores') ?? '[]')[0].id).toBe('m_mxddk3h3v3wj');
  });

  it('同一毫秒随机数碰撞时重新生成', async () => {
    const service = await import('../services/myScores');
    vi.spyOn(Date, 'now').mockReturnValue(1765000000000);
    vi.spyOn(Math, 'random').mockReturnValueOnce(0.1).mockReturnValueOnce(0.1).mockReturnValueOnce(0.2);
    const first = service.createMyScore('1 2 3 4', '第一首');
    const second = service.createMyScore('5 6 7 1', '第二首');
    expect(first.id).not.toBe(second.id);
    expect(first.id).toMatch(/^m_[0-9a-z]{12}$/);
    expect(second.id).toMatch(/^m_[0-9a-z]{12}$/);
  });
});

describe('按完整源码哈希查找本地曲谱', () => {
  it('精确比较原文，换行或空格不同不匹配，同源码取活动时间最近的一首', async () => {
    const service = await import('../services/myScores');
    const { scoreSourceHash } = await import('../services/scoreHash');
    const base = '标题：春风\nQ 1 2 3 4 |';
    storage.setItem('hh-jianpu-my-scores', JSON.stringify([
      { id: 'm_old', title: '旧副本', source: base, createdAt: 1, updatedAt: 10 },
      { id: 'm_new', title: '新副本', source: base, createdAt: 2, updatedAt: 20, lastPracticedAt: 30 },
      { id: 'm_crlf', title: 'CRLF', source: base.replace(/\n/g, '\r\n'), createdAt: 3, updatedAt: 100 },
    ]));

    expect(service.findMyScoreBySourceHash(scoreSourceHash(base))?.id).toBe('m_new');
    expect(service.findMyScoreBySourceHash(scoreSourceHash(base.replace(/\n/g, '\r\n')))?.id).toBe('m_crlf');
    expect(service.findMyScoreBySourceHash(scoreSourceHash('标题：春风\nQ 1  2 3 4 |'))).toBeNull();
    expect(service.findMyScoreBySourceHash('bad')).toBeNull();
  });
});

describe('备份导入', () => {
  it('版本化全量备份可往返恢复，重复项跳过，ID 冲突保留独立副本', async () => {
    const service = await import('../services/myScores');
    const original = service.createMyScore('1 2 3 4', '原谱');
    const backup = service.serializeMyScoresBackup();
    expect(service.importScoreFile(backup)).toEqual({ imported: 0, skipped: 1 });
    service.updateMyScore(original.id, { source: '5 6 7 1' });
    expect(service.importScoreFile(backup)).toEqual({ imported: 1, skipped: 0 });
    expect(service.findMyScore(original.id)?.source).toBe('5 6 7 1');
    const copy = service.loadMyScores().find((item) => item.id !== original.id);
    expect(copy?.source).toBe('1 2 3 4');
    expect(copy?.title).toContain('导入副本');
    storage.clear();
    expect(service.importScoreFile(backup)).toEqual({ imported: 1, skipped: 0 });
    expect(service.findMyScore(original.id)).toEqual(original);
  });

  it('拒绝未知版本，跳过非法条目，并向调用方报告写入失败', async () => {
    const service = await import('../services/myScores');
    expect(() => service.importScoreFile('{"format":"hh-jianpu-backup","version":2,"scores":[]}')).toThrow();
    expect(service.importScoreFile(JSON.stringify({ format: 'hh-jianpu-backup', version: 1, scores: [null, {}, score('a/b'), score('score-a')] }))).toEqual({ imported: 1, skipped: 3 });
    storage.failWritesFor = 'hh-jianpu-my-scores';
    expect(() => service.importScoreFile(service.serializeMyScoresBackup([score('score-b')]))).toThrow('Storage quota exceeded');
  });
});

describe('JSON/JSONC 曲谱文件', () => {
  it('导入曲谱库中的 JSONC 原文件，支持逐行 source、注释与尾随逗号', async () => {
    const service = await import('../services/myScores');
    const files = import.meta.glob<string>('../../../../packages/score-library/resources/scores/bamboo/001-practice-1.jsonc', { query: '?raw', import: 'default', eager: true });
    const text = Object.values(files)[0];
    expect(service.importScoreFile(text)).toEqual({ imported: 1, skipped: 0 });
    const practice = service.loadMyScores()[0];
    expect(practice.title).toBe('练习(1)');
    expect(practice.source).toContain('Q 1 - - - |v');
    expect(service.importScoreFile(text)).toEqual({ imported: 0, skipped: 1 });
  });

  it('单首下载采用公共曲谱结构，可完整恢复 ID、标题、换行和时间戳', async () => {
    const service = await import('../services/myScores');
    const original = score('score-roundtrip', '---\n标题：原谱\n---\nQ 1 2 3 4 ||\n', 123);
    const text = service.serializeScoreFile(original);
    expect(text).toMatch(/^\/\//);
    expect(parseJsonc(text)).toMatchObject({ id: original.id, name: original.title, source: original.source.split('\n') });
    expect(service.importScoreFile(text)).toEqual({ imported: 1, skipped: 0 });
    expect(service.findMyScore(original.id)).toEqual(original);
    expect(service.importScoreFile(text)).toEqual({ imported: 0, skipped: 1 });
    service.updateMyScore(original.id, { source: '5 6 7 1 ||' });
    expect(service.importScoreFile(text)).toEqual({ imported: 1, skipped: 0 });
    expect(service.findMyScore(original.id)?.source).toBe('5 6 7 1 ||');
    expect(service.loadMyScores().some(item => item.title.endsWith('（导入副本）'))).toBe(true);
    const empty = score('score-empty', '');
    expect(service.importScoreFile(service.serializeScoreFile(empty)).imported).toBe(1);
    expect(service.findMyScore(empty.id)).toEqual(empty);
  });

  it('兼容无时间戳和 ID 的单首 JSON、旧版单首存储格式及带注释备份', async () => {
    const service = await import('../services/myScores');
    expect(service.importScoreFile(JSON.stringify({ name: '普通 JSON', source: '1 2 3 4 ||' })).imported).toBe(1);
    expect(service.importScoreFile(JSON.stringify(score('score-old'))).imported).toBe(1);
    const backup = service.serializeMyScoresBackup();
    storage.clear();
    expect(service.importScoreFile(backup)).toEqual({ imported: 2, skipped: 0 });
  });

  it('正确解析字符串中的注释符号，拒绝损坏 JSONC 与非法字段且不改写已有曲谱', async () => {
    const service = await import('../services/myScores');
    const original = service.createMyScore('1 2 3 4 ||', '原谱');
    const before = service.loadMyScores();
    for (const text of ['{', '{}', '[]', '{"name":"x","source":[1]}', '{"id":"../x","name":"x","source":"1 2 3 4"}', '{"name":"x","source":"1", "createdAt":"bad"}', '{"name":"x","source":"1", "oops":}']) {
      expect(() => service.importScoreFile(text)).toThrow();
      expect(service.loadMyScores()).toEqual(before);
    }
    service.importScoreFile('/* 说明 */ {"name":"注释测试", "source":["// https://example.com", "Q 1 2 3 4 ||",],}');
    expect(service.loadMyScores().find(item => item.id !== original.id)?.source).toBe('// https://example.com\nQ 1 2 3 4 ||');
  });
});

describe('练习统计', () => {
  it('录音练习只更新练习时间和次数，不改变曲谱更新时间', async () => {
    const service = await import('../services/myScores');
    const original = service.createMyScore('1 2 3 4', '练习曲');
    const practicedAt = original.updatedAt + 5_000;
    const first = service.recordScorePractice(original.id, practicedAt)!;
    expect(first.updatedAt).toBe(original.updatedAt);
    expect(first.lastPracticedAt).toBe(practicedAt);
    expect(first.practiceCount).toBe(1);

    const second = service.recordScorePractice(original.id, practicedAt + 1_000)!;
    expect(second.updatedAt).toBe(original.updatedAt);
    expect(second.lastPracticedAt).toBe(practicedAt + 1_000);
    expect(second.practiceCount).toBe(2);
  });

  it('全量备份携带每日练习记录，导入后合并恢复', async () => {
    const service = await import('../services/myScores');
    const { loadPracticeLog } = await import('../services/practiceLog');
    const original = service.createMyScore('1 2 3 4', '备份练习');
    service.recordScorePractice(original.id, new Date(2026, 11, 8, 10, 0).getTime());
    expect(loadPracticeLog()['2026-12-08']).toBe(1);

    const backup = service.serializeMyScoresBackup();
    expect(backup).toContain('"practiceLog"');

    storage.clear();
    expect(loadPracticeLog()).toEqual({});
    expect(service.importScoreFile(backup)).toEqual({ imported: 1, skipped: 0 });
    expect(loadPracticeLog()['2026-12-08']).toBe(1);
  });

  it('打开曲谱只更新 lastOpenedAt，不改变更新时间，并可随单首文件和备份恢复', async () => {
    const service = await import('../services/myScores');
    const original = service.createMyScore('1 2 3 4', '打开测试');
    const openedAt = original.updatedAt + 5_000;
    const opened = service.markScoreOpened(original.id, openedAt)!;
    expect(opened.updatedAt).toBe(original.updatedAt);
    expect(opened.lastOpenedAt).toBe(openedAt);
    expect(service.findMyScore(original.id)?.lastOpenedAt).toBe(openedAt);

    const text = service.serializeScoreFile(opened);
    expect(parseJsonc(text)).toMatchObject({ lastOpenedAt: openedAt });
    storage.clear();
    expect(service.importScoreFile(text)).toEqual({ imported: 1, skipped: 0 });
    expect(service.findMyScore(original.id)?.lastOpenedAt).toBe(openedAt);

    const backup = service.serializeMyScoresBackup([opened]);
    storage.clear();
    expect(service.importScoreFile(backup)).toEqual({ imported: 1, skipped: 0 });
    expect(service.findMyScore(original.id)?.lastOpenedAt).toBe(openedAt);
  });

  it('列表按最近编辑或练习排序，并保留练习字段的导出导入', async () => {
    const service = await import('../services/myScores');
    const a = service.createMyScore('1 2 3 4', 'A');
    const b = service.createMyScore('5 6 7 1', 'B');
    service.recordScorePractice(a.id, Date.now() + 10_000);
    expect(service.loadMyScores()[0].id).toBe(a.id);

    const text = service.serializeScoreFile(service.findMyScore(a.id)!);
    storage.clear();
    expect(service.importScoreFile(text)).toEqual({ imported: 1, skipped: 0 });
    const restored = service.findMyScore(a.id)!;
    expect(restored.practiceCount).toBe(1);
    expect(restored.lastPracticedAt).toBeGreaterThan(restored.updatedAt);
    expect(service.loadMyScores()[0].id).toBe(a.id);
    expect(b.id).not.toBe(a.id);
  });
});

describe('目录备份与恢复', () => {
  it('曲谱写入“曲谱”子目录，并清理同 ID 的旧版根目录副本', async () => {
    const directory = new TestDirectory();
    location.handle = directory;
    location.type = 'fileSystem';
    const service = await import('../services/myScores');
    const a = service.createMyScore('1 2 3 4', '旧版目录曲谱');
    directory.files.set(`${a.id}.jsonc`, `// 请在 http://hh-jianpu.jinyu.cool/ 中导入使用\n\n${JSON.stringify(a)}`);

    await service.retryFilesystemSync();
    expect(scoresDir(directory).files.has(`${a.id}.jsonc`)).toBe(true);
    expect(directory.files.has(`${a.id}.jsonc`)).toBe(false);
  });

  it('同时读取根目录旧版曲谱与“曲谱”子目录曲谱', async () => {
    const directory = new TestDirectory();
    directory.files.set('旧版.jsonc', JSON.stringify(score('score-legacy')));
    (await directory.getDirectoryHandle('曲谱', { create: true })).files.set('score-new.jsonc', JSON.stringify(score('score-new', '5 6 7 1')));
    location.handle = directory;
    const service = await import('../services/myScores');

    const result = await service.scanScoresFromFileSystem();
    expect(result.scores.map(item => item.id)).toEqual(expect.arrayContaining(['score-legacy', 'score-new']));
    expect(scoresDir(directory).files.has('score-new.jsonc')).toBe(true);
  });

  it('同名曲谱以 ID 分别写入，连续同步保留最新内容，并保留无关文件', async () => {
    const directory = new TestDirectory();
    directory.files.set('unrelated.jsonc', '{"personal":true}');
    location.handle = directory;
    location.type = 'fileSystem';
    const service = await import('../services/myScores');
    const a = service.createMyScore('1 2 3 4', '同名');
    const b = service.createMyScore('5 6 7 1', '同名');
    service.updateMyScore(a.id, { source: '2 2 2 2' });
    await service.retryFilesystemSync();
    expect(scoresDir(directory).files.get(`${a.id}.jsonc`)).toContain('2 2 2 2');
    expect(scoresDir(directory).files.get(`${b.id}.jsonc`)).toContain('5 6 7 1');
    service.deleteMyScore(a.id);
    await service.retryFilesystemSync();
    expect(scoresDir(directory).files.has(`${a.id}.jsonc`)).toBe(false);
    expect(directory.files.get('unrelated.jsonc')).toBe('{"personal":true}');
    expect(directory.deletes).not.toContain('unrelated.jsonc');
  });

  it('无变化重试不重写曲谱，重命名只更新稳定 ID 文件', async () => {
    const directory = new TestDirectory();
    location.handle = directory;
    const service = await import('../services/myScores');
    const a = service.createMyScore('1 2 3 4', '原题');
    await service.retryFilesystemSync();
    const initialWrites = scoresDir(directory).writes.filter((name) => name === `${a.id}.jsonc`).length;
    await service.retryFilesystemSync();
    expect(scoresDir(directory).writes.filter((name) => name === `${a.id}.jsonc`)).toHaveLength(initialWrites);
    service.updateMyScore(a.id, { title: '新题' });
    await service.retryFilesystemSync();
    expect(scoresDir(directory).files.get(`${a.id}.jsonc`)).toContain('新题');
    expect([...scoresDir(directory).files.keys()].filter((name) => name.endsWith('.jsonc'))).toEqual([`${a.id}.jsonc`]);
  });

  it('删除失败的 ID 写入墓碑，扫描时连旧标题文件也不会复活', async () => {
    const directory = new TestDirectory();
    location.handle = directory;
    const service = await import('../services/myScores');
    const a = service.createMyScore('1 2 3 4', '旧标题');
    await service.retryFilesystemSync();
    directory.files.set('旧标题.jsonc', JSON.stringify(a));
    directory.failDeletes = true;
    scoresDir(directory).failDeletes = true;
    service.deleteMyScore(a.id);
    await service.retryFilesystemSync();
    const manifest = JSON.parse(directory.files.get('hh-jianpu-manifest.json')!);
    expect(manifest.deletedIds).toContain(a.id);
    expect((await service.scanScoresFromFileSystem()).scores).toHaveLength(0);
  });

  it('旧标题文件迁移保留原文件，并将内容冲突的两个版本都保存', async () => {
    const directory = new TestDirectory();
    directory.files.set('旧标题.jsonc', JSON.stringify(score('score-a', '1 2 3 4', 2)));
    storage.setItem('hh-jianpu-my-scores', JSON.stringify([score('score-a', '5 6 7 1', 1)]));
    location.handle = directory;
    const service = await import('../services/myScores');
    const first = await service.scanScoresFromFileSystem();
    expect(first.conflictCopies).toBe(1);
    expect(first.scores).toHaveLength(2);
    expect(service.findMyScore('score-a')?.source).toBe('1 2 3 4');
    expect(first.scores.find((item) => item.id !== 'score-a')?.source).toBe('5 6 7 1');
    expect(directory.files.has('旧标题.jsonc')).toBe(true);
    expect(scoresDir(directory).files.has('score-a.jsonc')).toBe(true);
    expect(directory.files.has('hh-jianpu-manifest.json')).toBe(true);
    const second = await service.scanScoresFromFileSystem();
    expect(second.conflictCopies).toBe(0);
    expect(second.scores).toHaveLength(2);
  });

  it('权限丢失时标记可重新授权，授权成功后恢复目录备份', async () => {
    location.type = 'fileSystem';
    const service = await import('../services/myScores');
    const a = service.createMyScore('1 2 3 4', '待授权');
    await service.retryFilesystemSync();
    expect(service.getFilesystemSyncState().status).toBe('error');
    expect(service.getFilesystemSyncState().permissionDenied).toBe(true);
    expect(service.getFilesystemSyncState().error).toContain('需要授权');
    expect(service.getFilesystemSyncState().error).toContain('重新授权');

    const directory = new TestDirectory();
    location.savedHandle = directory;
    location.handle = null;
    location.permissionGranted = false;
    expect(await service.reauthorizeFilesystemSync()).toBe(false);
    expect(service.getFilesystemSyncState().permissionDenied).toBe(true);
    expect(service.getFilesystemSyncState().status).toBe('error');
    expect(service.findMyScore(a.id)?.source).toBe('1 2 3 4');

    location.handle = directory;
    location.permissionGranted = true;
    expect(await service.reauthorizeFilesystemSync()).toBe(true);
    expect(service.getFilesystemSyncState().status).toBe('saved');
    expect(service.getFilesystemSyncState().permissionDenied).toBe(false);
    expect(scoresDir(directory).files.has(`${a.id}.jsonc`)).toBe(true);
  });

  it('权限丢失和写入失败显示目录错误，重试成功后恢复且不影响浏览器副本', async () => {
    location.type = 'fileSystem';
    const service = await import('../services/myScores');
    const a = service.createMyScore('1 2 3 4', '本地副本');
    await service.retryFilesystemSync();
    expect(service.getFilesystemSyncState().status).toBe('error');
    expect(service.getFilesystemSyncState().lastSavedAt).toBeNull();
    expect(service.findMyScore(a.id)?.source).toBe('1 2 3 4');
    const directory = new TestDirectory();
    directory.failWrites = true;
    location.handle = directory;
    await service.retryFilesystemSync();
    expect(service.getFilesystemSyncState().status).toBe('error');
    directory.failWrites = false;
    await service.retryFilesystemSync();
    expect(service.getFilesystemSyncState().status).toBe('saved');
    expect(service.getFilesystemSyncState().error).toBeNull();
    expect(scoresDir(directory).files.has(`${a.id}.jsonc`)).toBe(true);
  });

  it('练习备份失败时显示目录错误，使用曲库的重试入口恢复', async () => {
    location.type = 'fileSystem';
    const directory = new TestDirectory();
    location.handle = directory;
    const service = await import('../services/myScores');
    const practice = await import('../services/practiceSessions');
    const read = directory.getFileHandle.bind(directory);
    const fileName = 'hh-jianpu-practice-sessions.json';
    const getFile = vi.spyOn(directory, 'getFileHandle').mockImplementation(async (name, options) => {
      const handle = await read(name, options);
      if (name !== fileName) return handle;
      return { ...handle, createWritable: async () => { throw new Error('练习备份写入失败'); } };
    });

    practice.recordPracticeSession('score-1', 1000);
    await practice.syncPracticeSessionsToFileSystem();
    expect(service.getFilesystemSyncState()).toMatchObject({ status: 'error', error: '练习备份写入失败' });
    expect(practice.loadPracticeSessions().sessions).toHaveLength(1);

    getFile.mockRestore();
    await service.retryFilesystemSync();
    expect(service.getFilesystemSyncState()).toMatchObject({ status: 'saved', error: null });
    expect(JSON.parse(directory.files.get(fileName)!).sessions).toHaveLength(1);
  });
});

describe('实验室预览保存', () => {
  it('更新已有本地曲谱并保留练习等活动字段', async () => {
    const service = await import('../services/myScores');
    const created = service.createMyScore('1 2 3 4', '原标题');
    service.recordScorePractice(created.id, 1000);
    const before = service.findMyScore(created.id)!;
    const saved = service.savePreviewScore(before, { title: '新标题', source: '5 6 7 1' });
    expect(saved).toMatchObject({
      id: created.id,
      title: '新标题',
      source: '5 6 7 1',
      createdAt: before.createdAt,
    });
    expect(saved.updatedAt).toBeGreaterThanOrEqual(before.updatedAt);
    expect(service.findMyScore(created.id)).toMatchObject({
      title: '新标题',
      source: '5 6 7 1',
      practiceCount: before.practiceCount,
    });
  });

  it('目录预览中尚未缓存的曲谱按原 ID 写入浏览器谱库并同步到文件夹', async () => {
    const directory = new TestDirectory();
    const subdirectory = await directory.getDirectoryHandle('曲谱', { create: true });
    const remote = { ...score('m_preview', '1 2 3 4', 5), title: '目录曲谱', createdAt: 3 };
    subdirectory.files.set('m_preview.jsonc', JSON.stringify(remote));
    location.type = 'fileSystem';
    location.handle = directory;
    const service = await import('../services/myScores');
    const preview = await service.loadMyScoresForPreview();
    expect(preview.scores.map(item => item.id)).toEqual(['m_preview']);
    expect(service.findMyScore('m_preview')).toBeNull();

    const saved = service.savePreviewScore(preview.scores[0], { title: '目录新标题', source: '5 6 7 1' });
    expect(saved).toMatchObject({
      id: 'm_preview',
      title: '目录新标题',
      source: '5 6 7 1',
      createdAt: 3,
    });
    expect(service.findMyScore('m_preview')?.source).toBe('5 6 7 1');
    await service.retryFilesystemSync();
    expect(scoresDir(directory).files.get('m_preview.jsonc')).toContain('目录新标题');
    expect(scoresDir(directory).files.get('m_preview.jsonc')).toContain('5 6 7 1');
  });
});

describe('完全相同的曲谱检测', () => {
  it('按源码逐字匹配，并统一换行符', async () => {
    const service = await import('../services/myScores');
    const a = service.createMyScore('1 2 3 4\r\n5 6 7 1', 'A');

    expect(service.findIdenticalScore('1 2 3 4\n5 6 7 1', null)?.id).toBe(a.id);
    expect(service.findIdenticalScore('1 2 3 4\r5 6 7 1', null)?.id).toBe(a.id);
    expect(service.findIdenticalScore('1 2 3 4\n5 6 7 1', a.id)).toBeNull();
  });

  it('空格、空行和标题不同都不算完全相同', async () => {
    const service = await import('../services/myScores');
    service.createMyScore('标题：A\n1 2 3 4', 'A');

    expect(service.findIdenticalScore('标题：A\n1 2 3 4 ', null)).toBeNull();
    expect(service.findIdenticalScore('标题：A\n\n1 2 3 4', null)).toBeNull();
    expect(service.findIdenticalScore('标题：B\n1 2 3 4', null)).toBeNull();
  });
});

describe('共享目录归并与删除', () => {
  it('同名同谱文在本地与目录中各一份时合并为一条，并记录别名', async () => {
    const directory = new TestDirectory();
    const scoresDirectory = await directory.getDirectoryHandle('曲谱', { create: true });
    const remote = { ...score('score-remote', '1 2 3 4', 20), createdAt: 5, practiceCount: 5 };
    scoresDirectory.files.set('score-remote.jsonc', JSON.stringify(remote));
    storage.setItem('hh-jianpu-my-scores', JSON.stringify([
      { ...score('score-local', '1 2 3 4', 30), createdAt: 9, practiceCount: 3 },
    ]));
    location.handle = directory;
    location.type = 'fileSystem';

    const service = await import('../services/myScores');
    const result = await service.scanScoresFromFileSystem();
    expect(result.scores.map(item => item.id)).toEqual(['score-remote']);
    expect(service.findMyScore('score-local')?.id).toBe('score-remote');
    expect(service.findMyScore('score-local')?.updatedAt).toBe(30);
    // 首次迁移时历史练习次数取两端较大值。
    expect(service.findMyScore('score-remote')?.practiceCount).toBe(5);

    const { loadScoreAliases } = await import('../services/scoreAliases');
    expect(loadScoreAliases()).toMatchObject({ 'score-local': 'score-remote' });
    // 重复扫描按别名收敛，不会再生成条目。
    expect((await service.scanScoresFromFileSystem()).scores).toHaveLength(1);
  });

  it('清单按并集写回：本环境没扫描过的目录曲谱不会被删除', async () => {
    const directory = new TestDirectory();
    const scoresDirectory = await directory.getDirectoryHandle('曲谱', { create: true });
    scoresDirectory.files.set('score-remote.jsonc', JSON.stringify(score('score-remote', '5 6 7 1')));
    directory.files.set('hh-jianpu-manifest.json', JSON.stringify({
      version: 1, scoreIds: ['score-remote'], deletedIds: [],
    }));
    storage.setItem('hh-jianpu-my-scores', JSON.stringify([score('score-local', '1 2 3 4')]));
    location.handle = directory;
    location.type = 'fileSystem';

    const service = await import('../services/myScores');
    await service.retryFilesystemSync();

    expect(scoresDirectory.files.has('score-remote.jsonc')).toBe(true);
    expect(directory.deletes).not.toContain('score-remote.jsonc');
    const manifest = JSON.parse(directory.files.get('hh-jianpu-manifest.json')!);
    expect(manifest.version).toBe(2);
    expect(manifest.scoreIds).toEqual(expect.arrayContaining(['score-local', 'score-remote']));
  });

  it('应用另一环境的删除墓碑，删除本地曲谱', async () => {
    const directory = new TestDirectory();
    directory.files.set('hh-jianpu-manifest.json', JSON.stringify({
      version: 2,
      scoreIds: [],
      deletedIds: ['score-gone'],
      deleted: [{ id: 'score-gone', at: 100, recordings: 'kept' }],
      mergedInto: {},
    }));
    storage.setItem('hh-jianpu-my-scores', JSON.stringify([score('score-gone', '1 2 3 4', 50)]));
    location.handle = directory;
    location.type = 'fileSystem';

    const service = await import('../services/myScores');
    const result = await service.scanScoresFromFileSystem();
    expect(result.scores).toHaveLength(0);
    expect(service.findMyScore('score-gone')).toBeNull();
  });

  it('删除后又被编辑或重新导入的曲谱不会被旧墓碑删掉', async () => {
    const directory = new TestDirectory();
    directory.files.set('hh-jianpu-manifest.json', JSON.stringify({
      version: 2,
      scoreIds: ['score-alive'],
      deletedIds: ['score-alive'],
      deleted: [{ id: 'score-alive', at: 100, recordings: 'deleted' }],
      mergedInto: {},
    }));
    storage.setItem('hh-jianpu-my-scores', JSON.stringify([score('score-alive', '1 2 3 4', 200)]));
    location.handle = directory;
    location.type = 'fileSystem';

    const service = await import('../services/myScores');
    const result = await service.scanScoresFromFileSystem();
    expect(result.scores.map(item => item.id)).toEqual(['score-alive']);
  });

  it('v1 清单没有新增字段时仍能读取、合并与写回 v2', async () => {
    const directory = new TestDirectory();
    directory.files.set('hh-jianpu-manifest.json', JSON.stringify({ version: 1, scoreIds: [], deletedIds: [] }));
    const scoresDirectory = await directory.getDirectoryHandle('曲谱', { create: true });
    scoresDirectory.files.set('score-v1.jsonc', JSON.stringify(score('score-v1', '1 2 3 4')));
    location.handle = directory;
    location.type = 'fileSystem';

    const service = await import('../services/myScores');
    const result = await service.scanScoresFromFileSystem();
    expect(result.scores.map(item => item.id)).toEqual(['score-v1']);
    expect(JSON.parse(directory.files.get('hh-jianpu-manifest.json')!).version).toBe(2);
  });
});

describe('实验室只读选谱', () => {
  it('合并可读目录与缓存，但不写回曲谱、目录或缓存', async () => {
    const directory = new TestDirectory();
    const subdirectory = await directory.getDirectoryHandle('曲谱', { create: true });
    directory.files.set('旧谱.jsonc', JSON.stringify(score('score-legacy', 'Q 1 2 3 4 ||')));
    subdirectory.files.set('score-new.jsonc', JSON.stringify(score('score-new', 'Q 5 6 7 1 ||', 3)));
    const cached = JSON.stringify([score('score-cached'), score('score-new')]);
    storage.setItem('hh-jianpu-my-scores', cached);
    storage.failWritesFor = '*';
    location.type = 'fileSystem';
    location.handle = directory;

    const service = await import('../services/myScores');
    const result = await service.loadMyScoresForPreview();
    expect(result.directoryError).toBeNull();
    expect(result.scores.map(item => item.id)).toEqual(expect.arrayContaining(['score-legacy', 'score-new', 'score-cached']));
    expect(result.scores.find(item => item.id === 'score-new')?.source).toBe('Q 5 6 7 1 ||');
    expect(storage.getItem('hh-jianpu-my-scores')).toBe(cached);
    expect([...directory.writes, ...directory.deletes, ...subdirectory.writes, ...subdirectory.deletes]).toEqual([]);
  });

  it('目录无权限时回退已缓存的谱，不替用户请求权限', async () => {
    const { requestDirectoryPermission } = await import('../services/storageLocation');
    vi.mocked(requestDirectoryPermission).mockClear();
    const cached = score('score-cached');
    storage.setItem('hh-jianpu-my-scores', JSON.stringify([cached]));
    location.type = 'fileSystem';
    const service = await import('../services/myScores');
    expect(await service.loadMyScoresForPreview()).toMatchObject({
      scores: [cached],
      directoryError: expect.stringContaining('暂不可读'),
    });
    expect(requestDirectoryPermission).not.toHaveBeenCalled();
  });
});

it('谱库部分损坏时禁止覆盖浏览器数据和目录备份', async () => {
  const directory = new TestDirectory();
  location.handle = directory;
  location.type = 'fileSystem';
  const service = await import('../services/myScores');
  const original = service.createMyScore('1 2 3 4', '原谱');
  await service.migrateScoresToFileSystem();
  const before = scoresDir(directory).files.get(original.id + '.jsonc');
  expect(before).toBeDefined();
  const damaged = JSON.stringify([original, { id: 'incomplete' }]);
  storage.setItem('hh-jianpu-my-scores', damaged);
  await service.retryFilesystemSync();
  expect(service.getFilesystemSyncState().status).toBe('error');
  expect(() => service.createMyScore('5 6 7 1', '新谱')).toThrow('无法完整读取');
  expect(storage.getItem('hh-jianpu-my-scores')).toBe(damaged);
  expect(scoresDir(directory).files.get(original.id + '.jsonc')).toBe(before);
});

it('本地缓存清空后重新选中旧目录可以恢复曾经同步的曲谱', async () => {
  const directory = new TestDirectory();
  location.handle = directory;
  location.type = 'fileSystem';
  const service = await import('../services/myScores');
  const original = service.createMyScore('1 2 3 4', '旧谱');
  await service.migrateScoresToFileSystem();
  storage.setItem('hh-jianpu-my-scores', '[]');
  await service.migrateScoresToFileSystem();
  expect(service.loadMyScores()).toEqual([original]);
  expect(scoresDir(directory).files.has(original.id + '.jsonc')).toBe(true);
});

it('排队的快照不会在切换目录后写入新目录', async () => {
  const original = new TestDirectory();
  const replacement = new TestDirectory();
  location.type = 'fileSystem';
  location.handle = original;
  const service = await import('../services/myScores');
  service.createMyScore('1 2 3 4', '排队中的谱');
  location.handle = replacement;
  await new Promise(resolve => setTimeout(resolve, 0));
  expect(replacement.directories.size).toBe(0);
  expect(replacement.writes).toEqual([]);
});

it('目录清单无法读取时保留原清单和曲谱文件', async () => {
  const directory = new TestDirectory();
  location.handle = directory;
  location.type = 'fileSystem';
  const service = await import('../services/myScores');
  const original = service.createMyScore('1 2 3 4', '原谱');
  await service.migrateScoresToFileSystem();
  const originalFile = scoresDir(directory).files.get(original.id + '.jsonc');
  directory.files.set('hh-jianpu-manifest.json', '{');
  service.deleteMyScore(original.id);
  await service.retryFilesystemSync();
  expect(service.getFilesystemSyncState().status).toBe('error');
  expect(directory.files.get('hh-jianpu-manifest.json')).toBe('{');
  expect(scoresDir(directory).files.get(original.id + '.jsonc')).toBe(originalFile);
});

it('本地删除保存失败后重试同步不会删除目录副本', async () => {
  const directory = new TestDirectory();
  location.handle = directory;
  location.type = 'fileSystem';
  const service = await import('../services/myScores');
  const original = service.createMyScore('1 2 3 4', '原谱');
  await service.migrateScoresToFileSystem();
  storage.failWritesFor = 'hh-jianpu-my-scores';
  expect(() => service.deleteMyScore(original.id)).toThrow();
  storage.failWritesFor = null;
  await service.retryFilesystemSync();
  expect(service.findMyScore(original.id)).toEqual(original);
  expect(scoresDir(directory).files.has(original.id + '.jsonc')).toBe(true);
});
