import type { ResultArtworkLayout, ResultArtworkPresentation } from './artwork';
import { GALLERY_SCRIM_STOPS, GALLERY_THEME, LEGACY_XIAO_THEME, type GradientStop, type PosterTheme } from './posterTheme';
import moonlitRoof from './moonlit-roof.jpg';
import xiaoInk from './artworks/xiao-01-ink.jpg';
import xiaoGongbi from './artworks/xiao-02-gongbi.jpg';
import xiaoWatercolor from './artworks/xiao-03-watercolor.jpg';
import xiaoAnime from './artworks/xiao-04-anime.jpg';
import xiaoWoodblock from './artworks/xiao-05-woodblock.jpg';
import xiaoImpasto from './artworks/xiao-06-impasto.jpg';
import xiaoDunhuang from './artworks/xiao-07-dunhuang.jpg';
// __ARTWORK_STUDIO_IMPORTS__

export interface XiaoArtwork {
  readonly id: string;
  readonly label: string;
  readonly source: string;
  readonly edgeColors: readonly [top: string, bottom: string];
  readonly theme?: PosterTheme;
  readonly scrim?: readonly GradientStop[];
  readonly layout?: ResultArtworkLayout;
}

export const XIAO_ARTWORKS: readonly XiaoArtwork[] = [
  { id: 'xiao-01-ink', label: '水墨写意', source: xiaoInk, edgeColors: ['#b4a797', '#0f131b'], layout: 'gallery' },
  { id: 'xiao-02-gongbi', label: '青绿工笔', source: xiaoGongbi, edgeColors: ['#465642', '#0f1217'], layout: 'gallery' },
  { id: 'xiao-03-watercolor', label: '治愈水彩', source: xiaoWatercolor, edgeColors: ['#506d9f', '#15161a'], layout: 'gallery' },
  { id: 'xiao-04-anime', label: '日系动画', source: xiaoAnime, edgeColors: ['#42427b', '#080d18'], layout: 'gallery' },
  { id: 'xiao-05-woodblock', label: '套色木刻', source: xiaoWoodblock, edgeColors: ['#203d4d', '#0c0e15'], layout: 'gallery' },
  { id: 'xiao-06-impasto', label: '厚涂油画', source: xiaoImpasto, edgeColors: ['#112a4a', '#0c1018'], layout: 'gallery' },
  { id: 'xiao-07-dunhuang', label: '敦煌岩彩', source: xiaoDunhuang, edgeColors: ['#645136', '#0e1015'], layout: 'gallery' },
  // __ARTWORK_STUDIO_ENTRIES__
  {
    id: 'xiao-08-moonlit-roof',
    label: '月下箫声',
    source: moonlitRoof,
    edgeColors: ['#a6a6be', '#d6d5dd'],
    theme: LEGACY_XIAO_THEME,
    scrim: [],
    layout: 'classic',
  },
];

let lastPickedIndex = -1;

export function getXiaoArtworkById(id: string): XiaoArtwork | undefined {
  return XIAO_ARTWORKS.find(artwork => artwork.id === id);
}

/** 随机选一张箫插画；同一页面会话内避免与上一次连续重复。 */
export function pickRandomXiaoArtwork(random: () => number = Math.random): XiaoArtwork {
  const count = XIAO_ARTWORKS.length;
  if (count === 0) throw new Error('至少需要一张箫插画');
  const value = random();
  const safe = Number.isFinite(value) ? Math.min(Math.max(value, 0), 0.999999) : 0;
  let index = Math.floor(safe * count);
  if (count > 1 && index === lastPickedIndex) index = (index + 1) % count;
  lastPickedIndex = index;
  return XIAO_ARTWORKS[index];
}

export function presentationForXiaoArtwork(artwork: XiaoArtwork): ResultArtworkPresentation {
  return {
    id: artwork.id,
    label: artwork.label,
    source: artwork.source,
    edgeColors: artwork.edgeColors,
    theme: artwork.theme ?? GALLERY_THEME,
    scrim: artwork.scrim ?? GALLERY_SCRIM_STOPS,
    layout: artwork.layout ?? 'gallery',
  };
}

export function resetXiaoArtworkRotationForTests(): void {
  lastPickedIndex = -1;
}
