import { Button } from '../ui/shadcn';
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import Modal from '../ui/Modal';
import Tooltip from '../ui/Tooltip';
import { getDerivedPractice } from '../../services/practiceSessions';
import { myScorePath } from '../../services/scoreRoutes';
import { PRACTICE_HISTORY_COPY, PRACTICE_HISTORY_TEXT } from '../../practiceHistoryConfig';
import { useStore } from '../../store/useStore';
import { usePracticeHistory } from './usePracticeHistory';
import PracticeScoreHistoryView from './PracticeScoreHistoryView';
import PracticeHistoryAudio from './PracticeHistoryAudio';

interface MyRecordingsModalProps {
  readonly open: boolean;
  readonly onClose: () => void;
}

const ScoreIcon: React.FC = () => (
  <svg aria-hidden="true" className="h-3.5 w-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
    <path d="M9 18V5l10-2v13" />
    <circle cx="6" cy="18" r="3" />
    <circle cx="16" cy="16" r="3" />
  </svg>
);

/**
 * 「我的练习」弹窗：左侧按曲谱选择，右侧展示当前曲谱的统计概览、评分趋势图和统一练习记录时间线，
 * 同时包含播放跟练模式与录音的练习，支持试听录音、删除录音和跳回曲谱继续练习。
 */
const MyRecordingsModal: React.FC<MyRecordingsModalProps> = ({ open, onClose }) => {
  const navigate = useNavigate();
  const myScores = useStore(state => state.myScores);
  const [expandedScoreIds, setExpandedScoreIds] = useState<ReadonlySet<string>>(() => new Set());
  const [selectedScoreId, setSelectedScoreId] = useState<string | null>(null);

  const history = usePracticeHistory({ active: open, myScores });
  const { groups, scoreTitles, loading, error, timelineSummary, practiceSnapshot } = history;

  const activeGroup = useMemo(
    () => groups.find(group => group.scoreId === selectedScoreId) ?? groups[0] ?? null,
    [groups, selectedScoreId],
  );

  // 首次载入、切换曲谱或删除某曲谱最后一条录音后，保证选中项始终有效。
  useEffect(() => {
    if (!open) return;
    if (groups.length === 0) {
      if (selectedScoreId !== null) setSelectedScoreId(null);
      return;
    }
    if (selectedScoreId && groups.some(group => group.scoreId === selectedScoreId)) return;
    setSelectedScoreId(groups[0].scoreId);
  }, [open, groups, selectedScoreId]);

  useEffect(() => {
    if (open) return;
    setExpandedScoreIds(new Set());
    setSelectedScoreId(null);
  }, [open]);

  const activeScoreExists = activeGroup ? scoreTitles.has(activeGroup.scoreId) : false;

  const practice = useMemo(() => {
    if (!activeGroup || !activeScoreExists) {
      return { practiceCount: 0, lastPracticedAt: 0 };
    }
    return getDerivedPractice(activeGroup.scoreId, practiceSnapshot);
    // 刷新 myScores / 会话后重新读取会话统计。
  }, [activeGroup, activeScoreExists, practiceSnapshot]);

  const toggleGroup = useCallback((scoreId: string) => {
    setExpandedScoreIds(previous => {
      const next = new Set(previous);
      if (next.has(scoreId)) next.delete(scoreId);
      else next.add(scoreId);
      return next;
    });
  }, []);

  const handleOpenScore = (scoreId: string) => {
    onClose();
    navigate(myScorePath(scoreId));
  };

  return (
    <Modal open={open} onClose={onClose} labelledBy="my-practice-title" className="max-w-5xl !max-h-[min(88dvh,56rem)]">
      {/* 标题栏 */}
      <div className="flex shrink-0 items-start justify-between gap-4 border-b border-barline bg-paper px-5 py-4 sm:px-6">
        <div className="flex min-w-0 items-start gap-3">
          <span className="grid h-11 w-11 shrink-0 place-items-center rounded-full bg-paper text-highlight shadow-sm ring-1 ring-link">
            <svg aria-hidden="true" className="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round">
              <rect x="9" y="3" width="6" height="11" rx="3" />
              <path d="M5 11a7 7 0 0 0 14 0" />
              <path d="M12 18v3" />
            </svg>
          </span>
          <div className="min-w-0">
            <h2 id="my-practice-title" className="truncate text-lg font-semibold tracking-tight text-ink">{PRACTICE_HISTORY_COPY.title}</h2>
            <p className="mt-1 text-xs leading-5 text-secondary">
              {timelineSummary.totalCount > 0 ? (
                <>
                  <span className="font-medium text-secondary">
                    {PRACTICE_HISTORY_TEXT.subtitleWithItems(groups.length, timelineSummary.totalCount, timelineSummary.recordingCount)}
                  </span>
                  <span aria-hidden="true" className="mx-1.5 text-secondary">·</span>
                  <span>{PRACTICE_HISTORY_COPY.keepCountNote}</span>
                </>
              ) : PRACTICE_HISTORY_COPY.subtitleEmpty}
            </p>
          </div>
        </div>
        <div className="flex shrink-0 flex-wrap items-center justify-end gap-2">
          <Button variant="unstyled" size={null}
            type="button"
            onClick={onClose}
            aria-label="关闭我的练习"
            className="grid h-8 w-8 shrink-0 place-items-center rounded-full text-secondary transition-colors hover:bg-paper hover:text-ink focus-visible:outline focus-visible:outline-2 focus-visible:outline-focus"
          >
            <svg aria-hidden="true" className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
              <path d="M6 6l12 12M18 6L6 18" />
            </svg>
          </Button>
        </div>
      </div>

      {loading ? (
        <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto p-4 md:flex-row" aria-label={PRACTICE_HISTORY_COPY.loadingLabel} role="status">
          <div className="hidden w-44 shrink-0 space-y-1.5 md:block">
            {[0, 1, 2, 3].map(index => (
              <div key={index} className="h-9 animate-pulse rounded-xl bg-canvas" />
            ))}
          </div>
          <div className="min-w-0 flex-1 space-y-2.5">
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
              {[0, 1, 2, 3].map(index => (
                <div key={index} className="h-14 animate-pulse rounded-xl bg-canvas" />
              ))}
            </div>
            <div className="h-40 animate-pulse rounded-xl bg-canvas" />
            <div className="overflow-hidden rounded-xl border border-barline/60 bg-paper">
              {[0, 1, 2].map(index => (
                <div key={index} className="flex items-center gap-3 px-3 py-2.5 sm:px-4">
                  <div className="h-9 w-9 shrink-0 animate-pulse rounded-full bg-canvas" />
                  <div className="min-w-0 flex-1 space-y-2">
                    <div className="h-3 w-1/2 animate-pulse rounded-full bg-canvas" />
                    <div className="h-2 w-2/3 animate-pulse rounded-full bg-canvas" />
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      ) : error && groups.length === 0 ? (
        <div className="flex min-h-0 flex-1 flex-col items-center justify-center gap-3 px-6 py-16 text-center">
          <span className="grid h-14 w-14 place-items-center rounded-full bg-error-soft text-error">
            <svg aria-hidden="true" className="h-6 w-6" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round">
              <circle cx="12" cy="12" r="9" />
              <path d="M12 8v5M12 16h.01" />
            </svg>
          </span>
          <p className="text-sm font-medium text-ink">练习记录没有加载出来</p>
          <p className="max-w-xs text-xs leading-5 text-secondary">{error}</p>
          <Button variant="unstyled" size={null}
            type="button"
            onClick={() => void history.reload()}
            className="mt-1 rounded-full border border-divider bg-paper px-3 py-1.5 text-xs font-medium text-secondary transition-colors hover:border-select-border hover:text-link"
          >
            重试
          </Button>
        </div>
      ) : groups.length === 0 ? (
        <div className="flex min-h-0 flex-1 flex-col items-center justify-center gap-3 px-6 py-16 text-center">
          <span className="relative grid h-16 w-16 place-items-center rounded-full bg-selection text-highlight">
            <span className="absolute inset-0 rounded-full border border-divider" />
            <svg aria-hidden="true" className="h-7 w-7" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round">
              <rect x="9" y="3" width="6" height="11" rx="3" />
              <path d="M5 11a7 7 0 0 0 14 0" />
              <path d="M12 18v3" />
            </svg>
          </span>
          <p className="text-sm font-medium text-ink">{PRACTICE_HISTORY_COPY.emptyTitle}</p>
          <p className="max-w-xs text-xs leading-5 text-secondary">
            {PRACTICE_HISTORY_COPY.emptyDetail}
          </p>
        </div>
      ) : activeGroup ? (
        <div className="flex min-h-0 flex-1 flex-col md:flex-row">
          {/* 左侧：曲谱名列表（移动端为顶部横向标签条） */}
          <aside
            aria-label="曲谱"
            className="shrink-0 border-b border-divider bg-canvas/50 md:w-56 md:overflow-y-auto md:border-b-0 md:border-r"
          >
            <div className="flex gap-1 overflow-x-auto px-2 py-2 md:flex-col md:gap-1 md:overflow-x-visible md:px-2 md:py-3">
              {groups.map(group => {
                const scoreLabel = group.scoreTitle ? `《${group.scoreTitle}》` : '已删除的曲谱';
                const isActive = activeGroup.scoreId === group.scoreId;
                return (
                  <Button variant="unstyled" size={null}
                    key={group.scoreId}
                    type="button"
                    onClick={() => setSelectedScoreId(group.scoreId)}
                    aria-pressed={isActive}
                    className={`flex w-auto shrink-0 items-center gap-2 rounded-xl px-2.5 py-2 text-left transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-focus md:w-full ${
                      isActive
                        ? 'bg-selection text-link'
                        : 'text-ink hover:bg-paper'
                    }`}
                  >
                    <span
                      className={`grid h-6 w-6 shrink-0 place-items-center rounded-full bg-paper ring-1 ${
                        isActive ? 'text-highlight ring-link' : 'text-secondary ring-divider'
                      }`}
                    >
                      <ScoreIcon />
                    </span>
                    <span className="min-w-0 max-w-36 flex-1 md:max-w-none">
                      <Tooltip content={group.scoreTitle ?? ''} placement="right" disabled={!group.scoreTitle}>
                        <span className="block truncate text-xs font-medium">{scoreLabel}</span>
                      </Tooltip>
                    </span>
                    <span
                      className={`shrink-0 rounded-full bg-paper px-1.5 py-0.5 text-[10px] leading-none tabular-nums ${
                        isActive ? 'text-link' : 'text-secondary'
                      }`}
                    >
                      {group.items.length}
                    </span>
                  </Button>
                );
              })}
            </div>
          </aside>

          {/* 右侧：选中曲谱的统计图表与录音 */}
          <div key={activeGroup.scoreId} className="hh-panel-enter min-h-0 min-w-0 flex-1 overflow-y-auto overscroll-contain px-3 py-3 sm:px-4 sm:py-4">
            <PracticeScoreHistoryView
              scoreId={activeGroup.scoreId}
              scoreTitle={activeGroup.scoreTitle}
              scoreExists={activeScoreExists}
              items={activeGroup.items}
              practice={practice}
              expanded={expandedScoreIds.has(activeGroup.scoreId)}
              onToggleExpanded={() => toggleGroup(activeGroup.scoreId)}
              playingId={history.playingId}
              currentSec={history.currentSec}
              onTogglePlay={history.togglePlay}
              onRequestDelete={history.requestDelete}
              pendingDelete={history.pendingDelete}
              deletingId={history.deletingId}
              deleteScoreChecked={history.deleteScoreChecked}
              onDeleteScoreChange={history.setDeleteScoreChecked}
              onCancelDelete={history.cancelDelete}
              onConfirmDelete={() => { void history.confirmDelete(); }}
              deleteError={history.error}
              onOpenScore={activeGroup.scoreTitle ? () => handleOpenScore(activeGroup.scoreId) : undefined}
              error={history.error}
              listIdPrefix="my-practice-list"
            />
          </div>
        </div>
      ) : null}

      {/* 底部说明 */}
      <div className="shrink-0 border-t border-barline/80 bg-canvas/80 px-5 py-3 sm:px-6">
        <p className="text-[11px] leading-5 text-secondary">
          {PRACTICE_HISTORY_COPY.footer}
        </p>
      </div>

      <PracticeHistoryAudio
        audioRef={history.audioRef}
        onPlay={history.handleAudioPlay}
        onTimeUpdate={history.handleAudioTimeUpdate}
        onEnded={history.handleAudioEnded}
      />
    </Modal>
  );
};

export default MyRecordingsModal;
