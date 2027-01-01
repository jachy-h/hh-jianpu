import React from 'react';
import type { PersonalPracticeState } from '../../services/practicePersonal';
import {
  communityText as copy,
  formatPersonalPracticeConflictNotice,
  formatPersonalPracticeLastSynced,
  formatPersonalPracticeMergeSummary,
  formatPersonalPracticePending,
} from '../../communityScoresConfig';
import { Button } from '../ui/shadcn';
import Tooltip from '../ui/Tooltip';

interface CommunityPracticeSyncStatusProps {
  readonly state: PersonalPracticeState;
  readonly onRetry: () => void;
  readonly onOpenMerge: () => void;
}

interface SyncStatusInfo {
  readonly label: string;
  readonly pillClass: string;
  readonly dotClass: string;
}

function syncStatusInfo(state: PersonalPracticeState): SyncStatusInfo {
  if (state.status === 'loading') {
    return {
      label: copy.personalPracticeLoading,
      pillClass: 'bg-selection text-link',
      dotClass: 'bg-link',
    };
  }
  if (state.status === 'error') {
    return {
      label: copy.syncStatusError,
      pillClass: 'bg-error-soft text-error',
      dotClass: 'bg-error',
    };
  }
  if (state.syncing) {
    return {
      label: copy.syncStatusSyncing,
      pillClass: 'bg-selection text-link',
      dotClass: 'bg-link',
    };
  }
  if (state.lastSyncedAt !== null) {
    return {
      label: copy.personalPracticeSynced,
      pillClass: 'bg-success-soft text-success',
      dotClass: 'bg-success',
    };
  }
  return {
    label: copy.syncStatusIdle,
    pillClass: 'bg-canvas text-secondary',
    dotClass: 'bg-secondary',
  };
}

const ChevronDownIcon: React.FC = () => (
  <svg className="h-3 w-3 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
    <path strokeLinecap="round" strokeLinejoin="round" d="m6 9 6 6 6-6" />
  </svg>
);

/** 同步状态 popover 内容：最近同步、待上传、冲突 / 合并与同步范围说明。 */
export const CommunityPracticeSyncStatusContent: React.FC<CommunityPracticeSyncStatusProps> = ({
  state, onRetry, onOpenMerge,
}) => {
  const status = syncStatusInfo(state);
  const ready = state.status === 'ready';
  return (
    <div className="max-h-[min(32rem,70vh)] overflow-y-auto p-4 text-left">
      <div className="flex items-center justify-between gap-3">
        <p className="text-sm font-semibold text-ink">{copy.syncStatusTitle}</p>
        <span className={`inline-flex items-center gap-1.5 rounded-full px-2 py-0.5 text-xs font-medium ${status.pillClass}`}>
          <span aria-hidden="true" className={`h-1.5 w-1.5 rounded-full ${status.dotClass}`} />
          {status.label}
        </span>
      </div>
      {state.status === 'loading' && (
        <p role="status" className="mt-3 text-xs text-secondary">{copy.personalPracticeLoading}</p>
      )}
      {ready && state.syncing && (
        <p role="status" className="mt-3 text-xs text-secondary">{copy.personalPracticeSyncing}</p>
      )}
      {state.status === 'error' && (
        <div className="mt-3 space-y-2 rounded-md border border-error/30 bg-error-soft px-3 py-2">
          <p role="alert" className="text-xs leading-5 text-error">
            {state.error || copy.personalPracticeSyncError}
          </p>
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="min-h-7 px-2 py-0.5 text-xs"
            onClick={onRetry}
          >
            {copy.personalPracticeRetry}
          </Button>
        </div>
      )}
      <dl className="mt-3 grid grid-cols-2 gap-3">
        <div className="space-y-0.5">
          <dt className="text-xs text-secondary">{copy.personalPracticeLastSyncedLabel}</dt>
          <dd className="text-sm font-medium text-ink">{formatPersonalPracticeLastSynced(state.lastSyncedAt)}</dd>
        </div>
        <div className="space-y-0.5">
          <dt className="text-xs text-secondary">{copy.personalPracticePendingLabel}</dt>
          <dd className="text-sm font-medium tabular-nums text-ink">{formatPersonalPracticePending(state.pendingCount)}</dd>
        </div>
      </dl>
      {state.conflictCount > 0 && (
        <p role="status" className="mt-3 rounded-md bg-warning-soft px-3 py-2 text-xs leading-5 text-warning">
          {formatPersonalPracticeConflictNotice(state.conflictCount)}
        </p>
      )}
      {state.mergePreview && (
        <div className="mt-3 space-y-2 rounded-md border border-link/20 bg-selection/70 px-3 py-3">
          <p className="text-xs leading-5 text-ink">
            {formatPersonalPracticeMergeSummary(
              state.mergePreview.startDate,
              state.mergePreview.endDate,
              state.mergePreview.activeDays,
              state.mergePreview.totalCount,
            )}
          </p>
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="min-h-7 px-2 py-0.5 text-xs"
            onClick={onOpenMerge}
          >
            {copy.personalPracticeMergeEntry}
          </Button>
        </div>
      )}
      <div className="mt-3 border-t border-divider pt-3">
        <p className="text-xs font-medium text-ink">{copy.practiceScopeSummary}</p>
        <p className="mt-1 text-xs leading-5 text-secondary">{copy.personalPracticeScopeNotice}</p>
      </div>
    </div>
  );
};

/** 练习记录标题右侧的同步状态按钮，点击打开同步详情 popover。 */
const CommunityPracticeSyncStatus: React.FC<CommunityPracticeSyncStatusProps> = (props) => {
  const status = syncStatusInfo(props.state);
  return (
    <Tooltip
      content={<CommunityPracticeSyncStatusContent {...props} />}
      placement="bottom"
      trigger="click"
      interactive
      tone="light"
      className="sync-status-popover"
    >
      <Button
        type="button"
        variant="ghost"
        size="sm"
        aria-label={`${copy.syncStatusTitle}：${status.label}`}
        className={`inline-flex min-h-7 items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-medium ${status.pillClass}`}
      >
        <span aria-hidden="true" className={`h-1.5 w-1.5 rounded-full ${status.dotClass}`} />
        {status.label}
        <ChevronDownIcon />
      </Button>
    </Tooltip>
  );
};

export default CommunityPracticeSyncStatus;
