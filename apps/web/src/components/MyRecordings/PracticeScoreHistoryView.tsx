import { Button } from '../ui/shadcn';
import React, { useMemo } from 'react';
import Tooltip from '../ui/Tooltip';
import DeleteConfirmPopover from '../ui/DeleteConfirmPopover';
import { formatRecordingDuration, formatRecordingTime } from '../../services/recording';
import { totalGrade, type RecordingGrade } from '../../services/recordingScore';
import { recordingScoreSummary } from '../../services/recordingScoreConfig';
import type { DerivedPractice } from '../../services/practiceSessions';
import { PRACTICE_HISTORY_COPY, PRACTICE_HISTORY_TEXT } from '../../practiceHistoryConfig';
import { RECORDING_GRADE_DOT_CLASS } from './recordingGradeStyle';
import { RECORDING_DELETE_COPY } from '../../services/recordingDeleteConfig';
import PracticeScoreChart from './PracticeScoreChart';
import {
  formatPracticeTotalDuration,
  summarizePracticeTimeline,
} from './practiceTimeline';
import {
  buildScoreChartPoints,
  summarizeRecordingRatings,
} from './recordingPresentation';
import type {
  PracticeHistoryDeleteTarget,
  PracticeHistoryRecordingEntry,
  PracticeHistoryTimelineItem,
} from './usePracticeHistory';

/** 每个曲谱默认只展示最新的几条练习记录，其余点「查看更多」展开。 */
export const VISIBLE_PRACTICE_ITEMS_PER_SCORE = 3;

const PlayIcon: React.FC = () => (
  <svg aria-hidden="true" className="ml-0.5 h-4 w-4" viewBox="0 0 24 24" fill="currentColor">
    <polygon points="8,5 20,12 8,19" />
  </svg>
);

const HeadphonesIcon: React.FC = () => (
  <svg aria-hidden="true" className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
    <path d="M4 14v-2a8 8 0 0 1 16 0v2" />
    <rect x="3" y="14" width="4" height="6" rx="1.5" />
    <rect x="17" y="14" width="4" height="6" rx="1.5" />
  </svg>
);

const PauseIcon: React.FC = () => (
  <svg aria-hidden="true" className="h-4 w-4" viewBox="0 0 24 24" fill="currentColor">
    <rect x="6" y="5" width="4" height="14" rx="1" />
    <rect x="14" y="5" width="4" height="14" rx="1" />
  </svg>
);

const TrashIcon: React.FC = () => (
  <svg aria-hidden="true" className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
    <path d="M4 7h16" />
    <path d="M9 7V5.5A1.5 1.5 0 0 1 10.5 4h3A1.5 1.5 0 0 1 15 5.5V7" />
    <path d="M6.5 7l.7 12a2 2 0 0 0 2 1.9h5.6a2 2 0 0 0 2-1.9l.7-12" />
    <path d="M10 11v6M14 11v6" />
  </svg>
);

const ScoreIcon: React.FC = () => (
  <svg aria-hidden="true" className="h-3.5 w-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
    <path d="M9 18V5l10-2v13" />
    <circle cx="6" cy="18" r="3" />
    <circle cx="16" cy="16" r="3" />
  </svg>
);

const ArrowIcon: React.FC = () => (
  <svg aria-hidden="true" className="h-3 w-3" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <path d="M5 12h13M13 6l6 6-6 6" />
  </svg>
);

const ChevronIcon: React.FC<{ readonly rotated: boolean }> = ({ rotated }) => (
  <svg
    aria-hidden="true"
    className={`h-3 w-3 transition-transform duration-[var(--hh-panel-duration)] ${rotated ? 'rotate-180' : ''}`}
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="2"
    strokeLinecap="round"
    strokeLinejoin="round"
  >
    <path d="M6 9l6 6 6-6" />
  </svg>
);

interface StatCardProps {
  readonly label: string;
  readonly value: string;
  readonly unit?: string;
  readonly grade?: RecordingGrade | null;
}

const StatCard: React.FC<StatCardProps> = ({ label, value, unit, grade }) => (
  <div className="rounded-xl border border-divider bg-paper px-3 py-2">
    <p className="text-[10px] leading-4 text-secondary">{label}</p>
    <p className="mt-0.5 flex items-center gap-1.5 text-base font-semibold leading-6 tabular-nums text-ink">
      {grade && (
        <span aria-hidden="true" className={`h-1.5 w-1.5 shrink-0 rounded-full ${RECORDING_GRADE_DOT_CLASS[grade]}`} />
      )}
      <span>{value}</span>
      {unit && <span className="text-[10px] font-normal text-secondary">{unit}</span>}
    </p>
  </div>
);

interface PracticeScoreHistoryViewProps {
  readonly scoreId: string;
  readonly scoreTitle?: string;
  readonly scoreExists: boolean;
  readonly items: readonly PracticeHistoryTimelineItem[];
  readonly practice: DerivedPractice;
  readonly expanded: boolean;
  readonly onToggleExpanded: () => void;
  readonly playingId: string | null;
  readonly currentSec: number;
  readonly onTogglePlay: (entry: PracticeHistoryRecordingEntry) => void;
  readonly onRequestDelete: (entry: PracticeHistoryRecordingEntry, label: string) => void;
  readonly pendingDelete?: PracticeHistoryDeleteTarget | null;
  readonly deletingId?: string | null;
  readonly deleteScoreChecked?: boolean;
  readonly onDeleteScoreChange?: (checked: boolean) => void;
  readonly onCancelDelete?: () => void;
  readonly onConfirmDelete?: () => void;
  readonly deleteError?: string | null;
  readonly onOpenScore?: () => void;
  readonly showTitle?: boolean;
  readonly compact?: boolean;
  readonly error?: string | null;
  readonly listIdPrefix?: string;
}

/**
 * 单首曲谱的练习统计、评分趋势与统一练习记录时间线。
 * 供「我的练习」弹窗与播放页悬浮面板共用。
 */
const PracticeScoreHistoryView: React.FC<PracticeScoreHistoryViewProps> = ({
  scoreId,
  scoreTitle,
  scoreExists,
  items,
  practice,
  expanded,
  onToggleExpanded,
  playingId,
  currentSec,
  onTogglePlay,
  onRequestDelete,
  pendingDelete = null,
  deletingId = null,
  deleteScoreChecked = false,
  onDeleteScoreChange,
  onCancelDelete,
  onConfirmDelete,
  deleteError = null,
  onOpenScore,
  showTitle = true,
  compact = false,
  error = null,
  listIdPrefix = 'practice-history-list',
}) => {
  const activeSummary = useMemo(() => summarizePracticeTimeline(items), [items]);
  const ratingSummary = useMemo(
    () => summarizeRecordingRatings(items.map(item =>
      item.kind === 'recording' ? item.rating?.total ?? null : null,
    )),
    [items],
  );
  const chartPoints = useMemo(
    () => buildScoreChartPoints(items.flatMap(item =>
      item.kind === 'recording'
        ? [{
          id: item.recording.id,
          orderNo: item.orderNo,
          createdAt: item.recording.createdAt,
          total: item.rating?.total ?? null,
          grade: item.rating?.grade ?? null,
        }]
        : [],
    )),
    [items],
  );
  const scoreLabel = scoreTitle ? `《${scoreTitle}》` : '已删除的曲谱';
  const canCollapse = items.length > VISIBLE_PRACTICE_ITEMS_PER_SCORE;
  const visibleItems = expanded ? items : items.slice(0, VISIBLE_PRACTICE_ITEMS_PER_SCORE);
  const hiddenCount = items.length - VISIBLE_PRACTICE_ITEMS_PER_SCORE;
  const listId = `${listIdPrefix}-${scoreId}`;

  return (
    <>
      <div className={showTitle ? 'mb-3 flex items-start justify-between gap-3' : 'mb-2'}>
        <div className="min-w-0">
          {showTitle && (
            <Tooltip content={scoreTitle ?? ''} placement="top" disabled={!scoreTitle}>
              <h3 className="truncate text-base font-semibold text-ink">
                {scoreTitle ? `《${scoreTitle}》` : '已删除的曲谱'}
              </h3>
            </Tooltip>
          )}
          <p className={`${showTitle ? 'mt-1' : ''} flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-[11px] leading-5 text-secondary`}>
            {scoreExists ? (
              <>
                <span>
                  练习 {practice.practiceCount} 遍
                  {activeSummary.playbackCount > 0 && PRACTICE_HISTORY_TEXT.playbackCountSuffix(activeSummary.playbackCount)}
                </span>
                {activeSummary.durationSec > 0 && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span>{PRACTICE_HISTORY_TEXT.durationPrefix} {formatPracticeTotalDuration(activeSummary.durationSec)}</span>
                  </>
                )}
                {practice.lastPracticedAt > 0 && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span>最近练习 {formatRecordingTime(practice.lastPracticedAt)}</span>
                  </>
                )}
                <span aria-hidden="true">·</span>
                <span>{activeSummary.recordingCount} 条录音</span>
              </>
            ) : (
              <span>{PRACTICE_HISTORY_TEXT.deletedScoreSummary(activeSummary.totalCount, activeSummary.recordingCount)}</span>
            )}
          </p>
        </div>
        {showTitle && scoreTitle && onOpenScore && (
          <Button variant="unstyled" size={null}
            type="button"
            onClick={onOpenScore}
            className="flex shrink-0 items-center gap-1 rounded-full px-2 py-1 text-[11px] font-medium text-secondary transition-colors duration-[var(--hh-action-duration)] hover:bg-selection hover:text-highlight focus-visible:outline focus-visible:outline-2 focus-visible:outline-focus"
          >
            回到曲谱
            <ArrowIcon />
          </Button>
        )}
      </div>

      {/* 统计概览 */}
      <div className={`mb-2.5 grid grid-cols-2 gap-2 ${compact ? '' : 'sm:grid-cols-4'}`}>
        <StatCard
          label="练习次数"
          value={scoreExists ? String(practice.practiceCount) : '—'}
          unit={scoreExists ? '遍' : undefined}
        />
        <StatCard
          label="最高分"
          value={ratingSummary.bestTotal !== null ? String(ratingSummary.bestTotal) : '—'}
          unit={ratingSummary.bestTotal !== null ? '分' : undefined}
          grade={ratingSummary.bestTotal !== null ? totalGrade(ratingSummary.bestTotal) : null}
        />
        <StatCard
          label="平均分"
          value={ratingSummary.averageTotal !== null ? String(ratingSummary.averageTotal) : '—'}
          unit={ratingSummary.averageTotal !== null ? '分' : undefined}
        />
        <StatCard
          label="最近评分"
          value={ratingSummary.latestTotal !== null ? String(ratingSummary.latestTotal) : '—'}
          unit={ratingSummary.latestTotal !== null ? '分' : undefined}
          grade={ratingSummary.latestTotal !== null ? totalGrade(ratingSummary.latestTotal) : null}
        />
      </div>

      <PracticeScoreChart points={chartPoints} />

      {/* 练习记录列表 */}
      <div className="mb-1.5 mt-3 flex flex-wrap items-baseline justify-between gap-x-2 gap-y-0.5">
        <h4 className="text-xs font-semibold text-ink">{PRACTICE_HISTORY_COPY.listTitle}</h4>
        <span className="text-[10px] text-secondary">{PRACTICE_HISTORY_COPY.listHint}</span>
      </div>
      <ul id={listId} className="divide-y divide-divider overflow-hidden rounded-xl border border-divider bg-paper">
        {visibleItems.map(item => {
          if (item.kind === 'recording') {
            const entry = item.recording;
            const isPlaying = playingId === entry.id;
            const orderLabel = PRACTICE_HISTORY_TEXT.recordingOrderLabel(item.orderNo);
            const progress = isPlaying && entry.durationSec > 0
              ? Math.min(1, currentSec / entry.durationSec)
              : 0;

            return (
              <li
                key={item.key}
                className={`relative overflow-hidden px-2.5 py-1.5 transition-colors duration-[var(--hh-action-duration)] sm:px-3 ${
                  isPlaying ? 'bg-selection/60' : 'hover:bg-canvas/70'
                }`}
              >
                {isPlaying && (
                  <span aria-hidden="true" className="absolute inset-x-0 bottom-0 h-0.5 bg-selection">
                    <span
                      className="block h-full bg-beat-active transition-[width] duration-150"
                      style={{ width: `${progress * 100}%` }}
                    />
                  </span>
                )}

                <div className="flex items-center gap-2">
                  <Tooltip content={isPlaying ? '暂停试听' : '试听录音'} placement="top">
                    <Button variant="unstyled" size={null}
                      type="button"
                      onClick={() => onTogglePlay(entry)}
                      aria-label={isPlaying ? `暂停试听${scoreLabel}${orderLabel}` : `试听${scoreLabel}${orderLabel}，时长 ${formatRecordingDuration(entry.durationSec)}`}
                      className={`grid h-8 w-8 shrink-0 place-items-center rounded-full shadow-sm transition-colors duration-[var(--hh-action-duration)] ${
                        isPlaying
                          ? 'playback-button-active'
                          : 'playback-button'
                      }`}
                    >
                      {isPlaying ? <PauseIcon /> : <PlayIcon />}
                    </Button>
                  </Tooltip>

                  <div className="flex min-w-0 flex-1 items-center gap-1.5 text-[11px] leading-4">
                    <span className="shrink-0 font-medium tabular-nums text-highlight">{orderLabel}</span>
                    <span aria-hidden="true" className="h-0.5 w-0.5 shrink-0 rounded-full bg-divider" />
                    <span className="min-w-0 truncate tabular-nums text-secondary">
                      {formatRecordingTime(entry.createdAt)}
                    </span>
                    <span aria-hidden="true" className="h-0.5 w-0.5 shrink-0 rounded-full bg-divider" />
                    <span className="shrink-0 tabular-nums text-secondary">
                      {formatRecordingDuration(entry.durationSec)}
                    </span>
                  </div>

                  {item.rating ? (
                    <Tooltip content={recordingScoreSummary(item.rating)} placement="top">
                      <span className="flex shrink-0 items-center gap-1 text-[11px] leading-4">
                        <span aria-hidden="true" className={`h-1.5 w-1.5 rounded-full ${RECORDING_GRADE_DOT_CLASS[item.rating.grade]}`} />
                        <span className="font-medium tabular-nums text-secondary">{item.rating.total} 分</span>
                        {!compact && <span className="hidden text-secondary sm:inline">{item.rating.gradeLabel}</span>}
                      </span>
                    </Tooltip>
                  ) : (
                    <span className="shrink-0 text-[11px] leading-4 text-secondary">{PRACTICE_HISTORY_COPY.noScore}</span>
                  )}

                  <div className="flex shrink-0 items-center gap-0.5">
                    {(() => {
                      const deleteLabel = scoreLabel + orderLabel;
                      const deleteOpen = pendingDelete?.entry.id === entry.id;
                      return (
                        <DeleteConfirmPopover
                          open={deleteOpen}
                          onOpenChange={next => { if (!next) onCancelDelete?.(); }}
                          trigger={(
                            <Button variant="unstyled" size={null}
                              type="button"
                              onClick={() => onRequestDelete(entry, deleteLabel)}
                              aria-label={`删除${deleteLabel}`}
                              aria-expanded={deleteOpen}
                              className={`grid h-7 w-7 place-items-center rounded-full text-secondary opacity-70 transition-colors duration-[var(--hh-action-duration)] hover:bg-error-soft hover:text-error hover:opacity-100 focus-visible:opacity-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-error ${deleteOpen ? 'bg-selection text-error opacity-100' : ''}`}
                            >
                              <TrashIcon />
                            </Button>
                          )}
                          prompt={RECORDING_DELETE_COPY.prompt}
                          detail={(
                            <>
                              <p className="text-sm font-medium text-ink">{deleteLabel}</p>
                              <p className="mt-0.5 text-xs text-secondary">
                                {formatRecordingTime(entry.createdAt)} · {formatRecordingDuration(entry.durationSec)}
                              </p>
                            </>
                          )}
                          description={RECORDING_DELETE_COPY.description}
                          extra={(
                            <label className="flex items-center gap-2 text-sm">
                              <input
                                type="checkbox"
                                checked={deleteScoreChecked}
                                disabled={!!deletingId}
                                onChange={event => onDeleteScoreChange?.(event.target.checked)}
                              />
                              {RECORDING_DELETE_COPY.deleteScoreLabel}
                            </label>
                          )}
                          error={deleteOpen ? deleteError : null}
                          confirmLabel={RECORDING_DELETE_COPY.confirm}
                          deletingLabel={RECORDING_DELETE_COPY.deleting}
                          cancelLabel="取消"
                          busy={deleteOpen && !!deletingId}
                          onCancel={() => onCancelDelete?.()}
                          onConfirm={() => onConfirmDelete?.()}
                        />
                      );
                    })()}
                  </div>
                </div>
              </li>
            );
          }

          if (item.kind === 'playback') {
            const durationLabel = item.durationSec !== undefined
              ? formatRecordingDuration(item.durationSec)
              : PRACTICE_HISTORY_COPY.durationUnknown;
            return (
              <li
                key={item.key}
                className="relative overflow-hidden px-2.5 py-1.5 transition-colors duration-[var(--hh-action-duration)] hover:bg-canvas/70 sm:px-3"
              >
                <div className="flex items-center gap-2">
                  <span aria-hidden="true" className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-canvas text-secondary">
                    <HeadphonesIcon />
                  </span>

                  <div className="flex min-w-0 flex-1 items-center gap-1.5 text-[11px] leading-4">
                    <span className="shrink-0 rounded-full bg-selection px-1.5 py-0.5 text-[10px] font-medium leading-none text-highlight">
                      {PRACTICE_HISTORY_COPY.playbackTag}
                    </span>
                    <span aria-hidden="true" className="h-0.5 w-0.5 shrink-0 rounded-full bg-divider" />
                    <span className="min-w-0 truncate tabular-nums text-secondary">
                      {formatRecordingTime(item.at)}
                    </span>
                    <span aria-hidden="true" className="h-0.5 w-0.5 shrink-0 rounded-full bg-divider" />
                    <span className="shrink-0 tabular-nums text-secondary">
                      {durationLabel}
                    </span>
                  </div>

                  <span className="shrink-0 text-[11px] leading-4 text-secondary">{PRACTICE_HISTORY_COPY.playbackStatus}</span>
                </div>
              </li>
            );
          }

          const durationLabel = item.durationSec !== undefined
            ? formatRecordingDuration(item.durationSec)
            : PRACTICE_HISTORY_COPY.durationUnknown;
          return (
            <li
              key={item.key}
              className="relative overflow-hidden px-2.5 py-1.5 transition-colors duration-[var(--hh-action-duration)] hover:bg-canvas/70 sm:px-3"
            >
              <div className="flex items-center gap-2">
                <span aria-hidden="true" className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-canvas text-secondary">
                  <ScoreIcon />
                </span>

                <div className="flex min-w-0 flex-1 items-center gap-1.5 text-[11px] leading-4">
                  <span className="shrink-0 rounded-full bg-canvas px-1.5 py-0.5 text-[10px] font-medium leading-none text-secondary">
                    {PRACTICE_HISTORY_COPY.missingRecordingTag}
                  </span>
                  <span aria-hidden="true" className="h-0.5 w-0.5 shrink-0 rounded-full bg-divider" />
                  <span className="min-w-0 truncate tabular-nums text-secondary">
                    {formatRecordingTime(item.at)}
                  </span>
                  <span aria-hidden="true" className="h-0.5 w-0.5 shrink-0 rounded-full bg-divider" />
                  <span className="shrink-0 tabular-nums text-secondary">
                    {durationLabel}
                  </span>
                </div>

                <Tooltip content={PRACTICE_HISTORY_COPY.missingRecordingStatus} placement="top">
                  <span className="shrink-0 text-[11px] leading-4 text-secondary">
                    {item.total !== undefined && (
                      <span className="font-medium tabular-nums text-secondary">{item.total} 分 · </span>
                    )}
                    {PRACTICE_HISTORY_COPY.missingRecordingStatus}
                  </span>
                </Tooltip>
              </div>
            </li>
          );
        })}
      </ul>

      {canCollapse && (
        <Button variant="unstyled" size={null}
          type="button"
          onClick={onToggleExpanded}
          aria-expanded={expanded}
          aria-controls={listId}
          className="mt-1.5 flex w-full items-center justify-center gap-1 rounded-lg border border-divider bg-paper px-3 py-2 text-[11px] font-medium text-secondary transition-colors duration-[var(--hh-action-duration)] hover:bg-canvas hover:text-highlight focus-visible:outline focus-visible:outline-2 focus-visible:outline-focus"
        >
          {expanded ? '收起' : `查看更多（还有 ${hiddenCount} 条）`}
          <ChevronIcon rotated={expanded} />
        </Button>
      )}

      {error && items.length > 0 && (
        <p role="alert" className="mx-1 mt-2 rounded-lg bg-error-soft px-3 py-2 text-xs text-error">{error}</p>
      )}
    </>
  );
};

export default PracticeScoreHistoryView;
