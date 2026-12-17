import { createElement, type FC } from 'react';
import type { ResultInstrument } from '../recordingResultPreference';
import harmonicaArtwork from './moonlit-harmonica.jpg';
import { MoonlitResult } from './MoonlitResult';
import { exportMoonlitResult, renderMoonlitResult } from './exportMoonlitResult';
import type { RecordingResultTemplateProps } from './types';
import type { ResultArtworkPresentation } from './artwork';
import { HARMONICA_THEME } from './posterTheme';
import { XIAO_ARTWORKS, pickRandomXiaoArtwork, presentationForXiaoArtwork } from './xiaoArtworks';

export interface RecordingResultViewProps extends RecordingResultTemplateProps {
  readonly artwork: ResultArtworkPresentation;
}

export interface RecordingResultTemplate {
  readonly defaultArtwork: ResultArtworkPresentation;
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

export const HARMONICA_ARTWORK: ResultArtworkPresentation = {
  id: 'harmonica',
  label: '月下口琴',
  source: harmonicaArtwork,
  edgeColors: ['#1a2e53', '#10202b'],
  theme: HARMONICA_THEME,
  layout: 'classic',
};

const XIAO_DEFAULT_ARTWORK = presentationForXiaoArtwork(XIAO_ARTWORKS[0]);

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
