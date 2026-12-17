import type { CSSProperties } from 'react';
import type { RecordingResultPoint } from '../recordingResultHistory';
import type { RecordingResultTemplateProps } from './types';
import { DEFAULT_RESULT_HIDDEN_PARTS, type ResultInstrument } from '../recordingResultPreference';
import {
  buildScrimGradient, GALLERY_SCRIM_STOPS, GALLERY_THEME, POSTER_THEMES,
  type GradientStop, type PosterTheme,
} from './posterTheme';
import type { ResultArtworkLayout } from './artwork';
import Tooltip from '../../ui/Tooltip';
import './MoonlitResult.css';

import { formatResultDate, getResultChart } from './resultChart';

function PracticeLine({ points }: { readonly points: readonly RecordingResultPoint[] }) {
  const { latest, prior, positions, change } = getResultChart(points);
  const description = points.map(point => `${point.partial ? '片段' : '全曲'} ${point.total} 分`).join('、');
  return (
    <figure className="moonlit-result-line">
      <svg viewBox="0 0 310 59" role="img"
        aria-label={prior ? `最近 ${points.length} 次，依次为${description}。本次较上次 ${change} 分。` : `首次记录，${description}。`}>
        {prior && <polyline points={positions.map(({ x, y }) => `${x},${y}`).join(' ')}
          fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinejoin="round" />}
        {positions.map(({ id, x, y, partial }) => (
          <circle key={id} cx={x} cy={y} r={id === latest.id ? 5 : 3}
            className={id === latest.id ? 'moonlit-result-latest' : undefined}
            strokeWidth="1.6" fill={partial ? 'var(--moonlit-paper)' : 'currentColor'} stroke="currentColor" />
        ))}
        {prior && positions.map(({ id, x, total }) => (
          <text key={id} x={x} y="55" textAnchor="middle">{total}</text>
        ))}
        <text className="moonlit-result-latest" x={prior ? 296 : 156} y={prior ? positions[positions.length - 1].y - 8 : positions[0].y + 3}
          textAnchor={prior ? 'end' : 'start'}>
          {prior ? change : '首次'}
        </text>
      </svg>
      <figcaption>● 全曲 <span>○ 片段</span></figcaption>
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
            {!hidden.chart && <PracticeLine points={points} />}
            <blockquote>
              <p>{quote[0]}</p>
            </blockquote>
            <div className="moonlit-result-quote-foot">
              <p className="moonlit-result-quote-en" lang="en">{quote[1]}</p>
              <div className="moonlit-result-foot-right">
                <time dateTime={date.toISOString()}>{dateText}</time>
                {!harmonica && <p className="moonlit-result-brand">哈哈简谱</p>}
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
