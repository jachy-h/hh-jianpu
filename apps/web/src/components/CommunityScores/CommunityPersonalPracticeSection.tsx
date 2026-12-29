import LoadingState from '../ui/LoadingState';
import React from 'react';
import type { PersonalPracticeState } from '../../services/practicePersonal';
import {
  communityText as copy,
  formatPersonalPracticeConflictNotice,
  formatPersonalPracticeLastSynced,
  formatPersonalPracticeMergeSummary,
  formatPersonalPracticePending,
} from '../../communityScoresConfig';
import ButtonTip from '../ui/ButtonTip';

interface CommunityPersonalPracticeSectionProps {
  readonly state: PersonalPracticeState;
  readonly onRetry: () => void;
  readonly onOpenMerge: () => void;
}

/** 已登录社区账号的个人练习记录同步状态与历史合并入口。 */
const CommunityPersonalPracticeSection: React.FC<CommunityPersonalPracticeSectionProps> = ({
  state, onRetry, onOpenMerge,
}) => (
  <section aria-label={copy.personalPracticeTitle} className="space-y-2 border-t border-divider pt-4">
    <h3 className="text-sm font-semibold">{copy.personalPracticeTitle}</h3>
    <p className="text-xs leading-5 text-secondary">{copy.personalPracticeScopeNotice}</p>
    {state.status === 'loading' && (
      <LoadingState compact label={copy.personalPracticeLoading} />
    )}
    {state.status === 'ready' && state.syncing && (
      <p role="status" className="text-xs text-secondary">{copy.personalPracticeSyncing}</p>
    )}
    {state.status === 'error' && (
      <div className="flex flex-wrap items-center gap-2">
        <p role="alert" className="text-xs text-error">{state.error || copy.personalPracticeSyncError}</p>
        <ButtonTip type="button" size="sm" tipContent={copy.personalPracticeRetry} onClick={onRetry}>
          {copy.personalPracticeRetry}
        </ButtonTip>
      </div>
    )}
    <div className="space-y-1 rounded-lg border border-divider bg-canvas px-3 py-2 text-xs text-secondary">
      <p>{copy.personalPracticeLastSyncedLabel}：{formatPersonalPracticeLastSynced(state.lastSyncedAt)}</p>
      <p>{copy.personalPracticePendingLabel}：{formatPersonalPracticePending(state.pendingCount)}</p>
      {state.conflictCount > 0 && (
        <p role="status" className="text-warning">{formatPersonalPracticeConflictNotice(state.conflictCount)}</p>
      )}
      {state.mergePreview && (
        <div className="space-y-1 border-t border-divider pt-2">
          <p className="text-ink">
            {formatPersonalPracticeMergeSummary(
              state.mergePreview.startDate,
              state.mergePreview.endDate,
              state.mergePreview.activeDays,
              state.mergePreview.totalCount,
            )}
          </p>
          <ButtonTip
            type="button"
            size="sm"
            variant="secondary"
            tipContent={copy.mergeDialogOpen}
            onClick={onOpenMerge}
          >
            {copy.personalPracticeMergeEntry}
          </ButtonTip>
        </div>
      )}
    </div>
  </section>
);

export default CommunityPersonalPracticeSection;
