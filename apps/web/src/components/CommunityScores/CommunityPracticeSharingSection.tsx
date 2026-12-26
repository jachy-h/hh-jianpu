import LoadingState from '../ui/LoadingState';
import React from 'react';
import type { CommunityPracticeSharing } from '../../services/communityScores';
import type { LocalPracticeSharingSummary } from '../../services/practiceSharing';
import {
  communityText as copy,
  formatLastPracticed,
  formatPracticeSharingStats,
} from '../../communityScoresConfig';
import ButtonTip from '../ui/ButtonTip';

interface CommunityPracticeSharingSectionProps {
  readonly sharing: CommunityPracticeSharing | null;
  readonly localSummary: LocalPracticeSharingSummary;
  readonly loading: boolean;
  readonly error: string;
  readonly onRetry: () => void;
}

/** 已登录社区账号的本设备预览与账号聚合预览。 */
const CommunityPracticeSharingSection: React.FC<CommunityPracticeSharingSectionProps> = ({
  sharing, localSummary, loading, error, onRetry,
}) => (
  <section aria-label={copy.accountSharePreviewTitle} className="space-y-2 border-t border-divider pt-4">
    {loading && <LoadingState compact label={copy.loadingPracticeSharing} />}
    {!loading && !sharing && error && (
      <div className="flex flex-wrap items-center gap-2">
        <p role="alert" className="text-sm text-error">{error}</p>
        <ButtonTip type="button" size="sm" tipContent={copy.retry} onClick={onRetry}>{copy.retry}</ButtonTip>
      </div>
    )}
    {!loading && sharing && (
      <div className="space-y-1 rounded-lg border border-divider bg-canvas px-3 py-2 text-xs text-secondary">
        <p className="font-medium text-ink">{copy.localSharePreviewTitle}</p>
        <p>{formatPracticeSharingStats(localSummary)}</p>
        {sharing.enabled && (
          <>
            <p className="pt-1 font-medium text-ink">{copy.accountSharePreviewTitle}</p>
            <p>{formatPracticeSharingStats(sharing)}</p>
            <p>{copy.lastPracticedLabel}：{formatLastPracticed(sharing.last_practiced_at)}</p>
          </>
        )}
      </div>
    )}
    {!loading && sharing && error && <p role="alert" className="text-sm text-error">{error}</p>}
  </section>
);

export default CommunityPracticeSharingSection;
