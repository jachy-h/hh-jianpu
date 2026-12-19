import type { ArtworkInstrument, CatalogArtwork } from './artwork';
import { XIAO_ARTWORKS } from './xiaoArtworks';
import { HARMONICA_ARTWORKS } from './harmonicaArtworks';
import { PIANO_ARTWORKS } from './pianoArtworks';

export const ARTWORK_POOLS: Readonly<Record<ArtworkInstrument, readonly CatalogArtwork[]>> = {
  xiao: XIAO_ARTWORKS,
  harmonica: HARMONICA_ARTWORKS,
  piano: PIANO_ARTWORKS,
};
