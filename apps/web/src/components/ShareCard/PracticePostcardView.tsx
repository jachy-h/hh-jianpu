import type { Ref } from 'react';
import { PostcardPaper } from '../Postcard/PostcardPaper';
import { PRACTICE_CARD_STAMP_LABEL } from './share-card-utils';
import type { PracticePostcardPageData } from './practicePostcard';

interface PracticePostcardProps {
  readonly data: PracticePostcardPageData;
  readonly artwork: string;
  readonly svgRef?: Ref<SVGSVGElement>;
}

/** 列表页「分享练习卡」的单页练习卡预览与导出。 */
export function PracticePostcard({ data, artwork, svgRef }: PracticePostcardProps) {
  return (
    <PostcardPaper
      title={data.title}
      createdAt={data.createdAt}
      artwork={artwork}
      artworkFit="cover"
      stampLabel={PRACTICE_CARD_STAMP_LABEL}
      excerpt={data.page}
      caption={data.caption}
      footerLeft={data.footerLeft}
      page={{ index: data.page.index, total: data.page.pageCount }}
      svgRef={svgRef}
      className="practice-postcard"
    />
  );
}
