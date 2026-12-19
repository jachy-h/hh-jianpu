/**
 * 剪贴板取图
 * 兼容不同浏览器对粘贴图片的暴露方式：优先 files，再回退到 items。
 */

export function clipboardImageFile(data: DataTransfer | null): File | null {
  if (!data) return null;

  const fromFiles = Array.from(data.files ?? []).find(file => file.type.startsWith('image/'));
  if (fromFiles) return fromFiles;

  for (const item of Array.from(data.items ?? [])) {
    if (item.kind !== 'file' || !item.type.startsWith('image/')) continue;
    const file = item.getAsFile();
    if (file) return file;
  }

  return null;
}
