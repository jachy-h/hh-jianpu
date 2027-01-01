import type { PlaybackLayoutMode } from '../../features/time-score/layoutOptions';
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
/** 练习卡默认页面左右边距；与页眉、谱面和页脚共用。 */
export const DEFAULT_PRACTICE_CARD_PAGE_MARGIN = 56;
export const PRACTICE_CARD_PAGE_MARGIN_LIMITS = { min: 32, max: 80 } as const;
/** 练习卡使用更紧凑的音符字号与行距，减少多页孤行；不影响结算明信片。 */
export const PRACTICE_CARD_COMPACT_NOTE_SIZE = 19;
const PRACTICE_CARD_COMPACT_SPACING: PostcardLyricSpacing = {
  lyricGap: 3,
  staffGap: 6,
  slurHeadroom: 10,
};

export interface PracticeCardLayout {
  layoutMode: PlaybackLayoutMode;
  noteSize: number;
  columns: number;
  staffGap: number;
  pageMargin: number;
  /** 是否显示米色明信片底纸、折痕与纸纹；默认关闭，使用纯白纸面。 */
  showBackground: boolean;
  respectSourceLineBreaks: boolean;
  showLyrics: boolean;
}

export function initialCardLayout(score: Score): PracticeCardLayout {
  const short = score.measures.length <= 12 && !score.secondaryVoice
    && score.measures.every(measure => measure.notes.length <= 8);
  return {
    layoutMode: 'natural', noteSize: short ? 26 : PRACTICE_CARD_COMPACT_NOTE_SIZE,
    columns: DEFAULT_POSTCARD_SCORE_OPTIONS.columns, staffGap: short ? 16 : 6,
    pageMargin: DEFAULT_PRACTICE_CARD_PAGE_MARGIN,
    showBackground: false,
    respectSourceLineBreaks: false, showLyrics: true,
  };
}

export interface PracticePostcardOptions extends PracticeAnnotationOptions {
  readonly layout?: PracticeCardLayout;
  /** 曲名缺失时的回退标题（例如列表中的曲谱名）。 */
  readonly title?: string;
  readonly createdAt?: number;
  /** 邮票插画在结算插画池中的 id；缺省或未知时回退默认插画。 */
  readonly artworkId?: string;
  /** 本地上传邮票的 data URL；提供时优先于内置插画 id。 */
  readonly artworkSource?: string;
  /** 是否在练习卡上显示邮票、邮戳与插画；默认显示。 */
  readonly showStamp?: boolean;
}

export interface PracticePostcardPageData {
  readonly page: PracticePostcardPage;
  readonly title: string;
  readonly createdAt: number;
  readonly caption: string;
  readonly footerLeft: string;
  readonly showStamp: boolean;
  readonly showBackground: boolean;
  /** 使用本地上传邮票时不绘制邮票底部印字。 */
  readonly customStamp: boolean;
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
    noteSize: options.layout?.noteSize ?? PRACTICE_CARD_COMPACT_NOTE_SIZE,
    columns: options.layout?.columns ?? DEFAULT_POSTCARD_SCORE_OPTIONS.columns,
    layoutMode: options.layout?.layoutMode ?? 'natural',
    respectSourceLineBreaks: options.layout?.respectSourceLineBreaks ?? false,
    showLyrics: options.layout?.showLyrics ?? true,
    margin: options.layout?.pageMargin ?? DEFAULT_PRACTICE_CARD_PAGE_MARGIN,
    spacing: {
      ...PRACTICE_CARD_COMPACT_SPACING,
      staffGap: options.layout?.staffGap ?? PRACTICE_CARD_COMPACT_SPACING.staffGap,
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
    showStamp: options.showStamp ?? true,
    showBackground: options.layout?.showBackground ?? false,
    customStamp: Boolean(options.artworkSource),
    annotations: { showSolfege, showRhythm },
    rhythmContinuation: showRhythm ? practiceRhythmContinuation(score, page.start + page.count) : undefined,
  }));
}
