import type { CatalogArtwork } from './artwork';
import { HARMONICA_THEME } from './posterTheme';
import harmonicaArtwork from './moonlit-harmonica.webp';
// __ARTWORK_STUDIO_IMPORTS__

export const HARMONICA_ARTWORKS: readonly CatalogArtwork[] = [
  {
    id: 'harmonica',
    label: '月下口琴',
    source: harmonicaArtwork,
    edgeColors: ['#1a2e53', '#10202b'],
    theme: HARMONICA_THEME,
    layout: 'classic',
  },
  // __ARTWORK_STUDIO_ENTRIES__
];
