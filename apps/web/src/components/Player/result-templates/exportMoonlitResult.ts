import { RESULT_CONFIG_COPY } from '../recordingResultConfig';
import { DEFAULT_RESULT_HIDDEN_PARTS, type ResultInstrument } from '../recordingResultPreference';
import { getArtworkPlacement, MOONLIT_HEIGHT, MOONLIT_WIDTH, POSTCARD_EXPORT_SCALE, type ArtworkFit } from './postcardGeometry';
import { GALLERY_THEME, POSTER_THEMES, type GradientStop, type PosterTheme } from './posterTheme';
import type { ResultArtworkLayout } from './artwork';
import { CHART_STYLE, formatResultDate, getResultChart } from './resultChart';
import type { RecordingResultTemplateProps } from './types';

const SERIF = '"Songti SC", "Noto Serif CJK SC", SimSun, Georgia, serif';
const SANS = 'system-ui, sans-serif';

interface PosterLayout {
  readonly chartTop: number;
  readonly quoteTop: number;
  readonly footerY: number;
  readonly titleWidth: number;
}

const LAYOUTS: Record<ResultInstrument, PosterLayout> = {
  xiao: { chartTop: 297, quoteTop: 400, footerY: 458, titleWidth: 245 },
  harmonica: { chartTop: 234, quoteTop: 335, footerY: 391, titleWidth: 209 },
};

const GALLERY_LAYOUT = {
  paddingX: 28,
  right: 332,
  titleY: 350,
  scoreY: 330,
  gradeY: 351,
  chartTop: 363,
  quoteY: 441,
  bottomY: 462,
} as const;

const GALLERY_SCORE_FONT = '52px Georgia, serif';
const GALLERY_SCORE_UNIT_FONT = `600 12.5px ${SERIF}`;

type PosterThemeWithLayout = PosterTheme & PosterLayout;

export interface MoonlitRenderOptions {
  readonly fit?: ArtworkFit;
  readonly theme?: PosterTheme;
  readonly scrim?: readonly GradientStop[];
  readonly layout?: ResultArtworkLayout;
}

function fitTitle(context: CanvasRenderingContext2D, title: string, width: number): string[] {
  const lines: string[] = [];
  let line = '';
  for (const character of title) {
    if (context.measureText(line + character).width > width) {
      lines.push(line.trimEnd());
      if (lines.length === 2) {
        const last = Array.from(lines[1]);
        while (context.measureText(last.join('') + '…').width > width) last.pop();
        lines[1] = last.join('') + '…';
        return lines;
      }
      line = character.trimStart();
    } else {
      line += character;
    }
  }
  if (line) lines.push(line.trimEnd());
  return lines;
}

function truncateLine(context: CanvasRenderingContext2D, text: string, width: number): string {
  if (context.measureText(text).width <= width) return text;
  const characters = Array.from(text);
  while (characters.length > 0 && context.measureText(`${characters.join('')}…`).width > width) characters.pop();
  return `${characters.join('')}…`;
}

function drawChart(
  context: CanvasRenderingContext2D,
  points: RecordingResultTemplateProps['points'],
  theme: PosterThemeWithLayout,
  showLegend = true,
) {
  const { first, positions } = getResultChart(points);
  context.save();
  context.translate(28, theme.chartTop);
  context.scale(304 / CHART_STYLE.width, 304 / CHART_STYLE.width);
  context.strokeStyle = theme.ink;
  context.lineWidth = 1.7;
  context.lineJoin = 'round';

  if (!first) {
    context.beginPath();
    positions.forEach(({ x, y }, index) => {
      if (index === 0) context.moveTo(x, y);
      else context.lineTo(x, y);
    });
    context.stroke();
  }

  context.textAlign = first ? 'left' : 'center';
  for (const point of positions) {
    const { x, y, current } = point;
    const color = current ? theme.accent : point.average ? theme.averageInk : theme.ink;
    if (current) {
      context.save();
      context.globalAlpha = CHART_STYLE.haloOpacity;
      context.beginPath();
      context.arc(x, y, CHART_STYLE.haloRadius, 0, Math.PI * 2);
      context.fillStyle = color;
      context.fill();
      context.restore();
    }
    context.beginPath();
    context.arc(x, y, point.radius, 0, Math.PI * 2);
    context.fillStyle = point.hollow ? theme.paper : color;
    context.fill();
    context.strokeStyle = color;
    context.lineWidth = CHART_STYLE.strokeWidth;
    context.stroke();
    context.fillStyle = color;
    if (point.average) {
      context.beginPath();
      context.arc(x, y, CHART_STYLE.averageCenterRadius, 0, Math.PI * 2);
      context.fill();
    }
    context.font = `${current && !first ? 650 : 400} 11px ${SANS}`;
    if (first) context.fillText(RESULT_CONFIG_COPY.firstResult, x + 12, y + 3);
    else context.fillText(String(point.total), x, CHART_STYLE.labelY);
  }
  context.restore();

  if (showLegend) {
    context.fillStyle = theme.legend;
    context.font = `10.5px ${SANS}`;
    context.textAlign = 'right';
    context.fillText('● 全曲   ○ 片段', 332, theme.chartTop + 71);
    context.textAlign = 'left';
  }
}

function paintGalleryPoster(
  context: CanvasRenderingContext2D,
  props: RecordingResultTemplateProps,
  theme: PosterTheme,
): void {
  const { title, createdAt, score, points, quote, hidden = DEFAULT_RESULT_HIDDEN_PARTS } = props;
  const { paddingX, right, titleY, scoreY, gradeY, chartTop, quoteY, bottomY } = GALLERY_LAYOUT;

  context.fillStyle = theme.ink;
  context.textAlign = 'left';

  const numberText = String(score.total);
  let numberWidth = 0;
  let unitWidth = 0;
  let summaryWidth = 0;
  if (!hidden.total) {
    context.font = GALLERY_SCORE_FONT;
    numberWidth = context.measureText(numberText).width;
    context.font = GALLERY_SCORE_UNIT_FONT;
    unitWidth = context.measureText('分').width;
    summaryWidth = numberWidth + 3 + unitWidth;
  }
  let gradeText = '';
  if (!hidden.grade) {
    gradeText = `${score.headline} · ${score.gradeLabel}`;
    context.font = `10px ${SANS}`;
    summaryWidth = Math.max(summaryWidth, context.measureText(gradeText).width);
  }
  const titleWidth = Math.max(80, right - paddingX - summaryWidth - (summaryWidth > 0 ? 14 : 0));
  context.fillStyle = theme.ink;
  context.font = `700 16px ${SERIF}`;
  context.fillText(truncateLine(context, title, titleWidth), paddingX, titleY);

  if (!hidden.total) {
    const startX = right - (numberWidth + 3 + unitWidth);
    context.font = GALLERY_SCORE_FONT;
    context.fillStyle = theme.score;
    context.fillText(numberText, startX, scoreY);
    context.fillStyle = theme.ink;
    context.font = GALLERY_SCORE_UNIT_FONT;
    context.fillText('分', startX + numberWidth + 3, scoreY);
  }
  if (!hidden.grade) {
    context.fillStyle = theme.ink;
    context.font = `10px ${SANS}`;
    context.textAlign = 'right';
    context.fillText(gradeText, right, gradeY);
    context.textAlign = 'left';
  }

  if (!hidden.chart) {
    drawChart(context, points, { ...LAYOUTS.xiao, ...theme, chartTop }, false);
  }

  context.fillStyle = theme.ink;
  context.font = `600 14.8px ${SERIF}`;
  context.fillText(truncateLine(context, quote[0], right - paddingX), paddingX, quoteY);

  context.font = `9.5px ${SANS}`;
  context.fillStyle = theme.ink;
  const dateText = formatResultDate(new Date(createdAt)).replace(/-/g, '.');
  const footer = `${dateText} · 哈哈简谱`;
  const footerWidth = context.measureText(footer).width;
  context.textAlign = 'right';
  context.fillText(footer, right, bottomY);
  context.textAlign = 'left';
  const englishWidth = Math.max(40, right - footerWidth - 10 - paddingX);
  context.fillText(truncateLine(context, quote[1], englishWidth), paddingX, bottomY);
}

export function paintMoonlitPoster(
  context: CanvasRenderingContext2D,
  props: RecordingResultTemplateProps,
  instrument: ResultInstrument,
  theme: PosterTheme = POSTER_THEMES[instrument],
  layout: ResultArtworkLayout = 'classic',
): void {
  if (layout === 'gallery' && instrument !== 'harmonica') {
    paintGalleryPoster(context, props, theme);
    return;
  }
  const { title, createdAt, score, points, quote, hidden = DEFAULT_RESULT_HIDDEN_PARTS } = props;
  const posterTheme: PosterThemeWithLayout = { ...LAYOUTS[instrument], ...theme };
  const harmonica = instrument === 'harmonica';
  context.fillStyle = posterTheme.ink;
  context.font = `13px ${SANS}`;
  context.textAlign = 'left';
  context.fillText(formatResultDate(new Date(createdAt)).replace(/-/g, '.'), 22, 38);

  context.font = '700 22px ' + SERIF;
  const lines = fitTitle(context, title, posterTheme.titleWidth);
  lines.forEach((line, index) => context.fillText(line, 22, 77 + 25 * index));

  const lastTitleY = 77 + 25 * (lines.length - 1);
  const scoreY = 165 + 25 * (lines.length - 1);
  let gradeY = lastTitleY + 24;
  if (!hidden.total) {
    const scoreText = String(score.total);
    context.fillStyle = posterTheme.score;
    context.font = '79px Georgia, serif';
    context.fillText(scoreText, 22, scoreY);
    const scoreMetrics = context.measureText(scoreText);
    const unitX = 29 + scoreMetrics.width;
    context.fillStyle = posterTheme.ink;
    context.font = `600 15px ${SERIF}`;
    context.fillText('分', unitX, scoreY);
    gradeY = scoreY + Math.max(20, scoreMetrics.actualBoundingBoxDescent + 17);
  }
  if (!hidden.grade) {
    context.fillStyle = posterTheme.ink;
    context.font = `11px ${SANS}`;
    context.fillText(`${score.headline} · ${score.gradeLabel}`, 22, gradeY);
  }

  if (!hidden.chart) drawChart(context, points, posterTheme);
  const quoteTop = hidden.chart ? posterTheme.chartTop + 16 : posterTheme.quoteTop;
  context.fillStyle = posterTheme.ink;
  context.font = `600 17px ${SERIF}`;
  context.fillText(quote[0], 28, quoteTop, 304);
  context.font = `12px ${SANS}`;
  context.fillText(quote[1], 28, quoteTop + 20, 304);

  context.font = `11px ${SANS}`;
  if (!hidden.breakdown) {
    context.fillText(`${score.excellentPercent}% 优秀 │ ${score.goodPercent}% 良好 │ ${score.wrongPercent}% 偏差`, 28, posterTheme.footerY);
  }
  if (!harmonica) {
    context.textAlign = 'right';
    context.fillText('哈哈简谱', 332, posterTheme.footerY);
    context.textAlign = 'left';
  }
}

function paintScrim(context: CanvasRenderingContext2D, stops: readonly GradientStop[]): void {
  const gradient = context.createLinearGradient(0, 0, 0, MOONLIT_HEIGHT);
  for (const stop of stops) gradient.addColorStop(stop.offset, stop.color);
  context.fillStyle = gradient;
  context.fillRect(0, 0, MOONLIT_WIDTH, MOONLIT_HEIGHT);
}

export async function renderMoonlitResult(
  props: RecordingResultTemplateProps,
  instrument: ResultInstrument,
  artwork: string,
  options: MoonlitRenderOptions = {},
): Promise<HTMLCanvasElement> {
  const { fit = 'cover', layout = 'classic', scrim } = options;
  const theme = options.theme ?? (layout === 'gallery' && instrument === 'xiao' ? GALLERY_THEME : POSTER_THEMES[instrument]);
  const image = new Image();
  image.src = artwork;
  await image.decode();
  await document.fonts.ready;

  const canvas = document.createElement('canvas');
  canvas.width = MOONLIT_WIDTH * POSTCARD_EXPORT_SCALE;
  canvas.height = MOONLIT_HEIGHT * POSTCARD_EXPORT_SCALE;
  const context = canvas.getContext('2d');
  if (!context) throw new Error('无法创建海报绘图区域');

  context.scale(POSTCARD_EXPORT_SCALE, POSTCARD_EXPORT_SCALE);
  const placement = getArtworkPlacement(image.naturalWidth, image.naturalHeight, MOONLIT_WIDTH, MOONLIT_HEIGHT, fit);
  context.fillStyle = theme.paper;
  context.fillRect(0, 0, MOONLIT_WIDTH, MOONLIT_HEIGHT);
  context.drawImage(image, placement.x, placement.y, placement.width, placement.height);
  if (scrim?.length) paintScrim(context, scrim);
  paintMoonlitPoster(context, props, instrument, theme, layout);

  return canvas;
}

export function resultCanvasToBlob(canvas: HTMLCanvasElement): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(blob => {
      if (blob) resolve(blob);
      else reject(new Error('无法生成练习海报'));
    }, 'image/png');
  });
}

export async function exportMoonlitResult(
  props: RecordingResultTemplateProps,
  instrument: ResultInstrument,
  artwork: string,
  options: MoonlitRenderOptions = {},
): Promise<Blob> {
  return resultCanvasToBlob(await renderMoonlitResult(props, instrument, artwork, options));
}
