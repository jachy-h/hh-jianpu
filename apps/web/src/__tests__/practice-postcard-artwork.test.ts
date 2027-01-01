import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { parse } from '@hh-jianpu/core';

const mocks = vi.hoisted(() => {
  const render = vi.fn();
  const unmount = vi.fn();
  return {
    render,
    unmount,
    createRoot: vi.fn(() => ({ render, unmount })),
    flushSync: vi.fn((callback: () => void) => callback()),
    loadPostcardImage: vi.fn(async (source: string) => ({ source })),
    artworkToDataUrl: vi.fn((image: { source: string }) => `data:image/png;base64,${image.source}`),
    decodePostcardSvg: vi.fn(async () => ({ image: { decoded: true }, dispose: vi.fn() })),
    resultCanvasToBlob: vi.fn(async () => new Blob(['png'], { type: 'image/png' })),
    drawImage: vi.fn(),
  };
});

vi.mock('react-dom/client', () => ({ createRoot: mocks.createRoot }));
vi.mock('react-dom', () => ({ flushSync: mocks.flushSync }));
vi.mock('../components/Postcard/postcardExport', () => ({
  loadPostcardImage: mocks.loadPostcardImage,
  artworkToDataUrl: mocks.artworkToDataUrl,
  decodePostcardSvg: mocks.decodePostcardSvg,
}));
vi.mock('../components/Player/result-templates/exportMoonlitResult', () => ({
  resultCanvasToBlob: mocks.resultCanvasToBlob,
}));

import {
  clearPracticePostcardArtworkCacheForTests, createPracticePostcardBlobs,
} from '../components/ShareCard/exportPracticePostcard';
import { DEFAULT_PRACTICE_CARD_ARTWORK_ID } from '../components/ShareCard/practicePostcard';
import { XIAO_ARTWORKS } from '../components/Player/result-templates/xiaoArtworks';

class FakeSvg {}
const fakeCanvas = { width: 0, height: 0, getContext: () => ({ drawImage: mocks.drawImage }) };
const fakeHost = { querySelector: () => new FakeSvg() };

function parseScore(source = '1 1 5 5 | 6 6 5 - |') {
  const { score, errors } = parse(source);
  expect(errors).toEqual([]);
  if (!score) throw new Error('测试谱面解析失败');
  return score;
}

describe('练习卡导出所选插画', () => {
  beforeEach(() => {
    clearPracticePostcardArtworkCacheForTests();
    vi.stubGlobal('SVGSVGElement', FakeSvg);
    vi.stubGlobal('document', {
      fonts: undefined,
      createElement: vi.fn((tag: string) => (tag === 'canvas' ? fakeCanvas : fakeHost)),
    });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('按选择的插画加载并导出练习卡', async () => {
    const chosen = XIAO_ARTWORKS[2];
    const pages = await createPracticePostcardBlobs(parseScore(), { artworkId: chosen.id });
    expect(mocks.loadPostcardImage).toHaveBeenCalledWith(chosen.source);
    expect(mocks.artworkToDataUrl).toHaveBeenCalledWith({ source: chosen.source });
    expect(pages).toHaveLength(1);
    expect(pages[0].fileName).toBe('未命名曲谱-练习卡.png');
    expect(pages[0].index).toBe(0);
  });

  it('未知插画 id 回退到默认月下箫声', async () => {
    const fallback = XIAO_ARTWORKS.find(artwork => artwork.id === DEFAULT_PRACTICE_CARD_ARTWORK_ID);
    if (!fallback) throw new Error('缺少默认插画');
    await createPracticePostcardBlobs(parseScore(), { artworkId: 'missing-artwork' });
    expect(mocks.loadPostcardImage).toHaveBeenCalledWith(fallback.source);
  });

  it('同一插画重复生成时复用已转换的 data URL', async () => {
    const chosen = XIAO_ARTWORKS[1];
    await createPracticePostcardBlobs(parseScore(), { artworkId: chosen.id });
    await createPracticePostcardBlobs(parseScore(), { artworkId: chosen.id });
    expect(mocks.loadPostcardImage).toHaveBeenCalledTimes(1);
  });

  it('插画加载失败不缓存，重试时会重新加载', async () => {
    const chosen = XIAO_ARTWORKS[3];
    mocks.loadPostcardImage.mockRejectedValueOnce(new Error('图片加载失败'));
    await expect(createPracticePostcardBlobs(parseScore(), { artworkId: chosen.id })).rejects.toThrow('图片加载失败');
    const pages = await createPracticePostcardBlobs(parseScore(), { artworkId: chosen.id });
    expect(mocks.loadPostcardImage).toHaveBeenCalledTimes(2);
    expect(pages).toHaveLength(1);
  });

  it('提供本地上传邮票 data URL 时优先使用它而不是内置插画', async () => {
    const source = 'data:image/jpeg;base64,AAAA';
    const pages = await createPracticePostcardBlobs(parseScore(), { artworkSource: source });
    expect(mocks.loadPostcardImage).toHaveBeenCalledWith(source);
    expect(mocks.artworkToDataUrl).toHaveBeenCalledWith({ source });
    expect(pages).toHaveLength(1);
  });

  it('关闭邮票时不加载任何邮票图片', async () => {
    const pages = await createPracticePostcardBlobs(parseScore(), { showStamp: false });
    expect(mocks.loadPostcardImage).not.toHaveBeenCalled();
    expect(mocks.decodePostcardSvg).toHaveBeenCalledTimes(1);
    expect(pages).toHaveLength(1);
  });
});
