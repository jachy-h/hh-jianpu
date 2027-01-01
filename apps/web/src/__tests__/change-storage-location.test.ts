import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  getSavedDirectoryHandle: vi.fn(),
  isFileSystemAccessSupported: vi.fn(),
  pickStorageDirectory: vi.fn(),
  migrateScoresToFileSystem: vi.fn(),
  prepareRecordingDirectory: vi.fn(),
  migrateRecordingsToFileSystem: vi.fn(),
  migratePracticeLogToFileSystem: vi.fn(),
  getFilesystemSyncError: vi.fn(),
}));

vi.mock('../services/storageLocation', () => ({
  getSavedDirectoryHandle: mocks.getSavedDirectoryHandle,
  isFileSystemAccessSupported: mocks.isFileSystemAccessSupported,
  pickStorageDirectory: mocks.pickStorageDirectory,
}));
vi.mock('../services/myScores', () => ({
  migrateScoresToFileSystem: mocks.migrateScoresToFileSystem,
  getFilesystemSyncError: mocks.getFilesystemSyncError,
}));
vi.mock('../services/recordings', () => ({
  prepareRecordingDirectory: mocks.prepareRecordingDirectory,
  migrateRecordingsToFileSystem: mocks.migrateRecordingsToFileSystem,
}));
vi.mock('../services/practiceLog', () => ({
  migratePracticeLogToFileSystem: mocks.migratePracticeLogToFileSystem,
}));

import { changeStorageLocation } from '../services/changeStorageLocation';

describe('更改本机存储位置', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.isFileSystemAccessSupported.mockReturnValue(true);
    mocks.getSavedDirectoryHandle.mockResolvedValue(null);
    mocks.pickStorageDirectory.mockResolvedValue({ type: 'fileSystem', directoryName: '乐谱' });
    mocks.migrateScoresToFileSystem.mockResolvedValue(undefined);
    mocks.prepareRecordingDirectory.mockResolvedValue(undefined);
    mocks.migrateRecordingsToFileSystem.mockResolvedValue(undefined);
    mocks.migratePracticeLogToFileSystem.mockResolvedValue(undefined);
    mocks.getFilesystemSyncError.mockReturnValue(null);
  });

  it('选择目录后迁移曲谱、录音与练习记录，并返回备份错误', async () => {
    mocks.getFilesystemSyncError.mockReturnValue('磁盘已满');
    await expect(changeStorageLocation()).resolves.toEqual({
      location: { type: 'fileSystem', directoryName: '乐谱' },
      backupError: '磁盘已满',
    });
    expect(mocks.getSavedDirectoryHandle).toHaveBeenCalledTimes(1);
    expect(mocks.pickStorageDirectory).toHaveBeenCalledWith(null);
    expect(mocks.migrateScoresToFileSystem).toHaveBeenCalledTimes(1);
    expect(mocks.prepareRecordingDirectory).toHaveBeenCalledTimes(1);
    expect(mocks.migrateRecordingsToFileSystem).toHaveBeenCalledTimes(1);
    expect(mocks.migratePracticeLogToFileSystem).toHaveBeenCalledTimes(1);
  });

  it('浏览器不支持时抛出 NOT_SUPPORTED 且不打开目录选择器', async () => {
    mocks.isFileSystemAccessSupported.mockReturnValue(false);
    await expect(changeStorageLocation()).rejects.toThrow('NOT_SUPPORTED');
    expect(mocks.pickStorageDirectory).not.toHaveBeenCalled();
  });
});
