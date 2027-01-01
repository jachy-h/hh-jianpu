/** 本机存储位置设置相关固定文案。 */
export const storageLocationText = {
  cardTitle: '本机存储位置',
  loading: '正在读取存储位置…',
  browserLabel: '浏览器存储',
  browserDescription: '曲谱、录音与练习记录保存在当前浏览器中。',
  folderDescription: (name: string) => `曲谱、录音与练习记录保存在本地文件夹「${name}」。`,
  change: '更改存储位置',
  changing: '选择中…',
  unsupported: '您的浏览器不支持本地文件系统访问，请使用 Chrome 86+ 或 Edge 86+ 浏览器',
  changeFailed: '更改存储位置失败，请重试',
  backupFailed: (error: string) => `浏览器曲谱已保存，但本地文件夹备份失败：${error}`,
} as const;

/** 把更改存储位置时的异常转换为用户可读提示；用户取消返回空字符串。 */
export function formatStorageChangeError(error: unknown): string {
  if (error instanceof Error && error.name === 'AbortError') return '';
  if (error instanceof Error && error.message === 'NOT_SUPPORTED') return storageLocationText.unsupported;
  return storageLocationText.changeFailed;
}
