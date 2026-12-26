export interface PosterTheme {
  readonly ink: string;
  readonly averageInk: string;
  readonly accent: string;
  readonly paper: string;
  readonly score: string;
  readonly legend: string;
}

export interface GradientStop {
  readonly offset: number;
  readonly color: string;
}

/** 箫插画池统一使用深色画廊主题：暗靛蓝上下遮罩 + 米白文字。 */
export const GALLERY_THEME: PosterTheme = {
  ink: '#fff1d8',
  averageInk: '#c5bdb3',
  accent: '#ffb08a',
  paper: '#111b2e',
  score: '#ffe2a8',
  legend: '#f3e6cf',
};

export const HARMONICA_THEME: PosterTheme = {
  ink: '#fff0c9',
  averageInk: '#c8c2ae',
  accent: '#ff806e',
  paper: '#24385a',
  score: '#fff0c9',
  legend: '#fff0c9',
};

/** 原有月下箫声插画（moonlit-roof.webp）保留浅底深字主题。 */
export const LEGACY_XIAO_THEME: PosterTheme = {
  ink: '#193246',
  averageInk: '#465768',
  accent: '#a83b2b',
  paper: '#ceced8',
  score: '#325a74',
  legend: '#344756',
};

export const POSTER_THEMES = {
  xiao: LEGACY_XIAO_THEME,
  harmonica: HARMONICA_THEME,
} as const;

/** React 预览与 Canvas 导出共用同一组遮罩色标；只压暗底部，上方保持原图。 */
export const GALLERY_SCRIM_STOPS: readonly GradientStop[] = [
  { offset: 0.62, color: 'rgba(6, 11, 21, 0)' },
  { offset: 0.68, color: 'rgba(6, 11, 21, 0.42)' },
  { offset: 0.78, color: 'rgba(6, 11, 21, 0.76)' },
  { offset: 0.9, color: 'rgba(6, 11, 21, 0.88)' },
  { offset: 1, color: 'rgba(5, 10, 19, 0.93)' },
];

export function buildScrimGradient(stops: readonly GradientStop[]): string {
  return `linear-gradient(180deg, ${stops.map(stop => `${stop.color} ${(stop.offset * 100).toFixed(2)}%`).join(', ')})`;
}
