import React, { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { DIFFICULTY_MAX_STARS, type DifficultyInstrument, type ScoreDifficulty } from '@hh-jianpu/core';
import { SCORE_CATEGORIES } from '../services/scoreLibrary';
import Tooltip from '../components/ui/Tooltip';
import DifficultyRadar from '../features/difficulty-lab/DifficultyRadar';
import {
  DIFFICULTY_DIMENSION_LABELS,
  DIFFICULTY_FEATURE_DISPLAYS,
  DIFFICULTY_FLAG_LABELS,
  DIFFICULTY_INSTRUMENT_LABELS,
  DIFFICULTY_LAB_COPY as COPY,
  DIFFICULTY_LAB_CUSTOM_SAMPLE,
  DIFFICULTY_LAB_DESCRIPTION,
  DIFFICULTY_LAB_TITLE,
  DIFFICULTY_LAB_UNITS,
  DIFFICULTY_LEVEL_LABELS,
  formatDifficultyStars,
} from '../features/difficulty-lab/config';
import {
  buildDifficultyLibrary,
  createCustomEntry,
  evaluateDifficultySource,
  formatFeatureValue,
  sortDifficultyEntries,
  type DifficultyLabEntry,
  type DifficultySort,
  type DifficultySortKey,
} from '../features/difficulty-lab/model';
import './labs.css';
import './difficulty-lab.css';

const INSTRUMENTS: readonly DifficultyInstrument[] = ['xiao', 'harmonica'];

const DifficultyStars: React.FC<{
  readonly stars: number;
  readonly radar?: ScoreDifficulty;
  readonly focusable?: boolean;
  readonly instrument?: DifficultyInstrument;
}> = ({ stars, radar, focusable = false, instrument }) => {
  const label = instrument
    ? `${DIFFICULTY_INSTRUMENT_LABELS[instrument]} ${COPY.starsLabel(stars)}`
    : COPY.starsLabel(stars);
  const rating = (
    <span
      className="difficulty-lab-stars"
      role="img"
      aria-label={label}
      tabIndex={focusable ? 0 : undefined}
    >
      {Array.from({ length: DIFFICULTY_MAX_STARS }, (_, index) => {
        const fill = Math.max(0, Math.min(1, stars - index));
        return (
          <span className="difficulty-lab-star" key={index} aria-hidden="true">
            <span className="difficulty-lab-star-base">☆</span>
            {fill > 0 && (
              <span className="difficulty-lab-star-fill" style={{ width: `${fill * 100}%` }}>
                ★
              </span>
            )}
          </span>
        );
      })}
    </span>
  );
  if (!radar) return rating;
  return (
    <Tooltip content={<DifficultyRadar result={radar} />} tone="light" placement="top">
      {rating}
    </Tooltip>
  );
};

const formatSummary = (entry: DifficultyLabEntry): string => [
  COPY.summary.key(entry.summary.key),
  entry.summary.timeSignature,
  `${COPY.summary.tempoPrefix} ${entry.summary.tempo} ${DIFFICULTY_LAB_UNITS.bpm}`,
  `${entry.summary.measureCount} ${COPY.summary.measureUnit}`,
  `${COPY.summary.durationPrefix} ${entry.summary.durationSeconds.toFixed(1)} ${COPY.summary.durationUnit}`,
].join(' · ');

const DifficultyLabPage: React.FC = () => {
  const [library] = useState(() => buildDifficultyLibrary(SCORE_CATEGORIES));
  const [selectedId, setSelectedId] = useState(() => library.entries[0]?.id ?? 'custom');
  const [customSource, setCustomSource] = useState(DIFFICULTY_LAB_CUSTOM_SAMPLE);
  const [activeInstrument, setActiveInstrument] = useState<DifficultyInstrument>('xiao');
  const [sort, setSort] = useState<DifficultySort>({ key: 'xiao', direction: 'asc' });

  const customEvaluation = useMemo(() => evaluateDifficultySource(customSource), [customSource]);
  const customEntry = useMemo(() => (
    customEvaluation.status === 'ok'
      ? createCustomEntry(customEvaluation, customSource, COPY.untitled)
      : null
  ), [customEvaluation, customSource]);
  const selectedEntry = selectedId === 'custom'
    ? customEntry
    : library.entries.find(entry => entry.id === selectedId) ?? null;
  const sortedEntries = useMemo(() => sortDifficultyEntries(library.entries, sort), [library.entries, sort]);
  const activeResult = selectedEntry?.results[activeInstrument] ?? null;
  const customError = selectedId === 'custom' && customEvaluation.status === 'invalid'
    ? customEvaluation.reason === 'no-notes'
      ? COPY.noNotes
      : `${COPY.parseErrorPrefix}${customEvaluation.message ?? COPY.unknownParseError}`
    : null;

  const handleSort = (key: DifficultySortKey) => {
    setSort(current => current.key === key
      ? { key, direction: current.direction === 'asc' ? 'desc' : 'asc' }
      : { key, direction: 'asc' });
  };

  const sortState = (key: DifficultySortKey): 'ascending' | 'descending' | 'none' => (
    sort.key === key ? (sort.direction === 'asc' ? 'ascending' : 'descending') : 'none'
  );

  return (
    <main className="labs-page difficulty-lab">
      <header className="labs-header">
        <Link to="/labs">← 返回实验室</Link>
        <span>HH JIANPU / LABS</span>
      </header>
      <section className="labs-content difficulty-lab-content">
        <div className="labs-intro difficulty-lab-intro">
          <p>SCORE DIFFICULTY</p>
          <h1>{DIFFICULTY_LAB_TITLE}<span> / Lab</span></h1>
          <div>{DIFFICULTY_LAB_DESCRIPTION}</div>
        </div>

        <div className="difficulty-lab-controls">
          <label className="difficulty-lab-select-label" htmlFor="difficulty-score-select">
            <span>{COPY.sourceLabel}</span>
            <select
              id="difficulty-score-select"
              value={selectedId}
              onChange={event => setSelectedId(event.target.value)}
            >
              {SCORE_CATEGORIES.map(category => {
                const entries = library.entries.filter(entry => entry.categoryId === category.id);
                return entries.length > 0 ? (
                  <optgroup key={category.id} label={category.name}>
                    {entries.map(entry => <option key={entry.id} value={entry.id}>{entry.title}</option>)}
                  </optgroup>
                ) : null;
              })}
              <option value="custom">{COPY.customOption}</option>
            </select>
          </label>
          <p className="difficulty-lab-select-note">{COPY.sourceHint}</p>
        </div>

        {selectedId === 'custom' && (
          <div className="difficulty-lab-custom">
            <label htmlFor="difficulty-custom-source">
              <span>{COPY.customSourceLabel}</span>
              <textarea
                id="difficulty-custom-source"
                value={customSource}
                onChange={event => setCustomSource(event.target.value)}
                placeholder={COPY.customSourcePlaceholder}
                rows={7}
                spellCheck={false}
              />
            </label>
            <p className="difficulty-lab-hint">{COPY.customSubmitHint}</p>
          </div>
        )}

        {library.skippedCount > 0 && (
          <p className="difficulty-lab-skipped" role="status">{COPY.skippedNotice(library.skippedCount)}</p>
        )}

        {customError && <p className="difficulty-lab-error" role="alert">{customError}</p>}

        {selectedEntry ? (
          <section className="difficulty-lab-detail" aria-labelledby="difficulty-detail-title">
            <header className="difficulty-lab-detail-head">
              <div className="difficulty-lab-detail-title">
                <p className="difficulty-lab-eyebrow">
                  {selectedId === 'custom' ? COPY.customCategory : selectedEntry.categoryName}
                </p>
                <h2 id="difficulty-detail-title">{selectedEntry.title}</h2>
                <p className="difficulty-lab-summary">{formatSummary(selectedEntry)}</p>
              </div>
              <div className="difficulty-lab-flags" aria-label={COPY.flagsTitle}>
                {selectedEntry.summary.flags.length > 0
                  ? selectedEntry.summary.flags.map(flag => (
                    <span className="difficulty-lab-flag" key={flag}>{DIFFICULTY_FLAG_LABELS[flag]}</span>
                  ))
                  : <span className="difficulty-lab-flag is-muted">{COPY.noFlags}</span>}
              </div>
            </header>

            <div className="difficulty-lab-comparison">
              <div className="difficulty-lab-section-head">
                <h3>{COPY.comparisonTitle}</h3>
                <p>{COPY.comparisonHint}</p>
              </div>
              <div className="difficulty-lab-cards">
                {INSTRUMENTS.map(instrument => {
                  const result = selectedEntry.results[instrument];
                  const active = activeInstrument === instrument;
                  return (
                    <button
                      key={instrument}
                      type="button"
                      className={`difficulty-lab-card${active ? ' is-active' : ''}`}
                      aria-pressed={active}
                      onClick={() => setActiveInstrument(instrument)}
                    >
                      <span className="difficulty-lab-card-head">
                        <span>{DIFFICULTY_INSTRUMENT_LABELS[instrument]}</span>
                        <span className="difficulty-lab-card-level">{DIFFICULTY_LEVEL_LABELS[result.level]}</span>
                      </span>
                      <span className="difficulty-lab-card-score">
                        {result.total}<small>{COPY.totalSuffix}</small>
                      </span>
                      <span className="difficulty-lab-card-stars">
                        <DifficultyStars stars={result.stars} radar={result} />
                        <span className="difficulty-lab-stars-value" aria-hidden="true">
                          {formatDifficultyStars(result.stars)} {COPY.starsSuffix}
                        </span>
                      </span>
                      <span className="difficulty-lab-track" aria-hidden="true">
                        <span style={{ width: `${result.total}%` }} />
                      </span>
                      <span className="difficulty-lab-card-foot">{COPY.version(result.version)}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            {activeResult && (
              <div className="difficulty-lab-breakdown">
                <div className="difficulty-lab-section-head">
                  <h3>{COPY.breakdownTitle} · {DIFFICULTY_INSTRUMENT_LABELS[activeInstrument]}</h3>
                </div>
                <div className="difficulty-lab-table-wrap">
                  <table className="difficulty-lab-breakdown-table">
                    <thead>
                      <tr>
                        <th scope="col">{COPY.breakdownColumns.dimension}</th>
                        <th scope="col">{COPY.breakdownColumns.features}</th>
                        <th scope="col">{COPY.breakdownColumns.dimensionScore}</th>
                        <th scope="col">{COPY.breakdownColumns.weight}</th>
                        <th scope="col">{COPY.breakdownColumns.contribution}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {activeResult.breakdown.map(item => (
                        <tr key={item.dimension}>
                          <th scope="row">{DIFFICULTY_DIMENSION_LABELS[item.dimension]}</th>
                          <td>
                            <div className="difficulty-lab-features">
                              {Object.entries(item.features).map(([key, value]) => (
                                <span className="difficulty-lab-feature" key={key}>
                                  {DIFFICULTY_FEATURE_DISPLAYS[key]?.label ?? key}
                                  {' '}
                                  <strong>{formatFeatureValue(key, value)}</strong>
                                </span>
                              ))}
                            </div>
                          </td>
                          <td className="difficulty-lab-dimension-score">
                            <span>{item.dimensionScore.toFixed(1)}</span>
                            <span className="difficulty-lab-track" aria-hidden="true">
                              <span style={{ width: `${Math.min(100, Math.max(0, item.dimensionScore))}%` }} />
                            </span>
                          </td>
                          <td className="difficulty-lab-number">{item.weight.toFixed(2)}</td>
                          <td className="difficulty-lab-number">{item.contribution.toFixed(2)}</td>
                        </tr>
                      ))}
                    </tbody>
                    <tfoot>
                      <tr>
                        <th scope="row" colSpan={2}>{COPY.totalLabel}</th>
                        <td colSpan={2}>
                          {COPY.weightTotalLabel} {activeResult.breakdown.reduce((sum, item) => sum + item.weight, 0).toFixed(2)}
                        </td>
                        <td className="difficulty-lab-number">{activeResult.total}</td>
                      </tr>
                    </tfoot>
                  </table>
                </div>
              </div>
            )}
          </section>
        ) : (
          <p className="difficulty-lab-empty">{selectedId === 'custom' ? '' : COPY.emptyLibrary}</p>
        )}

        <section className="difficulty-lab-library" aria-labelledby="difficulty-library-title">
          <div className="difficulty-lab-section-head">
            <h3 id="difficulty-library-title">{COPY.tableTitle}</h3>
            <p>
              {COPY.tableSortHint} {COPY.weightsNote} {COPY.version(selectedEntry?.summary.version ?? library.entries[0]?.summary.version ?? customEntry?.summary.version ?? '1')}
            </p>
          </div>
          {sortedEntries.length > 0 ? (
            <div className="difficulty-lab-table-wrap">
              <table className="difficulty-lab-library-table">
                <thead>
                  <tr>
                    <th scope="col" aria-sort={sortState('title')}>
                      <button type="button" className="difficulty-lab-sort" onClick={() => handleSort('title')}>
                        {COPY.tableColumns.score}
                        <span aria-hidden="true">{sort.key === 'title' ? (sort.direction === 'asc' ? '↑' : '↓') : '↕'}</span>
                      </button>
                    </th>
                    <th scope="col">{COPY.tableColumns.category}</th>
                    <th scope="col">{COPY.tableColumns.measures}</th>
                    <th scope="col">{COPY.tableColumns.duration}</th>
                    {INSTRUMENTS.map(instrument => (
                      <th scope="col" key={instrument} aria-sort={sortState(instrument)}>
                        <button type="button" className="difficulty-lab-sort" onClick={() => handleSort(instrument)}>
                          {DIFFICULTY_INSTRUMENT_LABELS[instrument]}
                          <span aria-hidden="true">{sort.key === instrument ? (sort.direction === 'asc' ? '↑' : '↓') : '↕'}</span>
                        </button>
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {sortedEntries.map(entry => (
                    <tr key={entry.id} className={entry.id === selectedEntry?.id ? 'is-selected' : ''}>
                      <th scope="row">
                        <span className="difficulty-lab-title-cell">
                          <button
                            type="button"
                            className="difficulty-lab-link"
                            aria-pressed={entry.id === selectedEntry?.id}
                            onClick={() => setSelectedId(entry.id)}
                          >
                            {entry.title}
                          </button>
                          <DifficultyStars
                            stars={entry.results[activeInstrument].stars}
                            radar={entry.results[activeInstrument]}
                            focusable
                            instrument={activeInstrument}
                          />
                        </span>
                      </th>
                      <td>{entry.categoryName}</td>
                      <td className="difficulty-lab-number">{entry.summary.measureCount}</td>
                      <td className="difficulty-lab-number">{entry.summary.durationSeconds.toFixed(1)} {DIFFICULTY_LAB_UNITS.seconds}</td>
                      {INSTRUMENTS.map(instrument => {
                        const result = entry.results[instrument];
                        return (
                          <td key={instrument}>
                            <span className="difficulty-lab-result-cell">
                              <span className="difficulty-lab-result-main">
                                <span className={`difficulty-lab-total is-${result.level}`}>{result.total}</span>
                                <span className="difficulty-lab-level">{DIFFICULTY_LEVEL_LABELS[result.level]}</span>
                              </span>
                              <DifficultyStars stars={result.stars} radar={result} focusable />
                            </span>
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <p className="difficulty-lab-empty">{COPY.emptyLibrary}</p>
          )}
        </section>
      </section>
    </main>
  );
};

export default DifficultyLabPage;
