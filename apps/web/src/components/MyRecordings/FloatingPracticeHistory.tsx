import { Button } from '../ui/shadcn';
import React, { useEffect, useMemo, useState } from 'react';
import { ChevronDown, Headphones } from 'lucide-react';
import Tooltip from '../ui/Tooltip';
import { PRACTICE_HISTORY_COPY, PRACTICE_HISTORY_TEXT } from '../../practiceHistoryConfig';
import { getDerivedPractice } from '../../services/practiceSessions';
import { resolveScoreAlias } from '../../services/scoreAliases';
import { trackProductFeature } from '../../services/productAnalytics';
import { useStore } from '../../store/useStore';
import { usePracticeHistory } from './usePracticeHistory';
import PracticeScoreHistoryView from './PracticeScoreHistoryView';
import PracticeHistoryAudio from './PracticeHistoryAudio';
import './FloatingPracticeHistory.css';

const COLLAPSED_STORAGE_KEY = 'hh-jianpu:floating-practice-history-collapsed';

function readCollapsedPreference(): boolean {
  try {
    return window.localStorage.getItem(COLLAPSED_STORAGE_KEY) === '1';
  } catch {
    return false;
  }
}

function saveCollapsedPreference(collapsed: boolean): void {
  try {
    window.localStorage.setItem(COLLAPSED_STORAGE_KEY, collapsed ? '1' : '0');
  } catch {
    // 偏好不可用时仍允许正常折叠 / 展开。
  }
}

interface FloatingPracticeHistoryProps {
  /** 当前播放页曲谱 ID；未保存的新草稿没有历史记录。 */
  readonly scoreId: string | null;
}

/** 播放页右侧悬浮的当前曲谱练习记录面板，可折叠并记住本机展开状态。 */
const FloatingPracticeHistory: React.FC<FloatingPracticeHistoryProps> = ({ scoreId }) => {
  const myScores = useStore(state => state.myScores);
  const [collapsed, setCollapsed] = useState(readCollapsedPreference);
  const [expanded, setExpanded] = useState(false);

  const history = usePracticeHistory({ active: true, scoreId, myScores });
  const { groups, scoreTitles, loading, error, practiceSnapshot, timelineSummary } = history;
  const canonicalScoreId = scoreId ? resolveScoreAlias(scoreId) : null;
  const group = groups[0] ?? null;
  const items = group?.items ?? [];
  const scoreExists = canonicalScoreId ? scoreTitles.has(canonicalScoreId) : false;
  const scoreTitle = canonicalScoreId ? scoreTitles.get(canonicalScoreId) : undefined;

  const practice = useMemo(() => {
    if (!canonicalScoreId || !scoreExists) return { practiceCount: 0, lastPracticedAt: 0 };
    return getDerivedPractice(canonicalScoreId, practiceSnapshot);
  }, [canonicalScoreId, scoreExists, practiceSnapshot]);

  useEffect(() => {
    saveCollapsedPreference(collapsed);
  }, [collapsed]);

  useEffect(() => {
    setExpanded(false);
  }, [scoreId]);

  useEffect(() => {
    if (!collapsed) trackProductFeature('practice_history');
  }, [collapsed]);

  const itemCount = timelineSummary.totalCount;

  return (
    <>
      <aside
        className={`floating-practice-history${collapsed ? ' is-collapsed' : ''}`}
        aria-label={PRACTICE_HISTORY_COPY.panelAriaLabel}
        data-collapsed={collapsed || undefined}
      >
        <div className="floating-practice-history-head">
          <span aria-hidden="true" className="floating-practice-history-icon">
            <Headphones size={15} />
          </span>
          <h2 className="floating-practice-history-title">{PRACTICE_HISTORY_COPY.panelTitle}</h2>
          {!loading && itemCount > 0 && (
            <span className="floating-practice-history-count">{PRACTICE_HISTORY_TEXT.panelCount(itemCount)}</span>
          )}
          <Tooltip content={collapsed ? PRACTICE_HISTORY_COPY.panelExpand : PRACTICE_HISTORY_COPY.panelCollapse} placement="left">
            <Button
              variant="unstyled"
              size={null}
              type="button"
              className="floating-practice-history-toggle"
              aria-expanded={!collapsed}
              aria-controls="floating-practice-history-body"
              aria-label={collapsed ? PRACTICE_HISTORY_COPY.panelExpand : PRACTICE_HISTORY_COPY.panelCollapse}
              onClick={() => setCollapsed(value => !value)}
            >
              <span>{collapsed ? '展开' : '折叠'}</span>
              <ChevronDown
                size={14}
                aria-hidden="true"
                className={`transition-transform duration-[var(--hh-panel-duration)] ${collapsed ? '' : 'rotate-180'}`}
              />
            </Button>
          </Tooltip>
        </div>

        {!collapsed && (
          <div id="floating-practice-history-body" className="floating-practice-history-body hh-panel-enter">
            {loading ? (
              <div className="floating-practice-history-state" role="status" aria-label={PRACTICE_HISTORY_COPY.loadingLabel}>
                <div className="grid grid-cols-2 gap-2">
                  {[0, 1, 2, 3].map(index => (
                    <div key={index} className="h-14 animate-pulse rounded-xl bg-canvas" />
                  ))}
                </div>
                <div className="h-36 animate-pulse rounded-xl bg-canvas" />
                <div className="space-y-2">
                  {[0, 1, 2].map(index => (
                    <div key={index} className="h-11 animate-pulse rounded-xl bg-canvas" />
                  ))}
                </div>
              </div>
            ) : error && !group ? (
              <div className="floating-practice-history-state items-center text-center" role="alert">
                <p className="text-sm font-medium text-ink">{PRACTICE_HISTORY_COPY.loadErrorTitle}</p>
                <p className="max-w-xs text-xs leading-5 text-secondary">{error}</p>
                <Button
                  variant="outline"
                  size="sm"
                  type="button"
                  onClick={() => void history.reload()}
                >
                  {PRACTICE_HISTORY_COPY.panelRetry}
                </Button>
              </div>
            ) : items.length === 0 ? (
              <div className="floating-practice-history-state items-center text-center">
                <span className="grid h-12 w-12 place-items-center rounded-full bg-selection text-highlight">
                  <Headphones size={20} aria-hidden="true" />
                </span>
                <p className="text-sm font-medium text-ink">{PRACTICE_HISTORY_COPY.emptyTitle}</p>
                <p className="max-w-xs text-xs leading-5 text-secondary">
                  {PRACTICE_HISTORY_COPY.emptyDetail}
                </p>
              </div>
            ) : (
              <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-3 py-3">
                <PracticeScoreHistoryView
                  scoreId={group?.scoreId ?? canonicalScoreId ?? 'current-score'}
                  scoreTitle={scoreTitle}
                  scoreExists={scoreExists}
                  items={items}
                  practice={practice}
                  expanded={expanded}
                  onToggleExpanded={() => setExpanded(value => !value)}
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
                  showTitle={false}
                  compact
                  error={history.error}
                  listIdPrefix="floating-practice-list"
                />
              </div>
            )}
          </div>
        )}
      </aside>

      <PracticeHistoryAudio
        audioRef={history.audioRef}
        onPlay={history.handleAudioPlay}
        onTimeUpdate={history.handleAudioTimeUpdate}
        onEnded={history.handleAudioEnded}
      />
    </>
  );
};

export default FloatingPracticeHistory;
