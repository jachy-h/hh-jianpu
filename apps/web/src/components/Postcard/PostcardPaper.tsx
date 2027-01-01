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
  /** 邮票底部印字；传 null 时不显示印字（自定义上传邮票）。 */
  readonly stampLabel?: string | null;
  readonly excerpt: PostcardPaperContent;
  /** 覆盖默认页脚右侧说明（结算明信片默认按全谱/节选自动生成）。 */
  readonly caption?: string;
  /** 覆盖默认页脚左侧署名。 */
  readonly footerLeft?: string;
  /** 多页练习卡传入页码；续页使用紧凑页眉。 */
  readonly page?: PostcardPageInfo;
  /** 是否绘制邮票插画（票框、图片、标签与邮戳）；默认显示，练习卡可关闭。 */
  readonly stamp?: boolean;
  /** 使用纯白纸面，不绘制米色底纸、左侧折痕和纸纹；默认保留结算明信片的装饰背景。 */
  readonly plain?: boolean;
  /** 自定义上传邮票：只绘制图片本身，不添加票框、底色、文字或邮戳。 */
  readonly customStamp?: boolean;
  readonly svgRef?: Ref<SVGSVGElement>;
  readonly className?: string;
  /** 静态标注与谱面使用相同的坐标和缩放。 */
  readonly notationOverlay?: ReactNode;
}

function compactPostcardTitle(title: string, limit = 18): string {
  const characters = Array.from(title);
  return characters.length > limit ? `${characters.slice(0, limit - 1).join('')}…` : title;
}

/** 扣在邮票左下方的邮戳：与邮票共用坐标系，压在图片之上。 */
function Postmark({ date }: { readonly date: string }) {
  return (
    <g transform="translate(452 86) rotate(-14)" stroke="#a14432" fill="none" opacity=".86" aria-hidden="true">
      <circle r="27.5" strokeWidth="1.4" />
      <circle r="24" strokeWidth=".9" />
      <path strokeWidth=".9" d="M-56 -13q8-4 16 0t15 0M-56 -7q8-4 16 0t14 0M-56 -1q8-4 16 0t12 0" />
      <path strokeWidth=".9" d="M-22.5 -9H22.5M-22.5 9H22.5" />
      <g fill="#a14432" stroke="none" textAnchor="middle">
        <text y="-14" fontSize="8.4" letterSpacing=".6">哈哈简谱</text>
        <text y="3" fontSize="8">{date}</text>
        <text y="18" fontSize="8.5">✦</text>
      </g>
    </g>
  );
}

export function PostcardPaper({
  title, createdAt, artwork, artworkFit = 'cover', stampLabel, excerpt, caption, footerLeft, page, svgRef, className, notationOverlay,
  stamp = true, plain = false, customStamp = false,
}: PostcardPaperProps) {
  const id = useId();
  const { metadata } = excerpt.score;
  const { scale, layout } = excerpt;
  const { width, height } = excerpt.settings.paper;
  const margin = excerpt.settings.margin;
  const headerScale = getPostcardPaperScale(excerpt.settings.paper);
  const headerMargin = margin / headerScale;
  const right = width - margin;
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
      <text x={margin} y={footerY}>{resolvedFooterLeft}</text>
      <text x={right} y={footerY} textAnchor="end">{resolvedCaption}</text>
    </g>
  );

  return (
    <svg ref={svgRef} className={className ?? 'postcard-paper'} xmlns="http://www.w3.org/2000/svg"
      width={width} height={height} viewBox={`0 0 ${width} ${height}`}
      role="img" aria-label={`${title}，${resolvedCaption}`} fontFamily={SERIF} fill="#21394b" style={SCORE_INK}>
      <defs>
        {!plain && <>
          <linearGradient id={`${id}-fold`}>
            <stop stopColor="#ded3be" />
            <stop offset="1" stopColor="#f8f3e7" />
          </linearGradient>
          <filter id={`${id}-paper`}>
            <feTurbulence type="fractalNoise" baseFrequency=".8" numOctaves="3" stitchTiles="stitch" />
          </filter>
        </>}
        {stamp && !customStamp && <clipPath id={`${id}-stamp`}><rect x="430" y="37" width="65" height="72" /></clipPath>}
      </defs>
      {plain ? (
        <rect width={width} height={height} fill="#ffffff" />
      ) : (
        <>
          <rect width={width} height={height} fill="#f8f3e7" />
          <rect width="12" height={height} fill={`url(#${id}-fold)`} />
          <rect width={width} height={height} filter={`url(#${id}-paper)`} opacity=".16" />
        </>
      )}
      {compact ? (
        <g transform={`scale(${headerScale})`}>
          <text x={headerMargin} y="44" fill="#a04434" fontSize="11" letterSpacing="2" fontWeight="700">音乐明信片 · 续页</text>
          <text x={headerMargin} y="78" fontSize="22" fontWeight="700">{compactPostcardTitle(title)}</text>
          <text x={headerMargin} y="103" fontSize="13">{meta}</text>
          {page && (
            <text x={width / headerScale - headerMargin} y="44" fill="#a04434" fontSize="11" letterSpacing="1" textAnchor="end">
              第 {page.index + 1} / {page.total} 页
            </text>
          )}
        </g>
      ) : (
        <g transform={`scale(${headerScale})`}>
          <text x={headerMargin} y="52" fill="#a04434" fontSize="12" letterSpacing="2" fontWeight="700">音乐明信片 · POSTCARD</text>
          {titleLines.map((line, index) => (
            <text key={index} x={headerMargin} y={93 + index * 30} fontSize="28" fontWeight="700">{line}</text>
          ))}
          <text x={headerMargin} y={titleLines.length === 1 ? 127 : 150} fontSize="16">{meta}</text>
          {stamp && (
            <g transform={`translate(${width / headerScale - headerMargin - 500}, 0)`}>
              {customStamp ? (
                <image data-postcard-artwork="" href={artwork}
                  x="430" y="37" width="65" height={65 * 4 / 3}
                  preserveAspectRatio={artworkFit === 'cover' ? 'xMidYMin slice' : 'xMidYMid meet'} />
              ) : (
                <>
                  <path fill="#fffdf3" stroke="#bcb3a0" strokeDasharray="2 3" d="M425 31H500V132H425Z" />
                  <rect x="430" y="37" width="65" height="89" fill="#395874" />
                  <image data-postcard-artwork="" href={artwork} x="430" y="37" width="65" height="86"
                    clipPath={`url(#${id}-stamp)`} preserveAspectRatio={artworkFit === 'cover' ? 'xMidYMin slice' : 'xMidYMid meet'} />
                  {stampLabel !== null && (
                    <text x="462.5" y="121" fill="#fff0d2" textAnchor="middle" fontSize="10" letterSpacing="2">
                      {stampLabel ?? '月下箫声'}
                    </text>
                  )}
                </>
              )}
              <Postmark date={date} />
            </g>
          )}
        </g>
      )}
      <path d={`M${margin} ${(compact ? 114 : 171) * headerScale}H${right}M${margin} ${ruleY}H${right}`} stroke="#bcb3a0" fill="none" />
      <g transform={`translate(${margin}, ${scoreY}) scale(${scale})`}>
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
