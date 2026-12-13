import { createElement, type ComponentType } from 'react';
import type { ResultInstrument } from '../recordingResultPreference';
import xiaoArtwork from './moonlit-roof.jpg';
import harmonicaArtwork from './moonlit-harmonica.jpg';
import { MoonlitResult } from './MoonlitResult';
import { exportMoonlitResult } from './exportMoonlitResult';
import type { RecordingResultTemplateProps } from './types';

interface RecordingResultTemplate {
  readonly View: ComponentType<RecordingResultTemplateProps>;
  readonly exportImage: (props: RecordingResultTemplateProps) => Promise<Blob>;
}

export const recordingResultTemplates: Record<ResultInstrument, RecordingResultTemplate> = {
  xiao: {
    View: props => createElement(MoonlitResult, { ...props, instrument: 'xiao', artwork: xiaoArtwork }),
    exportImage: props => exportMoonlitResult(props, 'xiao', xiaoArtwork),
  },
  harmonica: {
    View: props => createElement(MoonlitResult, { ...props, instrument: 'harmonica', artwork: harmonicaArtwork }),
    exportImage: props => exportMoonlitResult(props, 'harmonica', harmonicaArtwork),
  },
};
