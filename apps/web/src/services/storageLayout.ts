/**
 * 用户所选目录下的固定布局：
 *
 * path_a/
 * ├── 曲谱/      # 个人曲谱 JSONC
 * ├── 录音/      # 录音音频与元数据
 * ├── hh-jianpu-manifest.json
 * ├── hh-jianpu-practice-log.json      # 升级前的每日练习记录（只读历史）
 * ├── hh-jianpu-practice-sessions.json # 共享练习会话（次数与热力图来源）
 * └── hh-jianpu-deleted-recordings.json # 单条录音删除墓碑
 *
 * 旧版目录中的曲谱直接位于根目录，读取时仍会兼容扫描。
 */

export const SCORES_DIRECTORY_NAME = '曲谱';
export const RECORDINGS_DIRECTORY_NAME = '录音';
export const MANIFEST_FILE_NAME = 'hh-jianpu-manifest.json';
/** 升级前的每日练习记录文件，继续读取作为历史，新代码不再写入次数。 */
export const PRACTICE_LOG_FILE_NAME = 'hh-jianpu-practice-log.json';
/** 共享练习会话文件：每次练习追加一条，重复同步不重复计数。 */
export const PRACTICE_SESSIONS_FILE_NAME = 'hh-jianpu-practice-sessions.json';
/** 单条录音删除墓碑文件，避免另一环境缓存复活已删录音。 */
export const DELETED_RECORDINGS_FILE_NAME = 'hh-jianpu-deleted-recordings.json';

/** 录音元数据文件格式标识。 */
export const RECORDING_METADATA_FORMAT = 'hh-jianpu-recording';

/** 目录/文件名是否只由安全字符组成（用于从目录读取后拼路径）。 */
export function isSafeStorageSegment(value: string): boolean {
  return /^[A-Za-z0-9_-]+$/.test(value);
}
