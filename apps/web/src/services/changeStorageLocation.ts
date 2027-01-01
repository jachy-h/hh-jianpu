import {
  getSavedDirectoryHandle,
  isFileSystemAccessSupported,
  pickStorageDirectory,
  type StorageLocation,
} from './storageLocation';
import { getFilesystemSyncError, migrateScoresToFileSystem } from './myScores';
import { migrateRecordingsToFileSystem, prepareRecordingDirectory } from './recordings';
import { migratePracticeLogToFileSystem } from './practiceLog';

export interface StorageLocationChangeResult {
  readonly location: StorageLocation;
  readonly backupError: string | null;
}

/**
 * 选择新的本机存储目录并迁移现有曲谱、录音与练习记录。
 * 首页与个人中心共用同一流程，取消选择时抛出 AbortError。
 */
export async function changeStorageLocation(): Promise<StorageLocationChangeResult> {
  if (!isFileSystemAccessSupported()) {
    throw new Error('NOT_SUPPORTED');
  }
  const currentHandle = await getSavedDirectoryHandle();
  const location = await pickStorageDirectory(currentHandle);
  await migrateScoresToFileSystem();
  await prepareRecordingDirectory().catch(() => undefined);
  await migrateRecordingsToFileSystem().catch(() => undefined);
  await migratePracticeLogToFileSystem().catch(() => undefined);
  return { location, backupError: getFilesystemSyncError() };
}
