import React from 'react';
import { createRoot } from 'react-dom/client';
import { flushSync } from 'react-dom';
import type { Score } from '@hh-jianpu/core';
import { POSTCARD_EXPORT_SCALE } from '../Player/result-templates/postcardGeometry';
import { resultCanvasToBlob } from '../Player/result-templates/exportMoonlitResult';
import { artworkToDataUrl, decodePostcardSvg, loadPostcardImage } from '../Postcard/postcardExport';
import { PracticePostcard } from './PracticePostcardView';
import {
  createPracticePostcardPages, resolvePracticeCardArtwork, type PracticePostcardOptions,
} from './practicePostcard';
import { PRACTICE_CARD_UNAVAILABLE, practiceCardFileName } from './share-card-utils';

export interface PracticePostcardBlobPage {
  readonly blob: Blob;
  readonly fileName: string;
  readonly index: number;
}

async function waitForFonts(): Promise<void> {
  if (typeof document === 'undefined' || !document.fonts?.ready) return;
  await Promise.race([
    document.fonts.ready,
    new Promise<void>(resolve => { window.setTimeout(resolve, 3000); }),
  ]);
}

const artworkDataUrlCache = new Map<string, Promise<string>>();

/** 同一插画在多页/重复切换时只解码转换一次；失败不缓存以便重试。 */
function loadArtworkDataUrl(artworkId: string, source: string): Promise<string> {
  const cached = artworkDataUrlCache.get(artworkId);
  if (cached) return cached;
  const pending = loadPostcardImage(source).then(artworkToDataUrl);
  artworkDataUrlCache.set(artworkId, pending);
  pending.catch(() => {
    if (artworkDataUrlCache.get(artworkId) === pending) artworkDataUrlCache.delete(artworkId);
  });
  return pending;
}

export function clearPracticePostcardArtworkCacheForTests(): void {
  artworkDataUrlCache.clear();
}

function renderPageSvg(data: ReturnType<typeof createPracticePostcardPages>[number], artwork: string): { svg: SVGSVGElement; unmount: () => void } {
  const host = document.createElement('div');
  const root = createRoot(host);
  try {
    flushSync(() => root.render(React.createElement(PracticePostcard, { data, artwork })));
    const svg = host.querySelector('svg');
    if (!(svg instanceof SVGSVGElement)) throw new Error(PRACTICE_CARD_UNAVAILABLE);
    return { svg, unmount: () => root.unmount() };
  } catch (cause) {
    root.unmount();
    throw cause;
  }
}

/** 按 3 倍分辨率生成练习卡 PNG；长曲按整行分页为多张图片。 */
export async function createPracticePostcardBlobs(
  score: Score,
  options: PracticePostcardOptions = {},
): Promise<PracticePostcardBlobPage[]> {
  const pages = createPracticePostcardPages(score, options);
  if (!pages.length) throw new Error(PRACTICE_CARD_UNAVAILABLE);
  await waitForFonts();
  const showStamp = options.showStamp ?? true;
  const artwork = showStamp
    ? await (options.artworkSource
      ? loadArtworkDataUrl(`custom:${options.artworkSource}`, options.artworkSource)
      : (() => {
          const selected = resolvePracticeCardArtwork(options.artworkId);
          return loadArtworkDataUrl(selected.id, selected.source);
        })())
    : '';
  const results: PracticePostcardBlobPage[] = [];
  for (const data of pages) {
    const { svg, unmount } = renderPageSvg(data, artwork);
    try {
      const width = data.page.settings.paper.width * POSTCARD_EXPORT_SCALE;
      const height = data.page.settings.paper.height * POSTCARD_EXPORT_SCALE;
      const decoded = await decodePostcardSvg(svg, width, height);
      try {
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const context = canvas.getContext('2d');
        if (!context) throw new Error('无法创建练习卡绘图区域');
        context.drawImage(decoded.image, 0, 0, width, height);
        const blob = await resultCanvasToBlob(canvas);
        results.push({
          blob,
          fileName: practiceCardFileName(data.title, data.page.index, data.page.pageCount),
          index: data.page.index,
        });
      } finally {
        decoded.dispose();
      }
    } finally {
      unmount();
    }
  }
  return results;
}
