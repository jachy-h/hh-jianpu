import { useId, type CSSProperties, type ReactNode, type Ref } from 'react';
import type { Score, ScoreLayout } from '@hh-jianpu/core';
import { ScoreExcerpt } from '@hh-jianpu/score-view';
import { formatResultDate } from '../Player/result-templates/resultChart';
import type { ArtworkFit } from '../Player/result-templates/postcardGeometry';
import {
  POSTCARD_COMPACT_SCORE_TOP, POSTCARD_FOOTER_HEIGHT, POSTCARD_SCORE_TOP, getPostcardPaperScale,
} from '../Player/result-templates/postcardGeometry';
import { wrapPostcardTitle } from './postcardText';

const SERIF = '"Songti SC", "Noto Serif CJK SC", SimSun, Georgia, serif';
const SCORE_INK = {
  '--hh-note': '#21394b',
  '--hh-text-secondary': '#53616a',
  '--hh-barline': '#586367',
} as CSSProperties;

export interface PostcardPaperContent {
  readonly score: Score;
  readonly layout: ScoreLayout;
  readonly scale: number;
  readonly start: number;
  readonly count: number;
  readonly total: number;
  readonly settings: {
    readonly paper: { readonly width: number; readonly height: number };
    readonly margin: number;
    readonly noteSize: number;
  };
}

export interface PostcardPageInfo {
  /** 0 起始页码。 */
  readonly index: number;
  readonly total: number;
}

export interface PostcardPaperProps {
  readonly title: string;
  readonly createdAt: number;
  readonly artwork: string;
  readonly artworkFit?: ArtworkFit;
  readonly stampLabel?: string;
  readonly excerpt: PostcardPaperContent;
  /** 覆盖默认页脚右侧说明（结算明信片默认按全谱/节选自动生成）。 */
  readonly caption?: string;
  /** 覆盖默认页脚左侧署名。 */
  readonly footerLeft?: string;
  /** 多页练习卡传入页码；续页使用紧凑页眉。 */
  readonly page?: PostcardPageInfo;
  readonly svgRef?: Ref<SVGSVGElement>;
  readonly className?: string;
  /** 静态标注与谱面使用相同的坐标和缩放。 */
  readonly notationOverlay?: ReactNode;
}

function compactPostcardTitle(title: string, limit = 18): string {
  const characters = Array.from(title);
  return characters.length > limit ? `${characters.slice(0, limit - 1).join('')}…` : title;
}

export function PostcardPaper({
  title, createdAt, artwork, artworkFit = 'cover', stampLabel, excerpt, caption, footerLeft, page, svgRef, className, notationOverlay,
}: PostcardPaperProps) {
  const id = useId();
  const { metadata } = excerpt.score;
  const { scale, layout } = excerpt;
  const { width, height } = excerpt.settings.paper;
  const headerScale = getPostcardPaperScale(excerpt.settings.paper);
  const right = width - excerpt.settings.margin;
  const ruleY = height - 61 * headerScale;
  const footerY = height - 31 * headerScale;
  const compact = Boolean(page && page.total > 1 && page.index > 0);
  const scoreTop = (compact ? POSTCARD_COMPACT_SCORE_TOP : POSTCARD_SCORE_TOP) * headerScale;
  const scoreY = scoreTop + Math.max(0, (height - POSTCARD_FOOTER_HEIGHT * headerScale - scoreTop - layout.height * scale) / 2);
  const date = formatResultDate(new Date(createdAt)).replace(/-/g, '.');
  const defaultCaption = excerpt.count === excerpt.total
    ? `全谱 · ${excerpt.total} 小节`
    : `节选 · ${formatRange(excerpt)}`;
  const resolvedCaption = caption ?? defaultCaption;
  const credit = [metadata.custom?.['来源'], metadata.custom?.['词曲'] ?? metadata.custom?.['作曲']]
    .filter(Boolean).join(' · ');
  const creditLimit = width < 420 ? 5 : 17;
  const resolvedFooterLeft = footerLeft ?? `${Array.from(credit).slice(0, creditLimit).join('')}${Array.from(credit).length > creditLimit ? '…' : ''}`;
  const titleLines = wrapPostcardTitle(title);
  const meta = `1=${metadata.key}\u3000${metadata.timeSignature.beats}/${metadata.timeSignature.beatValue}\u3000♩=${metadata.tempo}`;
  const footer = (
    <g fill="#53616a" fontSize={12 * headerScale}>
      <text x={excerpt.settings.margin} y={footerY}>{resolvedFooterLeft}</text>
      <text x={right} y={footerY} textAnchor="end">{resolvedCaption}</text>
    </g>
  );

  return (
    <svg ref={svgRef} className={className ?? 'postcard-paper'} xmlns="http://www.w3.org/2000/svg"
      width={width} height={height} viewBox={`0 0 ${width} ${height}`}
      role="img" aria-label={`${title}，${resolvedCaption}`} fontFamily={SERIF} fill="#21394b" style={SCORE_INK}>
      <defs>
        <linearGradient id={`${id}-fold`}>
          <stop stopColor="#ded3be" />
          <stop offset="1" stopColor="#f8f3e7" />
        </linearGradient>
        <filter id={`${id}-paper`}>
          <feTurbulence type="fractalNoise" baseFrequency=".8" numOctaves="3" stitchTiles="stitch" />
        </filter>
        <clipPath id={`${id}-stamp`}><rect x="430" y="37" width="65" height="72" /></clipPath>
      </defs>
      <rect width={width} height={height} fill="#f8f3e7" />
      <rect width="12" height={height} fill={`url(#${id}-fold)`} />
      <rect width={width} height={height} filter={`url(#${id}-paper)`} opacity=".16" />
      {compact ? (
        <g transform={`scale(${headerScale})`}>
          <text x="40" y="44" fill="#a04434" fontSize="11" letterSpacing="2" fontWeight="700">音乐明信片 · 续页</text>
          <text x="40" y="78" fontSize="22" fontWeight="700">{compactPostcardTitle(title)}</text>
          <text x="40" y="103" fontSize="13">{meta}</text>
          {page && (
            <text x={width / headerScale - 40} y="44" fill="#a04434" fontSize="11" letterSpacing="1" textAnchor="end">
              第 {page.index + 1} / {page.total} 页
            </text>
          )}
        </g>
      ) : (
        <g transform={`scale(${headerScale})`}>
          <text x="40" y="52" fill="#a04434" fontSize="12" letterSpacing="2" fontWeight="700">音乐明信片 · POSTCARD</text>
          {titleLines.map((line, index) => (
            <text key={index} x="40" y={93 + index * 30} fontSize="28" fontWeight="700">{line}</text>
          ))}
          <text x="40" y={titleLines.length === 1 ? 127 : 150} fontSize="16">{meta}</text>
          <g transform={`translate(${width / headerScale - 540}, 0)`}>
            <path fill="#fffdf3" stroke="#bcb3a0" strokeDasharray="2 3" d="M425 31H500V132H425Z" />
            <rect x="430" y="37" width="65" height="89" fill="#395874" />
            <image data-postcard-artwork="" href={artwork} x="430" y="37" width="65" height="86"
              clipPath={`url(#${id}-stamp)`} preserveAspectRatio={artworkFit === 'cover' ? 'xMidYMin slice' : 'xMidYMid meet'} />
            <text x="462.5" y="121" fill="#fff0d2" textAnchor="middle" fontSize="10" letterSpacing="2">
              {stampLabel ?? '月下箫声'}
            </text>
            <g transform="rotate(-13 394 90)" stroke="#a14432" fill="none" opacity=".87">
              <circle cx="394" cy="90" r="33" strokeWidth="1.5" />
              <circle cx="394" cy="90" r="29" />
              <path d="M367 81H421M367 99H421M328 74q10-5 20 0t18 0m-38 6q10-5 20 0t15 0m-35 6q10-5 20 0t13 0" />
              <g fill="#a14432" stroke="none" textAnchor="middle" fontSize="10">
                <text x="394" y="77">哈哈简谱</text>
                <text x="394" y="94">{date}</text>
                <text x="394" y="111">✦</text>
              </g>
            </g>
          </g>
        </g>
      )}
      <path d={`M${excerpt.settings.margin} ${(compact ? 114 : 171) * headerScale}H${right}M${excerpt.settings.margin} ${ruleY}H${right}`} stroke="#bcb3a0" fill="none" />
      <g transform={`translate(${excerpt.settings.margin}, ${scoreY}) scale(${scale})`}>
        <ScoreExcerpt score={excerpt.score} layout={excerpt.layout} noteFontSize={excerpt.settings.noteSize} />
        {notationOverlay}
      </g>
      {footer}
    </svg>
  );
}

function formatRange({ start, count, total }: PostcardPaperContent): string {
  const range = count === 1 ? String(start + 1) : `${start + 1}–${start + count}`;
  return `第 ${range} 小节 / 共 ${total} 小节`;
}
