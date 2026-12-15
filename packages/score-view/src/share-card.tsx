import React from 'react';
import { createRoot } from 'react-dom/client';
import { flushSync } from 'react-dom';
import { createLayout, createNoteMetrics, getMeasureTimeSignatures } from '@hh-jianpu/core';
import type { Score } from '@hh-jianpu/core';
import MeasureView from './MeasureView.js';
import { createSlurSegments } from './slur-segments.js';
import { createIntroSegments } from './intro-segments.js';
import { readDesignColor, SCORE_COLORS } from './score-colors.js';

export type ShareCardFormat = 'portrait' | 'square' | 'story';

export interface ShareCardOptions {
  /** 卡片标题；默认读取曲谱元数据标题。 */
  readonly name?: string;
  /** 页脚品牌名。 */
  readonly brand?: string;
  /** 页脚标语。 */
  readonly tagline?: string;
  /** 可选的站点地址，会显示在品牌名下方。 */
  readonly siteUrl?: string;
  /** 可选二维码图片地址。加载失败时不影响卡片生成。 */
  readonly qrUrl?: string;
  /** 卡片比例，默认 3:4。 */
  readonly format?: ShareCardFormat;
}

interface CardLayout {
  readonly width: number;
  readonly height: number;
  readonly margin: number;
  readonly headerY: number;
  readonly introY: number;
  readonly titleY: number;
  readonly metaY: number;
  readonly ruleY: number;
  readonly excerptTop: number;
  readonly excerptMaxHeight: number;
  readonly captionY: number;
  readonly progressY: number;
  readonly taglineY: number;
  readonly brandY: number;
  readonly urlY: number;
  readonly titleSize: number;
  readonly metaSize: number;
  readonly taglineSize: number;
  readonly brandSize: number;
  readonly urlSize: number;
  readonly qrSize: number;
}

const CARD_LAYOUTS: Record<ShareCardFormat, CardLayout> = {
  portrait: {
    width: 900, height: 1200, margin: 86,
    headerY: 135, introY: 258, titleY: 338, metaY: 390, ruleY: 426,
    excerptTop: 476, excerptMaxHeight: 430,
    captionY: 920, progressY: 980, taglineY: 1050, brandY: 1102, urlY: 1132,
    titleSize: 56, metaSize: 20, taglineSize: 26, brandSize: 16, urlSize: 15, qrSize: 120,
  },
  square: {
    width: 1080, height: 1080, margin: 103,
    headerY: 105, introY: 220, titleY: 300, metaY: 352, ruleY: 390,
    excerptTop: 430, excerptMaxHeight: 330,
    captionY: 800, progressY: 840, taglineY: 900, brandY: 950, urlY: 980,
    titleSize: 62, metaSize: 24, taglineSize: 30, brandSize: 18, urlSize: 17, qrSize: 120,
  },
  story: {
    width: 1080, height: 1920, margin: 103,
    headerY: 150, introY: 330, titleY: 430, metaY: 492, ruleY: 535,
    excerptTop: 600, excerptMaxHeight: 700,
    captionY: 1380, progressY: 1480, taglineY: 1600, brandY: 1670, urlY: 1705,
    titleSize: 68, metaSize: 26, taglineSize: 32, brandSize: 20, urlSize: 18, qrSize: 160,
  },
};

export function getShareCardSize(format: ShareCardFormat = 'portrait'): { width: number; height: number } {
  const { width, height } = CARD_LAYOUTS[format];
  return { width, height };
}

function withTimeout<T>(promise: Promise<T>, ms = 5000): Promise<T> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('分享卡生成超时')), ms);
    promise.then(
      value => { clearTimeout(timer); resolve(value); },
      error => { clearTimeout(timer); reject(error); },
    );
  });
}

function loadImage(image: HTMLImageElement, src: string, errorMessage: string): Promise<void> {
  return withTimeout(new Promise<void>((resolve, reject) => {
    image.onload = () => resolve();
    image.onerror = () => reject(new Error(errorMessage));
    image.src = src;
  }));
}

function cardTitle(score: Score, options: ShareCardOptions): string {
  return options.name?.trim() || score.metadata.title?.trim() || '未命名曲谱';
}

/** 使用谱面同一套布局与音符组件，导出完整行的开头片段。 */
export function createScoreExcerpt(score: Score): string {
  const layout = createLayout(score, { width: 720, noteFontSize: 26, marginTop: 48, respectSourceLineBreaks: false, measuresPerLine: 3 });
  const metrics = createNoteMetrics(26);
  const strokeWidth = metrics.slur.strokeWidth;
  const lines = layout.lines.slice(0, score.secondaryVoice ? 1 : 2);
  const last = lines[lines.length - 1];
  const height = last ? last.y + last.height + 32 : 180;
  const signatures = getMeasureTimeSignatures(score.measures, score.metadata.timeSignature);
  const timeSignatures = new Map(score.measures.map((measure, index) => [measure.number, signatures[index]]));
  const host = document.createElement('div');
  const root = createRoot(host);
  try {
    flushSync(() => root.render(React.createElement('svg', { xmlns: 'http://www.w3.org/2000/svg', width: 720, height, viewBox: `0 0 720 ${height}` },
      ...lines.flatMap(line => [...line.measures, ...(line.secondaryMeasures ?? [])].map(measure => {
        const signature = timeSignatures.get(measure.measure.number);
        const differsFromInitial = signature !== undefined
          && (signature.beats !== score.metadata.timeSignature.beats || signature.beatValue !== score.metadata.timeSignature.beatValue);
        return React.createElement(MeasureView, {
          key: `${measure.voiceId}-${measure.measure.number}`, layout: measure, currentNoteIndex: layout.allNotes.find(note => note.note.type === 'note')?.index ?? -1, noteFontSize: 26,
          timeSignature: signature,
          showTimeSignature: measure.voiceId !== 'lower' && (Boolean(measure.measure.timeSignatureChange)
            || (line.measures[0] === measure && differsFromInitial)),
          joinedRepeatStart: [...line.measures, ...(line.secondaryMeasures ?? [])].some(previous => previous.voiceId === measure.voiceId && previous.measure.number === measure.measure.number - 1 && previous.measure.combinedRepeat),
          joinedRepeatEnd: Boolean(measure.measure.combinedRepeat && [...line.measures, ...(line.secondaryMeasures ?? [])].some(next => next.voiceId === measure.voiceId && next.measure.number === measure.measure.number + 1 && next.measure.repeatStart)),
        });
      })),
      ...createSlurSegments(layout, 26).filter(segment => segment.line < lines.length).map(segment => React.createElement('path', { key: `${segment.voiceId}-${segment.group}-${segment.line}`, d: segment.path, fill: 'none', stroke: SCORE_COLORS.ink, strokeWidth })),
      ...createIntroSegments(layout, 26).filter(segment => segment.line < lines.length).flatMap(segment => [
        React.createElement('path', { key: `${segment.voiceId}-intro-${segment.group}-${segment.line}-open`, d: segment.openPath, fill: 'none', stroke: SCORE_COLORS.ink, strokeWidth, strokeLinecap: 'round' }),
        React.createElement('path', { key: `${segment.voiceId}-intro-${segment.group}-${segment.line}-close`, d: segment.closePath, fill: 'none', stroke: SCORE_COLORS.ink, strokeWidth, strokeLinecap: 'round' }),
      ]),
    )));
    const svg = host.querySelector('svg');
    if (!svg) throw new Error('无法生成曲谱片段');
    const colors = getComputedStyle(document.documentElement);
    for (const element of svg.querySelectorAll('[fill], [stroke]')) {
      for (const attribute of ['fill', 'stroke']) {
        const match = element.getAttribute(attribute)?.match(/^var\(--hh-([a-z-]+)\)$/);
        if (match) element.setAttribute(attribute, readDesignColor(match[1], colors));
      }
    }
    return new XMLSerializer().serializeToString(svg);
  } finally { root.unmount(); }
}

async function renderShareCardCanvas(score: Score, options: ShareCardOptions): Promise<HTMLCanvasElement> {
  const layout = CARD_LAYOUTS[options.format ?? 'portrait'];
  const { width, height, margin } = layout;

  if (typeof document !== 'undefined' && document.fonts?.ready) {
    await withTimeout(document.fonts.ready, 3000).catch(() => undefined);
  }

  const excerpt = new Image();
  await loadImage(
    excerpt,
    `data:image/svg+xml;charset=utf-8,${encodeURIComponent(createScoreExcerpt(score))}`,
    '无法生成曲谱片段',
  );

  let qr: HTMLImageElement | null = null;
  if (options.qrUrl) {
    const candidate = new Image();
    try {
      await loadImage(candidate, options.qrUrl, '无法生成二维码');
      qr = candidate;
    } catch {
      qr = null;
    }
  }

  const name = cardTitle(score, options);
  const brand = options.brand ?? '哈哈简谱 · 随身谱本';
  const tagline = options.tagline ?? '听着旋律，看着简谱，一起练。';
  const frame = Math.round(width * 0.0467);
  const headerSize = Math.round(width * 0.02);
  const captionSize = Math.round(width * 0.0178);
  const introSize = Math.round(width * 0.02);
  const titleMaxWidth = width - 2 * margin - 4;

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('无法生成分享图片');

  const colors = getComputedStyle(document.documentElement);
  const ink = readDesignColor('text-primary', colors);
  const secondary = readDesignColor('text-secondary', colors);
  const primary = readDesignColor('primary', colors);
  const accent = readDesignColor('accent', colors);
  const progress = readDesignColor('beat-active', colors);
  const onPrimary = readDesignColor('primary-foreground', colors);
  const paper = readDesignColor('surface', colors);
  const border = readDesignColor('border', colors);

  ctx.fillStyle = primary;
  ctx.fillRect(0, 0, width, height);
  ctx.fillStyle = paper;
  ctx.fillRect(frame, frame, width - frame * 2, height - frame * 2);

  ctx.fillStyle = accent;
  ctx.beginPath();
  ctx.arc(width - margin - headerSize * 1.4, layout.headerY - headerSize * 0.4, headerSize * 1.4, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = ink;
  ctx.font = `bold ${headerSize}px sans-serif`;
  ctx.textAlign = 'center';
  ctx.fillText('♪', width - margin - headerSize * 1.4, layout.headerY);
  ctx.textAlign = 'left';
  ctx.fillText('动态简谱 · 跟着音符一起练', margin, layout.headerY);
  ctx.textAlign = 'left'; ctx.fillStyle = secondary; ctx.font = `${introSize}px sans-serif`; ctx.fillText('今日，练这一首', margin, layout.introY);
  ctx.fillStyle = ink; ctx.font = `bold ${layout.titleSize}px serif`;
  // 长曲名缩小字号，保留完整标题。
  while (ctx.measureText(name).width > titleMaxWidth && Number.parseInt(ctx.font.match(/\d+/)?.[0] ?? '56') > 22) {
    const size = Number.parseInt(ctx.font.match(/\d+/)?.[0] ?? '56') - 2; ctx.font = `bold ${size}px serif`;
  }
  ctx.fillText(name, margin - 2, layout.titleY, titleMaxWidth);

  ctx.fillStyle = secondary; ctx.font = `${layout.metaSize}px serif`;
  ctx.fillText(`1=${score.metadata.key}     ${score.metadata.timeSignature.beats}/${score.metadata.timeSignature.beatValue}     ♩=${score.metadata.tempo}`, margin, layout.metaY);
  ctx.strokeStyle = border; ctx.beginPath(); ctx.moveTo(margin, layout.ruleY); ctx.lineTo(width - margin, layout.ruleY); ctx.stroke();

  const scale = Math.min(1, layout.excerptMaxHeight / excerpt.height);
  ctx.drawImage(excerpt, (width - 720 * scale) / 2, layout.excerptTop + (layout.excerptMaxHeight - excerpt.height * scale) / 2, 720 * scale, excerpt.height * scale);

  ctx.fillStyle = secondary; ctx.font = `${captionSize}px sans-serif`; ctx.fillText('蓝色音符随播放移动 · 曲谱节选', margin, layout.captionY);

  const progressRadius = Math.round(width * 0.0244);
  const progressLeft = margin + 22;
  const progressLineStart = margin + 64;
  const progressLineEnd = width - margin - 4;
  const progressFillEnd = progressLineStart + Math.round(200 * width / 900);
  ctx.fillStyle = primary; ctx.beginPath(); ctx.arc(progressLeft, layout.progressY, progressRadius, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = onPrimary; ctx.beginPath();
  ctx.moveTo(progressLeft - 5, layout.progressY - 11);
  ctx.lineTo(progressLeft - 5, layout.progressY + 11);
  ctx.lineTo(progressLeft + 12, layout.progressY);
  ctx.closePath(); ctx.fill();
  ctx.strokeStyle = border; ctx.lineWidth = Math.max(3, Math.round(width * 0.0055));
  ctx.beginPath(); ctx.moveTo(progressLineStart, layout.progressY); ctx.lineTo(progressLineEnd, layout.progressY); ctx.stroke();
  ctx.strokeStyle = progress; ctx.beginPath(); ctx.moveTo(progressLineStart, layout.progressY); ctx.lineTo(progressFillEnd, layout.progressY); ctx.stroke();
  ctx.fillStyle = progress; ctx.beginPath(); ctx.arc(progressFillEnd, layout.progressY, Math.round(width * 0.0078), 0, Math.PI * 2); ctx.fill();

  ctx.fillStyle = ink; ctx.font = `${layout.taglineSize}px serif`; ctx.fillText(tagline, margin, layout.taglineY);
  ctx.fillStyle = secondary; ctx.font = `${layout.brandSize}px sans-serif`; ctx.fillText(brand, margin, layout.brandY);
  if (options.siteUrl) {
    ctx.fillStyle = secondary; ctx.font = `${layout.urlSize}px sans-serif`; ctx.fillText(options.siteUrl, margin, layout.urlY);
  }

  if (qr) {
    const qrSize = layout.qrSize;
    const qrX = width - margin - qrSize;
    const qrY = height - margin - qrSize;
    ctx.drawImage(qr, qrX, qrY, qrSize, qrSize);
    ctx.fillStyle = secondary; ctx.font = `${Math.round(width * 0.0145)}px sans-serif`;
    ctx.textAlign = 'center'; ctx.fillText('扫码打开', qrX + qrSize / 2, qrY + qrSize + Math.round(width * 0.02)); ctx.textAlign = 'left';
  }

  return canvas;
}

/** 生成分享卡，用示意高亮展示动态跟谱。 */
export async function createShareCardBlob(score: Score, options: ShareCardOptions = {}): Promise<Blob> {
  const canvas = await renderShareCardCanvas(score, options);
  return new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(blob => blob ? resolve(blob) : reject(new Error('无法生成分享图片')), 'image/png');
  });
}

/** data URL 版本，供需要直接传字符串的容器（如小红书 postNote）使用。 */
export async function createShareCardDataUrl(score: Score, options: ShareCardOptions = {}): Promise<string> {
  const canvas = await renderShareCardCanvas(score, options);
  return canvas.toDataURL('image/png');
}
