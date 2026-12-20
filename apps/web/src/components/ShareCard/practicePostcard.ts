import type { Score } from '@hh-jianpu/core';
import {
  POSTCARD_COMPACT_SCORE_TOP, POSTCARD_SCORE_TOP, PRACTICE_POSTCARD_PAPER,
} from '../Player/result-templates/postcardGeometry';
import {
  createPracticePostcardPages as layoutPracticePostcardPages, DEFAULT_POSTCARD_SCORE_OPTIONS, type PracticePostcardPage,
} from '../Player/result-templates/postcardScore';
import { XIAO_ARTWORKS, getXiaoArtworkById, type XiaoArtwork } from '../Player/result-templates/xiaoArtworks';
import type { PostcardLyricSpacing } from '../Player/result-templates/postcardLyrics';
import { PRACTICE_CARD_BRAND, PRACTICE_CARD_NO_ARTWORK, SHARE_CARD_SITE_URL } from './share-card-utils';
import {
  PRACTICE_RHYTHM_SPACE, PRACTICE_SOLFEGE_SPACE, practiceRhythmContinuation,
  type PracticeAnnotationOptions, type PracticeRhythmContinuation,
} from './practicePostcardAnnotations';

/** 未选择插画时沿用原来的月下箫声，保持旧练习卡默认效果一致。 */
export const DEFAULT_PRACTICE_CARD_ARTWORK_ID = 'xiao-08-moonlit-roof';
/** 练习卡使用更紧凑的音符字号与行距，减少多页孤行；不影响结算明信片。 */
export const PRACTICE_CARD_COMPACT_NOTE_SIZE = 19;
const PRACTICE_CARD_COMPACT_SPACING: PostcardLyricSpacing = {
  lyricGap: 3,
  staffGap: 6,
  slurHeadroom: 10,
};

export interface PracticePostcardOptions extends PracticeAnnotationOptions {
  /** 曲名缺失时的回退标题（例如列表中的曲谱名）。 */
  readonly title?: string;
  readonly createdAt?: number;
  /** 邮票插画在结算插画池中的 id；缺省或未知时回退默认插画。 */
  readonly artworkId?: string;
}

export interface PracticePostcardPageData {
  readonly page: PracticePostcardPage;
  readonly title: string;
  readonly createdAt: number;
  readonly caption: string;
  readonly footerLeft: string;
  readonly annotations: PracticeAnnotationOptions;
  readonly rhythmContinuation?: PracticeRhythmContinuation;
}

export function resolvePracticeCardArtwork(artworkId?: string): XiaoArtwork {
  const artwork = (artworkId ? getXiaoArtworkById(artworkId) : undefined)
    ?? getXiaoArtworkById(DEFAULT_PRACTICE_CARD_ARTWORK_ID)
    ?? XIAO_ARTWORKS[0];
  if (!artwork) throw new Error(PRACTICE_CARD_NO_ARTWORK);
  return artwork;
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
  const { showSolfege = false, showRhythm = false } = options;
  const pages = layoutPracticePostcardPages(score, {
    ...DEFAULT_POSTCARD_SCORE_OPTIONS,
    noteSize: PRACTICE_CARD_COMPACT_NOTE_SIZE,
    spacing: {
      ...PRACTICE_CARD_COMPACT_SPACING,
      solfegeSpace: showSolfege ? PRACTICE_SOLFEGE_SPACE : 0,
      rhythmSpace: showRhythm ? PRACTICE_RHYTHM_SPACE : 0,
    },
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
    annotations: { showSolfege, showRhythm },
    rhythmContinuation: showRhythm ? practiceRhythmContinuation(score, page.start + page.count) : undefined,
  }));
}
