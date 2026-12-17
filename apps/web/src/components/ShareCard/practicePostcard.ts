import type { Score } from '@hh-jianpu/core';
import {
  POSTCARD_COMPACT_SCORE_TOP, POSTCARD_SCORE_TOP, PRACTICE_POSTCARD_PAPER,
} from '../Player/result-templates/postcardGeometry';
import {
  createPracticePostcardPages as layoutPracticePostcardPages, DEFAULT_POSTCARD_SCORE_OPTIONS, type PracticePostcardPage,
} from '../Player/result-templates/postcardScore';
import { PRACTICE_CARD_BRAND, SHARE_CARD_SITE_URL } from './share-card-utils';

export interface PracticePostcardOptions {
  /** 曲名缺失时的回退标题（例如列表中的曲谱名）。 */
  readonly title?: string;
  readonly createdAt?: number;
}

export interface PracticePostcardPageData {
  readonly page: PracticePostcardPage;
  readonly title: string;
  readonly createdAt: number;
  readonly caption: string;
  readonly footerLeft: string;
}

export function resolvePracticePostcardTitle(score: Score, fallbackTitle?: string): string {
  return score.metadata.title?.trim() || fallbackTitle?.trim() || '未命名曲谱';
}

export function getPracticePostcardCredit(score: Score): string {
  return [score.metadata.custom?.['来源'], score.metadata.custom?.['词曲'] ?? score.metadata.custom?.['作曲']]
    .filter(Boolean).join(' · ');
}

export function getPracticePostcardFooterLeft(score: Score): string {
  const credit = Array.from(getPracticePostcardCredit(score));
  if (!credit.length) return `${PRACTICE_CARD_BRAND} · ${SHARE_CARD_SITE_URL}`;
  const shortCredit = `${credit.slice(0, 12).join('')}${credit.length > 12 ? '…' : ''}`;
  return `${shortCredit} · ${SHARE_CARD_SITE_URL}`;
}

export function formatPracticePostcardCaption(total: number, index: number, pageCount: number): string {
  return pageCount > 1 ? `全谱 · ${total} 小节 · ${index + 1}/${pageCount}` : `全谱 · ${total} 小节`;
}

export function createPracticePostcardPages(
  score: Score,
  options: PracticePostcardOptions = {},
): PracticePostcardPageData[] {
  const pages = layoutPracticePostcardPages(score, {
    ...DEFAULT_POSTCARD_SCORE_OPTIONS,
    paper: PRACTICE_POSTCARD_PAPER,
    fullScoreTop: POSTCARD_SCORE_TOP,
    continuationScoreTop: POSTCARD_COMPACT_SCORE_TOP,
  });
  if (!pages.length) return [];
  const title = resolvePracticePostcardTitle(score, options.title);
  const createdAt = options.createdAt ?? Date.now();
  const footerLeft = getPracticePostcardFooterLeft(score);
  return pages.map(page => ({
    page,
    title,
    createdAt,
    caption: formatPracticePostcardCaption(page.total, page.index, page.pageCount),
    footerLeft,
  }));
}
