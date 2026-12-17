import type { GradientStop, PosterTheme } from './posterTheme';

export type ResultArtworkLayout = 'classic' | 'gallery';

export interface ResultArtworkPresentation {
  readonly id: string;
  readonly label: string;
  readonly source: string;
  readonly edgeColors: readonly [top: string, bottom: string];
  readonly theme: PosterTheme;
  readonly scrim?: readonly GradientStop[];
  readonly layout?: ResultArtworkLayout;
}
