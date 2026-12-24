import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { parse } from '@hh-jianpu/core';
import { LabHeader } from '../components/Labs/LabHeader';
import Select from '../components/ui/Select';
import { Button, Input, Textarea } from '../components/ui/shadcn';
import { loadMyScoresForPreview, savePreviewScore, type MyScore } from '../services/myScores';
import { myScorePath } from '../services/scoreRoutes';
import {
  CONFLICT_LAB_COPY as COPY,
  CONFLICT_LAB_DESCRIPTION,
  CONFLICT_LAB_TITLE,
  conflictChangeSummary,
} from '../features/conflict-lab/config';
import {
  buildDiffSections,
  diffScores,
  type DiffRow,
  type DiffSegment,
  type DiffStats,
  type DiffViewMode,
  type SourceDiff,
  type SourceRelation,
} from '../features/conflict-lab/diff';
import { collectConflictPairs, isConflictCopy } from '../features/conflict-lab/pairing';
import './labs.css';
import './conflict-lab.css';

const DIFF_VIEW_MODES: readonly { readonly id: DiffViewMode; readonly label: string }[] = [
  { id: 'collapsed', label: COPY.modeCollapsed },
  { id: 'all', label: COPY.modeAll },
  { id: 'differences', label: COPY.modeDifferences },
];

type CellTone = 'same' | 'removed' | 'added' | 'empty';
type LabSide = 'left' | 'right';

/** 格式化时间戳 */
function formatTime(ts: number): string {
  const date = new Date(ts);
  const pad = (value: number) => String(value).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

function parseErrorCount(source: string): number {
  try {
    return parse(source).errors.length;
  } catch {
    return 1;
  }
}

function sourceBadgeLabel(relation: SourceRelation): string {
  switch (relation) {
    case 'identical':
      return COPY.sourceIdentical;
    case 'line-endings-only':
      return COPY.sourceLineEndings;
    case 'whitespace-only':
      return COPY.sourceWhitespace;
    default:
      return COPY.sourceDifferent;
  }
}

function sourceBadgeTone(relation: SourceRelation): string {
  if (relation === 'identical') return 'is-ok';
  if (relation === 'different') return 'is-diff';
  return 'is-info';
}

function describeSummary(diff: SourceDiff): string {
  if (diff.titleSame && diff.sourceRelation === 'identical') return COPY.summaryIdentical;
  if (!diff.titleSame && diff.sourceRelation === 'identical') return COPY.summaryTitleOnly;
  const titlePart = diff.titleSame ? COPY.summaryTitleSame : COPY.summaryTitleDifferent;
  if (diff.sourceRelation === 'line-endings-only') return `${titlePart}${COPY.summaryLineEndings}`;
  if (diff.sourceRelation === 'whitespace-only') return `${titlePart}${COPY.summaryWhitespace}`;
  return `${titlePart}${conflictChangeSummary(diff.stats)}`;
}

function statsLabel(stats: DiffStats): string {
  return `+${stats.added} −${stats.removed} ~${stats.modified}`;
}

function cellTone(row: DiffRow, side: 'left' | 'right'): CellTone {
  if (row.kind === 'same') return 'same';
  if (row.kind === 'modified') return side === 'left' ? 'removed' : 'added';
  if (row.kind === 'removed') return side === 'left' ? 'removed' : 'empty';
  return side === 'left' ? 'empty' : 'added';
}

function renderCode(text: string | null, segments?: readonly DiffSegment[]): React.ReactNode {
  if (text === null) return null;
  if (!segments || segments.length === 0) return text.length > 0 ? text : '\u00a0';
  return segments.map((segment, index) => (
    segment.kind === 'changed'
      ? <mark key={index} className="conflict-diff-mark">{segment.text}</mark>
      : <React.Fragment key={index}>{segment.text}</React.Fragment>
  ));
}

interface DiffCellProps {
  readonly side: 'left' | 'right';
  readonly tone: CellTone;
  readonly lineNumber: number | null;
  readonly text: string | null;
  readonly segments?: readonly DiffSegment[];
}

const DiffCell: React.FC<DiffCellProps> = ({ side, tone, lineNumber, text, segments }) => (
  <div className={`conflict-diff-cell conflict-diff-cell--${side} conflict-diff-cell--${tone}`}>
    {tone !== 'empty' && (
      <>
        <span className="conflict-diff-line-number">{lineNumber ?? ''}</span>
        <span className="conflict-diff-side" aria-hidden="true">
          {side === 'left' ? COPY.leftShort : COPY.rightShort}
        </span>
        <code className="conflict-diff-code">{renderCode(text, segments)}</code>
      </>
    )}
  </div>
);

const DiffRowView: React.FC<{ readonly row: DiffRow }> = ({ row }) => (
  <div className={`conflict-diff-row conflict-diff-row--${row.kind}`}>
    <DiffCell
      side="left"
      tone={cellTone(row, 'left')}
      lineNumber={row.leftLine}
      text={row.leftText}
      segments={row.leftSegments}
    />
    <DiffCell
      side="right"
      tone={cellTone(row, 'right')}
      lineNumber={row.rightLine}
      text={row.rightText}
      segments={row.rightSegments}
    />
  </div>
);

interface ScoreCardProps {
  readonly side: LabSide;
  readonly score: MyScore;
  readonly parseErrors: number;
  readonly editing: boolean;
  readonly draftTitle: string;
  readonly draftSource: string;
  readonly dirty: boolean;
  readonly onStartEdit: (side: LabSide, score: MyScore) => void;
  readonly onDraftTitleChange: (value: string) => void;
  readonly onDraftSourceChange: (value: string) => void;
  readonly onSave: (event: React.FormEvent<HTMLFormElement>) => void;
  readonly onCancel: () => void;
}

const ScoreCard: React.FC<ScoreCardProps> = ({
  side,
  score,
  parseErrors,
  editing,
  draftTitle,
  draftSource,
  dirty,
  onStartEdit,
  onDraftTitleChange,
  onDraftSourceChange,
  onSave,
  onCancel,
}) => {
  const sideLabel = side === 'left' ? COPY.leftLabel : COPY.rightLabel;
  if (editing) {
    return (
      <form
        className={`conflict-score-card conflict-score-card--${side} conflict-score-card--editing`}
        onSubmit={onSave}
      >
        <div className="conflict-score-card-head">
          <span className="conflict-side-badge">{sideLabel}</span>
          {isConflictCopy({ title: draftTitle }) && <span className="conflict-copy-badge">{COPY.copyBadge}</span>}
          <span className="conflict-editing-badge">{COPY.editingBadge}</span>
        </div>
        <label className="conflict-edit-field">
          <span className="conflict-edit-label">{COPY.titleField}</span>
          <Input
            className="conflict-edit-input"
            value={draftTitle}
            onChange={event => onDraftTitleChange(event.target.value)}
            aria-label={`${sideLabel}${COPY.titleField}`}
          />
        </label>
        <label className="conflict-edit-field">
          <span className="conflict-edit-label">{COPY.sourceField}</span>
          <Textarea
            className="conflict-edit-textarea"
            value={draftSource}
            rows={12}
            spellCheck={false}
            onChange={event => onDraftSourceChange(event.target.value)}
            aria-label={`${sideLabel}${COPY.sourceField}`}
          />
        </label>
        <div className="conflict-edit-info">
          <span>{draftSource.replace(/\r\n?/g, '\n').split('\n').length} {COPY.lines} · {draftSource.length} {COPY.characters}</span>
          <span className={parseErrors > 0 ? 'is-error' : 'is-ok'}>
            {COPY.parseStatus} · {parseErrors === 0 ? COPY.parsePassed : COPY.parseIssues(parseErrors)}
          </span>
        </div>
        <div className="conflict-edit-footer">
          <Button type="submit" size="sm" disabled={!dirty}>{COPY.save}</Button>
          <Button type="button" size="sm" variant="outline" onClick={onCancel}>{COPY.cancel}</Button>
          <span className="conflict-edit-hint">{COPY.saveHint}</span>
        </div>
      </form>
    );
  }

  return (
    <article className={`conflict-score-card conflict-score-card--${side}`}>
      <div className="conflict-score-card-head">
        <span className="conflict-side-badge">{sideLabel}</span>
        {isConflictCopy(score) && <span className="conflict-copy-badge">{COPY.copyBadge}</span>}
      </div>
      <h2>{score.title || COPY.untitled}</h2>
      <dl>
        <div>
          <dt>{COPY.updatedAt}</dt>
          <dd>{formatTime(score.updatedAt)}</dd>
        </div>
        <div>
          <dt>{COPY.createdAt}</dt>
          <dd>{formatTime(score.createdAt)}</dd>
        </div>
        <div>
          <dt>{COPY.scoreSize}</dt>
          <dd>{score.source.replace(/\r\n?/g, '\n').split('\n').length} {COPY.lines} · {score.source.length} {COPY.characters}</dd>
        </div>
        <div>
          <dt>{COPY.parseStatus}</dt>
          <dd className={parseErrors > 0 ? 'is-error' : 'is-ok'}>
            {parseErrors === 0 ? COPY.parsePassed : COPY.parseIssues(parseErrors)}
          </dd>
        </div>
      </dl>
      <div className="conflict-score-card-actions">
        <Button type="button" size="sm" variant="outline" onClick={() => onStartEdit(side, score)}>
          {COPY.edit}
        </Button>
        <Link className="conflict-open-link" to={myScorePath(score.id)} target="_blank" rel="noreferrer">
          {COPY.openInEditor} ↗
        </Link>
      </div>
    </article>
  );
};

const ConflictLabPage: React.FC = () => {
  const [scores, setScores] = useState<MyScore[]>([]);
  const [resolved, setResolved] = useState(false);
  const [loading, setLoading] = useState(false);
  const [directoryError, setDirectoryError] = useState<string | null>(null);
  const [leftId, setLeftId] = useState('');
  const [rightId, setRightId] = useState('');
  const [viewMode, setViewMode] = useState<DiffViewMode>('collapsed');
  const [editingSide, setEditingSide] = useState<LabSide | null>(null);
  const [draftTitle, setDraftTitle] = useState('');
  const [draftSource, setDraftSource] = useState('');
  const [saveError, setSaveError] = useState<string | null>(null);
  const [saveNotice, setSaveNotice] = useState<string | null>(null);
  const requestRef = useRef(0);

  const loadScores = useCallback(async () => {
    const request = ++requestRef.current;
    setLoading(true);
    try {
      const result = await loadMyScoresForPreview();
      if (request !== requestRef.current) return;
      setScores(result.scores);
      setDirectoryError(result.directoryError);
      setResolved(true);
      const pairs = collectConflictPairs(result.scores);
      const firstPair = pairs[0];
      const fallbackRight = firstPair?.copy.id ?? result.scores[0]?.id ?? '';
      const fallbackLeft = firstPair?.original?.id ?? (firstPair ? '' : result.scores[1]?.id ?? '');
      setLeftId(previous => result.scores.some(score => score.id === previous) ? previous : fallbackLeft);
      setRightId(previous => result.scores.some(score => score.id === previous) ? previous : fallbackRight);
    } catch {
      if (request === requestRef.current) setResolved(true);
    } finally {
      if (request === requestRef.current) setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadScores();
    return () => {
      requestRef.current += 1;
    };
  }, [loadScores]);

  const pairs = useMemo(() => collectConflictPairs(scores), [scores]);
  const matchedCount = useMemo(
    () => pairs.filter(pair => pair.original !== null).length,
    [pairs],
  );
  const left = useMemo(() => scores.find(score => score.id === leftId) ?? null, [scores, leftId]);
  const right = useMemo(() => scores.find(score => score.id === rightId) ?? null, [scores, rightId]);
  const editingLeft = editingSide === 'left';
  const editingRight = editingSide === 'right';
  const editingScore = editingLeft ? left : editingRight ? right : null;
  const leftPair = useMemo(() => left ? {
    title: editingLeft ? draftTitle : left.title,
    source: editingLeft ? draftSource : left.source,
  } : null, [draftSource, draftTitle, editingLeft, left]);
  const rightPair = useMemo(() => right ? {
    title: editingRight ? draftTitle : right.title,
    source: editingRight ? draftSource : right.source,
  } : null, [draftSource, draftTitle, editingRight, right]);
  const diff = useMemo(
    () => leftPair && rightPair ? diffScores(leftPair, rightPair) : null,
    [leftPair, rightPair],
  );
  const parseErrors = useMemo(
    () => leftPair && rightPair
      ? { left: parseErrorCount(leftPair.source), right: parseErrorCount(rightPair.source) }
      : null,
    [leftPair, rightPair],
  );
  const sections = useMemo(
    () => diff ? buildDiffSections(diff.rows, viewMode) : [],
    [diff, viewMode],
  );
  const dirty = editingScore !== null && (
    draftTitle.trim() !== editingScore.title || draftSource !== editingScore.source
  );

  const leftOptions = useMemo(() => scores.map(score => ({
    value: score.id,
    label: `${score.title || COPY.untitled} · ${formatTime(score.updatedAt)}`,
    group: isConflictCopy(score) ? COPY.copyGroup : COPY.otherGroup,
    disabled: score.id === rightId,
  })), [scores, rightId]);

  const rightOptions = useMemo(() => scores.map(score => ({
    value: score.id,
    label: `${score.title || COPY.untitled} · ${formatTime(score.updatedAt)}`,
    group: isConflictCopy(score) ? COPY.copyGroup : COPY.otherGroup,
    disabled: score.id === leftId,
  })), [scores, leftId]);

  const clearNotices = useCallback(() => {
    setSaveError(null);
    setSaveNotice(null);
  }, []);

  const handleRefresh = useCallback(() => {
    if (editingSide !== null) return;
    clearNotices();
    void loadScores();
  }, [clearNotices, editingSide, loadScores]);

  const handleUsePair = useCallback((copyId: string, originalId: string | null) => {
    if (editingSide !== null) return;
    clearNotices();
    setRightId(copyId);
    setLeftId(originalId ?? '');
  }, [clearNotices, editingSide]);

  const handleLeftChange = useCallback((id: string) => {
    if (editingSide !== null) return;
    clearNotices();
    setLeftId(id);
  }, [clearNotices, editingSide]);

  const handleRightChange = useCallback((id: string) => {
    if (editingSide !== null) return;
    clearNotices();
    setRightId(id);
  }, [clearNotices, editingSide]);

  const handleSwap = useCallback(() => {
    if (!left || !right || editingSide !== null) return;
    clearNotices();
    setLeftId(right.id);
    setRightId(left.id);
  }, [clearNotices, editingSide, left, right]);

  const handleStartEdit = useCallback((side: LabSide, score: MyScore) => {
    clearNotices();
    setEditingSide(side);
    setDraftTitle(score.title);
    setDraftSource(score.source);
  }, [clearNotices]);

  const handleCancelEdit = useCallback(() => {
    setEditingSide(null);
    setSaveError(null);
  }, []);

  const handleDraftTitleChange = useCallback((value: string) => {
    setDraftTitle(value);
    setSaveError(null);
  }, []);

  const handleDraftSourceChange = useCallback((value: string) => {
    setDraftSource(value);
    setSaveError(null);
  }, []);

  const handleSaveEdit = useCallback((event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!editingScore) return;
    const title = draftTitle.trim();
    if (!title) {
      setSaveError(COPY.titleRequired);
      return;
    }
    if (title === editingScore.title && draftSource === editingScore.source) return;
    setSaveError(null);
    try {
      const saved = savePreviewScore(editingScore, { title, source: draftSource });
      setScores(current => current.map(score => score.id === saved.id ? saved : score));
      setEditingSide(null);
      setSaveNotice(COPY.savedNotice(saved.title || COPY.untitled));
    } catch {
      setSaveError(COPY.saveFailed);
    }
  }, [draftSource, draftTitle, editingScore]);

  return (
    <main className="lab-shell labs-page">
      <LabHeader
        title={CONFLICT_LAB_TITLE}
        description={CONFLICT_LAB_DESCRIPTION}
        actions={(
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={loading || editingSide !== null}
            onClick={handleRefresh}
          >
            {loading ? COPY.refreshing : COPY.refresh}
          </Button>
        )}
      />
      <div className="lab-body conflict-lab">
        {!resolved && <p className="conflict-note" role="status">{COPY.readingLocal}</p>}
        {directoryError && (
          <p className="conflict-note conflict-note--warning" role="status">
            {directoryError} <Link className="underline" to="/">{COPY.checkStorage}</Link>
          </p>
        )}
        {saveNotice && <p className="conflict-note conflict-note--success" role="status">{saveNotice}</p>}
        {saveError && <p className="conflict-note conflict-note--warning" role="alert">{saveError}</p>}
        {resolved && scores.length === 0 && <p className="conflict-empty">{COPY.localEmpty}</p>}
        {resolved && scores.length > 0 && (
          <>
            <section className="conflict-overview" aria-label={COPY.overviewLabel}>
              <div className="conflict-stats">
                <span>{COPY.localCount} <strong>{scores.length}</strong></span>
                <span>{COPY.copyCount} <strong>{pairs.length}</strong></span>
                <span>{COPY.matchedCount} <strong>{matchedCount}</strong></span>
              </div>
              {pairs.length === 0 ? (
                <p className="conflict-hint">{COPY.noConflicts}</p>
              ) : (
                <div className="conflict-copy-list" aria-label={COPY.copyListLabel}>
                  {pairs.map(({ copy, original }) => (
                    <button
                      key={copy.id}
                      type="button"
                      className={`conflict-copy-item${copy.id === rightId ? ' is-active' : ''}`}
                      aria-pressed={copy.id === rightId}
                      disabled={editingSide !== null}
                      onClick={() => handleUsePair(copy.id, original?.id ?? null)}
                    >
                      <span className="conflict-copy-item-title">{copy.title}</span>
                      <span className="conflict-copy-item-meta">
                        {COPY.updatedAt} {formatTime(copy.updatedAt)}
                        {' · '}
                        {original ? `${COPY.matchedTo}${original.title}` : COPY.unmatched}
                      </span>
                    </button>
                  ))}
                </div>
              )}
            </section>

            <section className="conflict-pickers" aria-label={COPY.pickerLabel}>
              <div className="conflict-field">
                <label htmlFor="conflict-left">{COPY.leftLabel}</label>
                <Select
                  id="conflict-left"
                  ariaLabel={COPY.leftLabel}
                  value={leftId}
                  options={leftOptions}
                  placeholder={COPY.leftPlaceholder}
                  disabled={editingSide !== null}
                  onChange={handleLeftChange}
                />
              </div>
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={!left || !right || editingSide !== null}
                onClick={handleSwap}
              >
                {COPY.swap}
              </Button>
              <div className="conflict-field">
                <label htmlFor="conflict-right">{COPY.rightLabel}</label>
                <Select
                  id="conflict-right"
                  ariaLabel={COPY.rightLabel}
                  value={rightId}
                  options={rightOptions}
                  placeholder={COPY.rightPlaceholder}
                  disabled={editingSide !== null}
                  onChange={handleRightChange}
                />
              </div>
            </section>

            {left && right && diff && parseErrors ? (
              <section className="conflict-compare" aria-label={COPY.compareLabel}>
                <div className="conflict-meta-grid">
                  <ScoreCard
                    side="left"
                    score={left}
                    parseErrors={parseErrors.left}
                    editing={editingLeft}
                    draftTitle={draftTitle}
                    draftSource={draftSource}
                    dirty={editingLeft && dirty}
                    onStartEdit={handleStartEdit}
                    onDraftTitleChange={handleDraftTitleChange}
                    onDraftSourceChange={handleDraftSourceChange}
                    onSave={handleSaveEdit}
                    onCancel={handleCancelEdit}
                  />
                  <ScoreCard
                    side="right"
                    score={right}
                    parseErrors={parseErrors.right}
                    editing={editingRight}
                    draftTitle={draftTitle}
                    draftSource={draftSource}
                    dirty={editingRight && dirty}
                    onStartEdit={handleStartEdit}
                    onDraftTitleChange={handleDraftTitleChange}
                    onDraftSourceChange={handleDraftSourceChange}
                    onSave={handleSaveEdit}
                    onCancel={handleCancelEdit}
                  />
                </div>

                <div className="conflict-summary" role="status">
                  <div className="conflict-summary-badges">
                    <span className={`conflict-badge ${diff.titleSame ? 'is-ok' : 'is-warn'}`}>
                      {diff.titleSame ? COPY.titleSame : COPY.titleDifferent}
                    </span>
                    <span className={`conflict-badge ${sourceBadgeTone(diff.sourceRelation)}`}>
                      {sourceBadgeLabel(diff.sourceRelation)}
                    </span>
                    {diff.sourceRelation === 'different' && (
                      <span className="conflict-diff-stats" aria-label={COPY.sourceDifferent}>
                        {statsLabel(diff.stats)}
                      </span>
                    )}
                  </div>
                  <p className="conflict-summary-text">{describeSummary(diff)}</p>
                </div>

                <div className="conflict-diff-panel">
                  <div className="conflict-diff-toolbar">
                    <div className="conflict-diff-side-titles">
                      <span>{COPY.leftLabel} · {leftPair?.title || COPY.untitled}</span>
                      <span>{COPY.rightLabel} · {rightPair?.title || COPY.untitled}</span>
                    </div>
                    <div className="conflict-diff-modes" role="group" aria-label={COPY.viewModeLabel}>
                      {DIFF_VIEW_MODES.map(mode => (
                        <Button
                          key={mode.id}
                          type="button"
                          size="sm"
                          variant={viewMode === mode.id ? 'default' : 'outline'}
                          aria-pressed={viewMode === mode.id}
                          onClick={() => setViewMode(mode.id)}
                        >
                          {mode.label}
                        </Button>
                      ))}
                    </div>
                  </div>
                  <div className="conflict-diff-legend" aria-hidden="true">
                    <span className="conflict-diff-legend-removed">{COPY.legendRemoved}</span>
                    <span className="conflict-diff-legend-added">{COPY.legendAdded}</span>
                  </div>
                  {sections.length === 0 ? (
                    <p className="conflict-diff-none">{COPY.noDifferences}</p>
                  ) : (
                    <div className="conflict-diff-rows" aria-label={COPY.compareLabel}>
                      {sections.map((section, sectionIndex) => (
                        section.kind === 'gap'
                          ? (
                            <div key={`gap-${sectionIndex}`} className="conflict-diff-gap">
                              ··· {COPY.collapsedLines(section.count)} ···
                            </div>
                          )
                          : section.rows.map((row, rowIndex) => (
                            <DiffRowView
                              key={`${sectionIndex}-${rowIndex}-${row.kind}-${row.leftLine ?? 'x'}-${row.rightLine ?? 'x'}`}
                              row={row}
                            />
                          ))
                      ))}
                    </div>
                  )}
                </div>
              </section>
            ) : (
              <p className="conflict-empty">{left ? COPY.selectTwo : COPY.needTwo}</p>
            )}
          </>
        )}
      </div>
    </main>
  );
};

export default ConflictLabPage;
