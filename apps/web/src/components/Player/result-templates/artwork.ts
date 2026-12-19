import type { GradientStop, PosterTheme } from './posterTheme';

export type ResultArtworkLayout = 'classic' | 'gallery';
export type ArtworkInstrument = 'xiao' | 'harmonica' | 'piano';

export interface CatalogArtwork {
  readonly id: string;
  readonly label: string;
  readonly source: string;
  readonly edgeColors: readonly [top: string, bottom: string];
  readonly theme?: PosterTheme;
  readonly scrim?: readonly GradientStop[];
  readonly layout?: ResultArtworkLayout;
  /** 生成该插画时实际使用的完整提示词；原始素材可缺省。 */
  readonly prompt?: string;
}

export interface ResultArtworkPresentation {
  readonly id: string;
  readonly label: string;
  readonly source: string;
  readonly edgeColors: readonly [top: string, bottom: string];
  readonly theme: PosterTheme;
  readonly scrim?: readonly GradientStop[];
  readonly layout?: ResultArtworkLayout;
}
