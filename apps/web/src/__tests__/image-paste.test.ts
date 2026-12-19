import { describe, expect, it } from 'vitest';
import { clipboardImageFile } from '../components/ImageImport/clipboardImage';

const image = (name: string, type = 'image/png') => ({ name, type }) as unknown as File;

const clipboard = (
  files: File[],
  items: Array<{ kind: string; type: string; getAsFile: () => File | null }> = [],
) => ({ files, items } as unknown as DataTransfer);

describe('clipboardImageFile', () => {
  it('优先从 files 中取图片', () => {
    const file = image('shot.png');
    expect(clipboardImageFile(clipboard([file]))).toBe(file);
  });

  it('files 没有图片时回退到 items', () => {
    const file = image('shot.png');
    const item = { kind: 'file', type: 'image/png', getAsFile: () => file };
    expect(clipboardImageFile(clipboard([], [item]))).toBe(file);
  });

  it('忽略非图片条目', () => {
    const text = { kind: 'string', type: 'text/plain', getAsFile: () => null };
    expect(clipboardImageFile(clipboard([], [text]))).toBeNull();
  });

  it('没有图片或没有剪贴板数据时返回 null', () => {
    expect(clipboardImageFile(clipboard([]))).toBeNull();
    expect(clipboardImageFile(null)).toBeNull();
  });
});
