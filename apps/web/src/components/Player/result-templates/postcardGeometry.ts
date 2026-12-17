export type PostcardLayout = 'poster' | 'left' | 'right' | 'stacked';
export type PostcardAspect = '3:2' | '4:3' | '15:8' | '3:4';
export type ArtworkFit = 'contain' | 'cover';

export const MOONLIT_WIDTH = 360;
export const MOONLIT_HEIGHT = 480;
export const POSTCARD_EXPORT_SCALE = 3;
export const POSTCARD_FOOTER_HEIGHT = 72;
export const POSTCARD_SCORE_TOP = 184;
export const POSTCARD_COMPACT_SCORE_TOP = 128;
/** 我的谱子「分享练习卡」使用的 3:4 竖版纸张尺寸。 */
export const PRACTICE_POSTCARD_PAPER = { x: 0, y: 0, width: 648, height: 864 } as const;
const POSTCARD_COMPOSITE_WIDTH = 1080;

const POSTCARD_ASPECT_HEIGHTS: Record<PostcardAspect, number> = {
  '3:2': 720,
  '4:3': 810,
  '15:8': 576,
  '3:4': 1440,
};

interface PostcardGeometryOptions {
  readonly layout: PostcardLayout;
  readonly aspect: PostcardAspect;
  readonly posterShare: number;
}

const DEFAULT_POSTCARD_ASPECT = '15:8';
const defaultPosterWidth = POSTCARD_ASPECT_HEIGHTS[DEFAULT_POSTCARD_ASPECT] * MOONLIT_WIDTH / MOONLIT_HEIGHT;

export const DEFAULT_POSTCARD_OPTIONS = {
  layout: 'left',
  aspect: DEFAULT_POSTCARD_ASPECT,
  posterShare: defaultPosterWidth / POSTCARD_COMPOSITE_WIDTH * 100,
} as const satisfies PostcardGeometryOptions;

export const POSTCARD_PREVIEW_MAX_WIDTH = 900;

interface Panel {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

export function getPostcardGeometry(options: PostcardGeometryOptions & { layout: Exclude<PostcardLayout, 'poster'> }): { width: number; height: number; poster: Panel; paper: Panel };
export function getPostcardGeometry(options: PostcardGeometryOptions): { width: number; height: number; poster: Panel; paper: Panel | null };
export function getPostcardGeometry({ layout, aspect, posterShare }: PostcardGeometryOptions) {
  if (layout === 'poster') {
    return {
      width: MOONLIT_WIDTH, height: MOONLIT_HEIGHT,
      poster: { x: 0, y: 0, width: MOONLIT_WIDTH, height: MOONLIT_HEIGHT },
      paper: null,
    };
  }
  const width = POSTCARD_COMPOSITE_WIDTH;
  const height = POSTCARD_ASPECT_HEIGHTS[aspect];
  const share = posterShare / 100;
  if (layout === 'stacked') {
    const split = Math.round(height * share);
    return {
      width, height,
      poster: { x: 0, y: 0, width, height: split },
      paper: { x: 0, y: split, width, height: height - split },
    };
  }
  const split = Math.round(width * share);
  return {
    width, height,
    poster: { x: layout === 'left' ? 0 : width - split, y: 0, width: split, height },
    paper: { x: layout === 'left' ? split : 0, y: 0, width: width - split, height },
  };
}

export type PostcardGeometry = ReturnType<typeof getPostcardGeometry>;
export type PostcardPaper = NonNullable<PostcardGeometry['paper']>;

export const DEFAULT_POSTCARD_GEOMETRY = getPostcardGeometry(DEFAULT_POSTCARD_OPTIONS);

export function getPostcardPaperScale({ width, height }: Pick<PostcardPaper, 'width' | 'height'>) {
  return Math.min(1, width / 480, height / 400);
}

export function getArtworkPlacement(sourceWidth: number, sourceHeight: number, width: number, height: number, fit: ArtworkFit) {
  const scale = fit === 'cover' ? Math.max(width / sourceWidth, height / sourceHeight) : Math.min(width / sourceWidth, height / sourceHeight);
  const imageWidth = sourceWidth * scale;
  const imageHeight = sourceHeight * scale;
  return { x: (width - imageWidth) / 2, y: (height - imageHeight) / 2, width: imageWidth, height: imageHeight };
}
