/** 听音识谱音频限制：文件大小与时长共用，页面和弹窗保持同一口径。 */
export const MAX_AUDIO_FILE_BYTES = 20 * 1024 * 1024;
export const MAX_AUDIO_DURATION_SECONDS = 300;
export const MAX_AUDIO_FILE_MB = 20;
export const MAX_AUDIO_MINUTES = 5;

export const AUDIO_LIMIT_HINT = `最长 ${MAX_AUDIO_MINUTES} 分钟 · 最大 ${MAX_AUDIO_FILE_MB} MB`;

export function formatDurationLimit(seconds: number): string {
  if (seconds >= 60 && seconds % 60 === 0) return `${seconds / 60} 分钟`;
  return `${seconds} 秒`;
}

export function formatRecognitionTime(milliseconds: number): string {
  return milliseconds >= 1000 ? `${(milliseconds / 1000).toFixed(1)} 秒` : `${milliseconds} 毫秒`;
}
