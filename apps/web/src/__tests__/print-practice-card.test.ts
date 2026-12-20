import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { parse } from '@hh-jianpu/core';

const mocks = vi.hoisted(() => ({
  createPracticePostcardBlobs: vi.fn(),
  printShareCardPages: vi.fn(),
  createObjectURL: vi.fn((blob: Blob) => `blob:page-${blob.size}`),
  revokeObjectURL: vi.fn(),
  setTimeout: vi.fn(),
}));

vi.mock('../components/ShareCard/exportPracticePostcard', () => ({
  createPracticePostcardBlobs: mocks.createPracticePostcardBlobs,
}));
vi.mock('../components/ShareCard/printShareCard', () => ({
  printShareCardPages: mocks.printShareCardPages,
}));

import { printPracticeCard } from '../components/ShareCard/printPracticeCard';

function parseScore() {
  const { score, errors } = parse('Title: 小星星\nQ 1 1 5 5 | 6 6 5 - |');
  expect(errors).toEqual([]);
  if (!score) throw new Error('测试谱面解析失败');
  return score;
}

describe('列表页打印练习卡', () => {
  beforeEach(() => {
    mocks.createPracticePostcardBlobs.mockReset();
    mocks.printShareCardPages.mockReset();
    mocks.createObjectURL.mockClear();
    mocks.revokeObjectURL.mockClear();
    mocks.setTimeout.mockReset();
    vi.stubGlobal('URL', {
      createObjectURL: mocks.createObjectURL,
      revokeObjectURL: mocks.revokeObjectURL,
    });
    vi.stubGlobal('window', { setTimeout: mocks.setTimeout });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('生成练习卡页面并打印，结束后延迟回收临时 URL', async () => {
    const score = parseScore();
    mocks.createPracticePostcardBlobs.mockResolvedValue([
      { blob: new Blob(['a']), fileName: 'a.png', index: 0 },
      { blob: new Blob(['bb']), fileName: 'b.png', index: 1 },
    ]);
    mocks.printShareCardPages.mockResolvedValue(undefined);

    await printPracticeCard(score, '列表标题');

    expect(mocks.createPracticePostcardBlobs).toHaveBeenCalledWith(score, { title: '列表标题' });
    expect(mocks.printShareCardPages).toHaveBeenCalledWith(['blob:page-1', 'blob:page-2'], '小星星');
    expect(mocks.revokeObjectURL).not.toHaveBeenCalled();
    expect(mocks.setTimeout).toHaveBeenCalledWith(expect.any(Function), 60_000);
    const callback = mocks.setTimeout.mock.calls[0][0] as () => void;
    callback();
    expect(mocks.revokeObjectURL).toHaveBeenCalledWith('blob:page-1');
    expect(mocks.revokeObjectURL).toHaveBeenCalledWith('blob:page-2');
    expect(mocks.revokeObjectURL).toHaveBeenCalledTimes(2);
  });

  it('曲谱缺少元数据标题时使用列表回退标题', async () => {
    const parsed = parse('Q 1 1 5 5 | 6 6 5 - |');
    expect(parsed.errors).toEqual([]);
    if (!parsed.score) throw new Error('测试谱面解析失败');
    const score = parsed.score;
    mocks.createPracticePostcardBlobs.mockResolvedValue([{ blob: new Blob(['a']), fileName: 'a.png', index: 0 }]);
    mocks.printShareCardPages.mockResolvedValue(undefined);

    await printPracticeCard(score, '列表标题');

    expect(mocks.printShareCardPages).toHaveBeenCalledWith(['blob:page-1'], '列表标题');
  });

  it('打印失败时立即回收临时 URL 并抛出错误', async () => {
    const score = parseScore();
    mocks.createPracticePostcardBlobs.mockResolvedValue([
      { blob: new Blob(['a']), fileName: 'a.png', index: 0 },
      { blob: new Blob(['bb']), fileName: 'b.png', index: 1 },
    ]);
    mocks.printShareCardPages.mockRejectedValue(new Error('打印失败，请重试'));

    await expect(printPracticeCard(score)).rejects.toThrow('打印失败，请重试');
    expect(mocks.revokeObjectURL).toHaveBeenCalledWith('blob:page-1');
    expect(mocks.revokeObjectURL).toHaveBeenCalledWith('blob:page-2');
    expect(mocks.setTimeout).not.toHaveBeenCalled();
  });
});
