import { beforeEach, describe, expect, it, vi } from 'vitest';
import { TestDirectory } from './test-directory';

const location = vi.hoisted(() => ({
  handle: null as unknown,
  type: 'localStorage',
  supported: true,
}));

vi.mock('../services/storageLocation', () => ({
  getActiveDirectoryHandle: vi.fn(async () => location.handle),
  getStorageLocation: vi.fn(async () => ({ type: location.type })),
  isFileSystemAccessSupported: vi.fn(() => location.supported),
  getSavedDirectoryHandle: vi.fn(async () => location.handle),
  requestDirectoryPermission: vi.fn(async () => true),
}));

beforeEach(() => {
  location.handle = null;
  location.type = 'localStorage';
  location.supported = true;
});

const sampleBlob = () => new Blob([new Uint8Array([1, 2, 3, 4])], { type: 'audio/webm;codecs=opus' });

const recordingsRoot = (directory: TestDirectory): TestDirectory => {
  const root = directory.directories.get('录音');
  if (!root) throw new Error('录音 目录尚未创建');
  return root;
};

describe('录音目录持久化', () => {
  it('录音写入所选目录的 录音/<scoreId>/，并生成可读元数据', async () => {
    const directory = new TestDirectory();
    location.handle = directory;
    const service = await import('../services/recordings');

    const pitchTrack = [{ t: 0, m: 60, b: 0 }, { t: 0.5, m: 62, b: 1 }];
    const result = await service.saveRecordingClip({
      id: 'clip-1', scoreId: 'score-1', mimeType: 'audio/webm;codecs=opus',
      durationSec: 12.5, createdAt: 100, blob: sampleBlob(), pitchTrack,
    });
    expect(result.warning).toBeNull();

    const scoreDirectory = recordingsRoot(directory).directories.get('score-1');
    expect(scoreDirectory?.blobs.has('clip-1.webm')).toBe(true);
    const metadata = JSON.parse(scoreDirectory?.files.get('clip-1.json') ?? '{}');
    expect(metadata).toMatchObject({
      format: 'hh-jianpu-recording', version: 1, id: 'clip-1', scoreId: 'score-1',
      durationSec: 12.5, fileName: 'clip-1.webm', pitchTrack,
    });
  });

  it('加载目录中的录音并还原音频内容与时长', async () => {
    const directory = new TestDirectory();
    location.handle = directory;
    const service = await import('../services/recordings');
    const pitchTrack = [{ t: 0, m: 60, b: 0 }, { t: 0.5, m: 62, b: 1 }];
    await service.saveRecordingClip({
      id: 'clip-1', scoreId: 'score-1', mimeType: 'audio/webm;codecs=opus',
      durationSec: 12.5, createdAt: 100, blob: sampleBlob(), pitchTrack,
    });

    const loaded = await service.loadRecordingClips('score-1');
    expect(loaded).toHaveLength(1);
    expect(loaded[0]).toMatchObject({ id: 'clip-1', scoreId: 'score-1', durationSec: 12.5, pitchTrack });
    expect(loaded[0].blob.type).toBe('audio/webm;codecs=opus');
    expect(new Uint8Array(await loaded[0].blob.arrayBuffer())).toEqual(new Uint8Array([1, 2, 3, 4]));
  });

  it('按 MIME 选择扩展名，并跳过损坏的元数据', async () => {
    const service = await import('../services/recordings');
    expect(service.recordingFileExtension('audio/webm;codecs=opus')).toBe('webm');
    expect(service.recordingFileExtension('audio/mp4')).toBe('m4a');
    expect(service.recordingFileExtension('audio/ogg;codecs=opus')).toBe('ogg');

    const directory = new TestDirectory();
    location.handle = directory;
    const rootDirectory = await directory.getDirectoryHandle('录音', { create: true });
    const scoreDirectory = await rootDirectory.getDirectoryHandle('score-1', { create: true });
    const writable = await (await scoreDirectory.getFileHandle('bad.json', { create: true })).createWritable();
    await writable.write('{"format":"unknown"}');
    await writable.close();
    expect(await service.loadRecordingClips('score-1')).toEqual([]);
  });

  it('统计单首曲谱的录音数量，并按录音 ID 去重', async () => {
    const directory = new TestDirectory();
    location.handle = directory;
    const service = await import('../services/recordings');
    for (const [id, scoreId] of [['clip-1', 'score-1'], ['clip-2', 'score-1'], ['clip-3', 'score-2']] as const) {
      await service.saveRecordingClip({
        id, scoreId, mimeType: 'audio/webm', durationSec: 3, createdAt: 100, blob: sampleBlob(),
      });
    }

    await expect(service.countRecordingClips('score-1')).resolves.toBe(2);
    await expect(service.countRecordingClips('score-2')).resolves.toBe(1);
    await expect(service.countRecordingClips('score-unknown')).resolves.toBe(0);
  });

  it('聚合读取所有曲谱的录音，按时间从新到旧排序', async () => {
    const directory = new TestDirectory();
    location.handle = directory;
    const service = await import('../services/recordings');
    await service.saveRecordingClip({
      id: 'clip-old', scoreId: 'score-1', mimeType: 'audio/webm',
      durationSec: 3, createdAt: 100, blob: sampleBlob(),
    });
    await service.saveRecordingClip({
      id: 'clip-new', scoreId: 'score-2', mimeType: 'audio/webm',
      durationSec: 5, createdAt: 300, blob: sampleBlob(),
    });

    const all = await service.loadAllRecordingClips();
    expect(all.map(recording => recording.id)).toEqual(['clip-new', 'clip-old']);
    expect(all.map(recording => recording.scoreId)).toEqual(['score-2', 'score-1']);
  });

  it('删除单条录音和整首曲谱的录音目录', async () => {
    const directory = new TestDirectory();
    location.handle = directory;
    const service = await import('../services/recordings');
    for (const id of ['clip-1', 'clip-2']) {
      await service.saveRecordingClip({
        id, scoreId: 'score-1', mimeType: 'audio/webm', durationSec: 3, createdAt: 100, blob: sampleBlob(),
      });
    }
    await service.deleteRecordingClip('score-1', 'clip-1');
    const scoreDirectory = recordingsRoot(directory).directories.get('score-1')!;
    expect(scoreDirectory.blobs.has('clip-1.webm')).toBe(false);
    expect(scoreDirectory.files.has('clip-1.json')).toBe(false);
    expect(scoreDirectory.blobs.has('clip-2.webm')).toBe(true);

    await service.deleteRecordingsForScore('score-1');
    expect(recordingsRoot(directory).directories.has('score-1')).toBe(false);
  });

  it('没有目录且浏览器存储不可用时报告保存失败', async () => {
    const service = await import('../services/recordings');
    await expect(service.saveRecordingClip({
      id: 'clip-1', scoreId: 'score-1', mimeType: 'audio/webm',
      durationSec: 3, createdAt: 100, blob: sampleBlob(),
    })).rejects.toMatchObject({ code: 'write-failed' });
  });

  it('录音前检查存储位置：无目录时要求选择，不支持目录 API 时退回浏览器', async () => {
    const service = await import('../services/recordings');
    await expect(service.ensureRecordingStorage()).rejects.toMatchObject({ code: 'needs-directory' });

    location.handle = new TestDirectory();
    await expect(service.ensureRecordingStorage()).resolves.toBe('directory');

    location.supported = false;
    location.handle = null;
    await expect(service.ensureRecordingStorage()).resolves.toBe('browser');
  });
});
