import type { Ref } from 'react';
import type { ResultInstrument } from '../recordingResultPreference';
import type { PostcardScore } from './postcardScore';
import type { ArtworkFit } from './postcardGeometry';
import { PostcardPaper } from '../../Postcard/PostcardPaper';

interface ResultPostcardProps {
  readonly title: string;
  readonly createdAt: number;
  readonly instrument: ResultInstrument;
  readonly artwork: string;
  readonly artworkFit?: ArtworkFit;
  readonly stampLabel?: string;
  readonly excerpt: PostcardScore;
  readonly svgRef: Ref<SVGSVGElement>;
}

export function ResultPostcard({ title, createdAt, instrument, artwork, artworkFit, stampLabel, excerpt, svgRef }: ResultPostcardProps) {
  return (
    <PostcardPaper
      title={title}
      createdAt={createdAt}
      artwork={artwork}
      artworkFit={artworkFit}
      stampLabel={stampLabel ?? (instrument === 'xiao' ? '月下箫声' : '月下口琴')}
      excerpt={excerpt}
      svgRef={svgRef}
      className="result-postcard"
    />
  );
}
