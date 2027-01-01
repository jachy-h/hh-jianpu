import type { Ref } from 'react';
import { PostcardPaper } from '../Postcard/PostcardPaper';
import { PRACTICE_CARD_STAMP_LABEL } from './share-card-utils';
import type { PracticePostcardPageData } from './practicePostcard';
import {
  createPracticeRhythm, createPracticeSolfege, PRACTICE_RHYTHM_REST_STROKE_WIDTH,
  PRACTICE_RHYTHM_STROKE_WIDTH, PRACTICE_SOLFEGE_FONT_SIZE,
} from './practicePostcardAnnotations';

const ANNOTATION_INK = '#3a5aab';

function PracticePostcardAnnotations({ data }: { readonly data: PracticePostcardPageData }) {
  const { layout, score, settings } = data.page;
  const labels = data.annotations.showSolfege
    ? createPracticeSolfege(layout, settings.noteSize, settings.spacing?.slurHeadroom ?? 12) : [];
  const rhythm = data.annotations.showRhythm ? createPracticeRhythm(score, layout, data.rhythmContinuation) : [];
  return (
    <g aria-hidden="true">
      {data.annotations.showSolfege && (
        <g data-practice-solfege="" fontFamily="sans-serif" fontSize={PRACTICE_SOLFEGE_FONT_SIZE}
          fontWeight={600} fill={ANNOTATION_INK} textAnchor="middle">
          {labels.map(({ index, label, x, y }) => <text key={index} x={x} y={y}>{label}</text>)}
        </g>
      )}
      {data.annotations.showRhythm && (
        <g data-practice-rhythm="" strokeLinecap="round" strokeLinejoin="round">
          {rhythm.map(({ number, y, beats }) => (
            <g key={number} data-rhythm-measure={number} transform={`translate(0, ${y})`}>
              {beats.map(({ start, path, arrows }) => (
                <g key={start}>
                  <path d={path} fill="none" stroke={ANNOTATION_INK} strokeWidth={PRACTICE_RHYTHM_STROKE_WIDTH} />
                  {arrows.map(arrow => (
                    <polygon key={arrow.phase} points={arrow.points}
                      fill={arrow.rest ? 'white' : ANNOTATION_INK}
                      stroke={arrow.rest ? ANNOTATION_INK : undefined}
                      strokeWidth={arrow.rest ? PRACTICE_RHYTHM_REST_STROKE_WIDTH : undefined} />
                  ))}
                </g>
              ))}
            </g>
          ))}
        </g>
      )}
    </g>
  );
}

interface PracticePostcardProps {
  readonly data: PracticePostcardPageData;
  readonly artwork: string;
  readonly svgRef?: Ref<SVGSVGElement>;
}

/** 「分享/打印-练习卡」的单页练习卡预览与导出；列表页与播放页共用。 */
export function PracticePostcard({ data, artwork, svgRef }: PracticePostcardProps) {
  return (
    <PostcardPaper
      title={data.title}
      createdAt={data.createdAt}
      artwork={data.showStamp ? artwork : ''}
      artworkFit="cover"
      stampLabel={data.customStamp ? null : PRACTICE_CARD_STAMP_LABEL}
      excerpt={data.page}
      caption={data.caption}
      footerLeft={data.footerLeft}
      page={{ index: data.page.index, total: data.page.pageCount }}
      svgRef={svgRef}
      className="practice-postcard"
      plain={!data.showBackground}
      stamp={data.showStamp}
      customStamp={data.customStamp}
      notationOverlay={data.annotations.showSolfege || data.annotations.showRhythm
        ? <PracticePostcardAnnotations data={data} /> : undefined}
    />
  );
}
