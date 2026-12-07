/** 录音功能共用的格式、错误提示与 MIME 选择。 */

/** MediaRecorder 支持的容器优先级：优先体积小的 Opus，Safari 回退到 mp4。 */
const RECORDING_MIME_TYPES = [
  'audio/webm;codecs=opus',
  'audio/webm',
  'audio/mp4',
  'audio/ogg;codecs=opus',
  'audio/ogg',
] as const;

/** 返回浏览器支持的第一个录音 MIME 类型；都不支持时返回 undefined。 */
export function selectRecordingMimeType(isSupported: (type: string) => boolean): string | undefined {
  return RECORDING_MIME_TYPES.find(type => isSupported(type));
}

/** 秒数格式化为 `m:ss`，用于录音时长展示。 */
export function formatRecordingDuration(seconds: number): string {
  const safe = Number.isFinite(seconds) && seconds > 0 ? seconds : 0;
  const total = Math.round(safe);
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, '0')}`;
}

/** 把 getUserMedia / MediaRecorder 的异常翻译为可展示的提示。 */
export function describeMicrophoneError(error: unknown): string {
  if (!error || typeof error !== 'object') return '录音启动失败，请重试';
  const name = (error as { name?: unknown }).name;
  if (name === 'NotAllowedError' || name === 'SecurityError') return '麦克风权限被拒绝';
  if (name === 'NotFoundError') return '没有找到可用的麦克风';
  if (name === 'NotReadableError') return '麦克风被其他应用占用';
  return '录音启动失败，请重试';
}
