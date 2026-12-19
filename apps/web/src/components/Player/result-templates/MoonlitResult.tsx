import { Button } from '../../ui/shadcn';
import type { CSSProperties } from 'react';
import { describeResultChart, RESULT_CONFIG_COPY, resultPointAriaLabel } from '../recordingResultConfig';
import type { RecordingResultPoint } from '../recordingResultHistory';
import { ResultPointReceipt } from './ResultPointReceipt';
import type { RecordingResultTemplateProps } from './types';
import { DEFAULT_RESULT_HIDDEN_PARTS, type ResultInstrument } from '../recordingResultPreference';
import {
  buildScrimGradient, GALLERY_SCRIM_STOPS, GALLERY_THEME, POSTER_THEMES,
  type GradientStop, type PosterTheme,
} from './posterTheme';
import type { ResultArtworkLayout } from './artwork';
import Tooltip from '../../ui/Tooltip';
import { ReceiptPopover } from '../../ui/Receipt';
import './MoonlitResult.css';

import { CHART_STYLE, formatResultDate, getResultChart } from './resultChart';

interface PracticeLineProps {
  readonly points: readonly RecordingResultPoint[];
  readonly showLegend?: boolean;
}

function PracticeLine({ points, showLegend = true }: PracticeLineProps) {
  const { first, positions } = getResultChart(points);
  return (
    <figure className="moonlit-result-line">
      <div className="moonlit-result-plot">
        <svg viewBox={`0 0 ${CHART_STYLE.width} ${CHART_STYLE.height}`} role="img" aria-label={describeResultChart(points)}>
          {!first && <polyline points={positions.map(({ x, y }) => `${x},${y}`).join(' ')}
            fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinejoin="round" />}
          {positions.map(({ id, x, y, current, hollow, total, average, radius }) => (
            <g key={id} className={current ? 'moonlit-result-latest' : average ? 'moonlit-result-average' : undefined}>
              {current && <circle cx={x} cy={y} r={CHART_STYLE.haloRadius}
                fill="currentColor" opacity={CHART_STYLE.haloOpacity} />}
              <circle cx={x} cy={y} r={radius} strokeWidth={CHART_STYLE.strokeWidth}
                fill={hollow ? 'var(--moonlit-paper)' : 'currentColor'} stroke="currentColor" />
              {average && <circle cx={x} cy={y} r={CHART_STYLE.averageCenterRadius} fill="currentColor" />}
              {first
                ? <text x={x + 12} y={y + 3}>{RESULT_CONFIG_COPY.firstResult}</text>
                : <text x={x} y={CHART_STYLE.labelY} textAnchor="middle">{total}</text>}
            </g>
          ))}
        </svg>
        {positions.map(point => (
          <ReceiptPopover key={point.id} content={<ResultPointReceipt point={point} />} trigger="click" placement="top">
            <Button variant="unstyled" size={null} type="button" className="moonlit-result-point"
              aria-label={resultPointAriaLabel(point)}
              style={{ left: `${point.x / CHART_STYLE.width * 100}%`, top: `${point.y / CHART_STYLE.height * 100}%` }} />
          </ReceiptPopover>
        ))}
      </div>
      {showLegend && <figcaption>● 全曲 <span>○ 片段</span></figcaption>}
    </figure>
  );
}

interface MoonlitResultProps extends RecordingResultTemplateProps {
  readonly instrument: ResultInstrument;
  readonly artwork: string;
  readonly theme?: PosterTheme;
  readonly scrim?: readonly GradientStop[];
  readonly layout?: ResultArtworkLayout;
}

export const MoonlitResult: React.FC<MoonlitResultProps> = ({
  title, createdAt, score, points, quote, instrument, artwork, theme, scrim, layout = 'classic',
  hidden = DEFAULT_RESULT_HIDDEN_PARTS,
}) => {
  const date = new Date(createdAt);
  const harmonica = instrument === 'harmonica';
  const gallery = layout === 'gallery' && !harmonica;
  const resolvedTheme = theme ?? (gallery ? GALLERY_THEME : POSTER_THEMES[instrument]);
  const resolvedScrim = scrim ?? (gallery ? GALLERY_SCRIM_STOPS : undefined);
  const style = {
    '--moonlit-paper': resolvedTheme.paper,
    '--moonlit-ink': resolvedTheme.ink,
    '--moonlit-average': resolvedTheme.averageInk,
    '--moonlit-accent': resolvedTheme.accent,
    '--moonlit-score': resolvedTheme.score,
    '--moonlit-legend': resolvedTheme.legend,
    '--moonlit-scrim': resolvedScrim?.length ? buildScrimGradient(resolvedScrim) : 'none',
  } as CSSProperties;
  const dateText = formatResultDate(date).replace(/-/g, '.');
  return (
    <article className="moonlit-result recording-result-card" data-instrument={instrument}
      data-artwork-layout={gallery ? 'gallery' : undefined} style={style}>
      <img className="moonlit-result-artwork" src={artwork} alt="" width="960" height="1280" />
      {gallery ? (
        <>
          <header className="moonlit-result-header">
            <div className="moonlit-result-meta">
              <Tooltip content={title} tone="light" placement="top">
                <h2 id="recording-result-title">{title}</h2>
              </Tooltip>
            </div>
            <div className="moonlit-result-summary">
              {!hidden.total && <div className="moonlit-result-number recording-result-score">{score.total}<span>分</span></div>}
              {!hidden.grade && <p className="moonlit-result-grade"><span lang="en">{score.headline}</span> · {score.gradeLabel}</p>}
            </div>
          </header>
          <div className="moonlit-result-content">
            {!hidden.chart && <PracticeLine points={points} showLegend={false} />}
            <blockquote>
              <p>{quote[0]}</p>
            </blockquote>
            <div className="moonlit-result-quote-foot">
              <p className="moonlit-result-quote-en" lang="en">{quote[1]}</p>
              <div className="moonlit-result-foot-right">
                <time dateTime={date.toISOString()}>{dateText}</time>
                {!harmonica && (
                  <>
                    <span className="moonlit-result-foot-sep" aria-hidden="true">·</span>
                    <p className="moonlit-result-brand">哈哈简谱</p>
                  </>
                )}
              </div>
            </div>
          </div>
        </>
      ) : (
        <>
          <header className="moonlit-result-header">
            <time dateTime={date.toISOString()}>{dateText}</time>
            <Tooltip content={title} tone="light" placement="top">
              <h2 id="recording-result-title">{title}</h2>
            </Tooltip>
            {!hidden.total && <div className="moonlit-result-number recording-result-score">{score.total}<span>分</span></div>}
            {!hidden.grade && <p className="moonlit-result-grade"><span lang="en">{score.headline}</span> · {score.gradeLabel}</p>}
          </header>
          <div className="moonlit-result-content">
            {!hidden.chart && <PracticeLine points={points} />}
            <blockquote>
              <p>{quote[0]}</p>
              <p lang="en">{quote[1]}</p>
            </blockquote>
            {(!hidden.breakdown || !harmonica) && (
              <footer>
                {!hidden.breakdown && (
                  <p>{score.excellentPercent}% 优秀 <span aria-hidden="true">│</span> {score.goodPercent}% 良好 <span aria-hidden="true">│</span> {score.wrongPercent}% 偏差</p>
                )}
                {!harmonica && <p className="moonlit-result-brand">哈哈简谱</p>}
              </footer>
            )}
          </div>
        </>
      )}
    </article>
  );
};
