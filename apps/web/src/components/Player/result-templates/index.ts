import { createElement, type FC } from 'react';
import type { ResultInstrument } from '../recordingResultPreference';
import harmonicaArtwork from './moonlit-harmonica.webp';
import { MoonlitResult } from './MoonlitResult';
import { exportMoonlitResult, renderMoonlitResult } from './exportMoonlitResult';
import type { RecordingResultTemplateProps } from './types';
import type { CatalogArtwork, ResultArtworkPresentation } from './artwork';
export type { ResultArtworkPresentation } from './artwork';
import { HARMONICA_ARTWORKS } from './harmonicaArtworks';
import { HARMONICA_THEME } from './posterTheme';
import { XIAO_ARTWORKS, pickRandomXiaoArtwork, presentationForXiaoArtwork } from './xiaoArtworks';

export interface RecordingResultViewProps extends RecordingResultTemplateProps {
  readonly artwork: ResultArtworkPresentation;
}

export interface RecordingResultTemplate {
  readonly defaultArtwork: ResultArtworkPresentation;
  /** 当前乐器可供结算页选择的全部插画，顺序与插画池一致 */
  readonly artworks: readonly ResultArtworkPresentation[];
  readonly pickArtwork: () => ResultArtworkPresentation;
  readonly renderPoster: (
    props: RecordingResultTemplateProps,
    artwork: ResultArtworkPresentation,
  ) => Promise<HTMLCanvasElement>;
  readonly View: FC<RecordingResultViewProps>;
  readonly exportImage: (
    props: RecordingResultTemplateProps,
    artwork: ResultArtworkPresentation,
  ) => Promise<Blob>;
}

/** 把口琴插画清单条目补全为结算海报可用的完整主题配置。 */
function presentationForHarmonicaArtwork(artwork: CatalogArtwork): ResultArtworkPresentation {
  return {
    id: artwork.id,
    label: artwork.label,
    source: artwork.source,
    edgeColors: artwork.edgeColors,
    theme: artwork.theme ?? HARMONICA_THEME,
    scrim: artwork.scrim,
    layout: artwork.layout ?? 'classic',
  };
}

const FALLBACK_HARMONICA_ARTWORK: ResultArtworkPresentation = {
  id: 'harmonica',
  label: '月下口琴',
  source: harmonicaArtwork,
  edgeColors: ['#1a2e53', '#10202b'],
  theme: HARMONICA_THEME,
  layout: 'classic',
};

const HARMONICA_ARTWORK_PRESENTATIONS = HARMONICA_ARTWORKS.map(presentationForHarmonicaArtwork);
export const HARMONICA_ARTWORK: ResultArtworkPresentation = HARMONICA_ARTWORK_PRESENTATIONS[0] ?? FALLBACK_HARMONICA_ARTWORK;
export const XIAO_ARTWORK_PRESENTATIONS: readonly ResultArtworkPresentation[] = XIAO_ARTWORKS.map(presentationForXiaoArtwork);

const XIAO_DEFAULT_ARTWORK = presentationForXiaoArtwork(XIAO_ARTWORKS[0]);

/** 按 id 解析当前乐器的结算插画；未知或缺失时回退默认插画。 */
export function resolveResultArtwork(
  template: RecordingResultTemplate,
  artworkId?: string,
): ResultArtworkPresentation {
  return template.artworks.find(artwork => artwork.id === artworkId) ?? template.defaultArtwork;
}

function createMoonlitView(instrument: ResultInstrument): FC<RecordingResultViewProps> {
  const MoonlitTemplateView: FC<RecordingResultViewProps> = ({ artwork, ...props }) => createElement(MoonlitResult, {
    ...props,
    instrument,
    artwork: artwork.source,
    theme: artwork.theme,
    scrim: artwork.scrim,
    layout: artwork.layout,
  });
  MoonlitTemplateView.displayName = `${instrument === 'xiao' ? 'Xiao' : 'Harmonica'}MoonlitTemplateView`;
  return MoonlitTemplateView;
}

export const recordingResultTemplates: Record<ResultInstrument, RecordingResultTemplate> = {
  xiao: {
    defaultArtwork: XIAO_DEFAULT_ARTWORK,
    artworks: XIAO_ARTWORK_PRESENTATIONS,
    pickArtwork: () => presentationForXiaoArtwork(pickRandomXiaoArtwork()),
    renderPoster: (props, artwork) => renderMoonlitResult(props, 'xiao', artwork.source, {
      theme: artwork.theme,
      scrim: artwork.scrim,
      layout: artwork.layout,
    }),
    View: createMoonlitView('xiao'),
    exportImage: (props, artwork) => exportMoonlitResult(props, 'xiao', artwork.source, {
      theme: artwork.theme,
      scrim: artwork.scrim,
      layout: artwork.layout,
    }),
  },
  harmonica: {
    defaultArtwork: HARMONICA_ARTWORK,
    artworks: HARMONICA_ARTWORK_PRESENTATIONS.length > 0 ? HARMONICA_ARTWORK_PRESENTATIONS : [FALLBACK_HARMONICA_ARTWORK],
    pickArtwork: () => HARMONICA_ARTWORK,
    renderPoster: (props, artwork) => renderMoonlitResult(props, 'harmonica', artwork.source, {
      theme: artwork.theme,
    }),
    View: createMoonlitView('harmonica'),
    exportImage: (props, artwork) => exportMoonlitResult(props, 'harmonica', artwork.source, {
      theme: artwork.theme,
    }),
  },
};
