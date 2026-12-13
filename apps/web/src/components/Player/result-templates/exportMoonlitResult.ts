import type { ResultInstrument } from '../recordingResultPreference';
import { formatResultDate, getResultChart } from './resultChart';
import type { RecordingResultTemplateProps } from './types';

const THEMES = {
  xiao: {
    ink: '#193246', accent: '#a83b2b', paper: '#ceced8', score: '#325a74', legend: '#344756',
    chartTop: 297, quoteTop: 400, footerY: 458, titleWidth: 245,
  },
  harmonica: {
    ink: '#fff0c9', accent: '#ff806e', paper: '#24385a', score: '#fff0c9', legend: '#fff0c9',
    chartTop: 234, quoteTop: 335, footerY: 391, titleWidth: 209,
  },
} satisfies Record<ResultInstrument, object>;

type PosterTheme = (typeof THEMES)[ResultInstrument];
const SERIF = '"Songti SC", "Noto Serif CJK SC", SimSun, Georgia, serif';
const SANS = 'system-ui, sans-serif';
const DESIGN_WIDTH = 360;
const DESIGN_HEIGHT = 480;
const SCALE = 3;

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

function drawChart(context: CanvasRenderingContext2D, points: RecordingResultTemplateProps['points'], theme: PosterTheme) {
  const { latest, prior, change, positions } = getResultChart(points);
  context.save();
  context.translate(28, theme.chartTop);
  context.scale(304 / 310, 304 / 310);
  context.strokeStyle = theme.ink;
  context.lineWidth = 1.7;
  context.lineJoin = 'round';

  if (prior) {
    context.beginPath();
    positions.forEach(({ x, y }, index) => {
      if (index === 0) context.moveTo(x, y);
      else context.lineTo(x, y);
    });
    context.stroke();
  }

  context.font = `11px ${SANS}`;
  context.textAlign = 'center';
  for (const point of positions) {
    const current = point.id === latest.id;
    const color = current ? theme.accent : theme.ink;
    context.beginPath();
    context.arc(point.x, point.y, current ? 5 : 3, 0, Math.PI * 2);
    context.fillStyle = point.partial ? theme.paper : color;
    context.fill();
    context.strokeStyle = color;
    context.lineWidth = 1.6;
    context.stroke();
    if (prior) {
      context.fillStyle = theme.ink;
      context.fillText(String(point.total), point.x, 55);
    }
  }

  const last = positions[positions.length - 1];
  context.fillStyle = theme.accent;
  context.textAlign = prior ? 'right' : 'left';
  context.fillText(prior ? change : '首次', prior ? 296 : 156, last.y + (prior ? -8 : 3));
  context.restore();

  context.fillStyle = theme.legend;
  context.font = `10.5px ${SANS}`;
  context.textAlign = 'right';
  context.fillText('● 全曲   ○ 片段', 332, theme.chartTop + 71);
  context.textAlign = 'left';
}

export async function exportMoonlitResult(
  { title, createdAt, score, points, quote }: RecordingResultTemplateProps,
  instrument: ResultInstrument,
  artwork: string,
): Promise<Blob> {
  const theme = THEMES[instrument];
  const image = new Image();
  image.src = artwork;
  await image.decode();
  await document.fonts.ready;

  const canvas = document.createElement('canvas');
  canvas.width = DESIGN_WIDTH * SCALE;
  canvas.height = DESIGN_HEIGHT * SCALE;
  const context = canvas.getContext('2d');
  if (!context) throw new Error('无法创建海报绘图区域');

  context.scale(SCALE, SCALE);
  context.drawImage(image, 0, 0, DESIGN_WIDTH, DESIGN_HEIGHT);
  context.fillStyle = theme.ink;
  context.font = `13px ${SANS}`;
  context.fillText(formatResultDate(new Date(createdAt)).replace(/-/g, '.'), 22, 38);

  context.font = `700 22px ${SERIF}`;
  const lines = fitTitle(context, title, theme.titleWidth);
  lines.forEach((line, index) => context.fillText(line, 22, 77 + 25 * index));

  const scoreY = 165 + 25 * (lines.length - 1);
  const scoreText = String(score.total);
  context.fillStyle = theme.score;
  context.font = '79px Georgia, serif';
  context.fillText(scoreText, 22, scoreY);
  const scoreMetrics = context.measureText(scoreText);
  const unitX = 29 + scoreMetrics.width;
  context.fillStyle = theme.ink;
  context.font = `600 15px ${SERIF}`;
  context.fillText('分', unitX, scoreY);
  context.font = `11px ${SANS}`;
  context.fillText(`${score.headline} · ${score.gradeLabel}`, 22, scoreY + Math.max(20, scoreMetrics.actualBoundingBoxDescent + 17));

  drawChart(context, points, theme);
  context.fillStyle = theme.ink;
  context.font = `600 17px ${SERIF}`;
  context.fillText(quote[0], 28, theme.quoteTop, 304);
  context.font = `12px ${SANS}`;
  context.fillText(quote[1], 28, theme.quoteTop + 20, 304);
  context.font = `11px ${SANS}`;
  context.fillText(`${score.excellentPercent}% 优秀 │ ${score.goodPercent}% 良好 │ ${score.wrongPercent}% 偏差`, 28, theme.footerY);
  if (instrument === 'xiao') {
    context.textAlign = 'right';
    context.fillText('哈哈简谱', 332, theme.footerY);
  }

  return new Promise((resolve, reject) => {
    canvas.toBlob(blob => {
      if (blob) resolve(blob);
      else reject(new Error('无法生成练习海报'));
    }, 'image/png');
  });
}
