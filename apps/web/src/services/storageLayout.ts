/**
 * 用户所选目录下的固定布局：
 *
 * path_a/
 * ├── 曲谱/      # 个人曲谱 JSONC
 * ├── 录音/      # 录音音频与元数据
 * └── hh-jianpu-manifest.json
 *
 * 旧版目录中的曲谱直接位于根目录，读取时仍会兼容扫描。
 */

export const SCORES_DIRECTORY_NAME = '曲谱';
export const RECORDINGS_DIRECTORY_NAME = '录音';
export const MANIFEST_FILE_NAME = 'hh-jianpu-manifest.json';

/** 录音元数据文件格式标识。 */
export const RECORDING_METADATA_FORMAT = 'hh-jianpu-recording';

/** 目录/文件名是否只由安全字符组成（用于从目录读取后拼路径）。 */
export function isSafeStorageSegment(value: string): boolean {
  return /^[A-Za-z0-9_-]+$/.test(value);
}
