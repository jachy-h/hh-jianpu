import React from 'react';
import type { CommunityPracticeSharing } from '../../services/communityScores';
import type { LocalPracticeSharingSummary } from '../../services/practiceSharing';
import {
  communityText as copy,
  formatLastPracticed,
  formatPracticeSharingStats,
} from '../../communityScoresConfig';
import ButtonTip from '../ui/ButtonTip';
import Tooltip from '../ui/Tooltip';

interface CommunityPracticeSharingSectionProps {
  readonly sharing: CommunityPracticeSharing | null;
  readonly localSummary: LocalPracticeSharingSummary;
  readonly loading: boolean;
  readonly busy: boolean;
  readonly error: string;
  readonly message: string;
  readonly onToggle: (enabled: boolean) => void;
  readonly onRetry: () => void;
}

/** 已登录社区账号的练习数据分享选择框、本设备预览与账号聚合预览。 */
const CommunityPracticeSharingSection: React.FC<CommunityPracticeSharingSectionProps> = ({
  sharing, localSummary, loading, busy, error, message, onToggle, onRetry,
}) => (
  <section aria-label={copy.sharePracticeTitle} className="space-y-2 border-t border-divider pt-4">
    {loading && <p role="status" className="text-sm text-secondary">{copy.loadingPracticeSharing}</p>}
    {!loading && !sharing && error && (
      <div className="flex flex-wrap items-center gap-2">
        <p role="alert" className="text-sm text-error">{error}</p>
        <ButtonTip type="button" size="sm" tipContent={copy.retry} onClick={onRetry}>{copy.retry}</ButtonTip>
      </div>
    )}
    {!loading && sharing && (
      <>
        <label className="flex items-start gap-2 text-sm">
          <input
            type="checkbox"
            className="mt-0.5 h-4 w-4 shrink-0 accent-link"
            checked={sharing.enabled}
            disabled={busy}
            onChange={event => onToggle(event.currentTarget.checked)}
          />
          <Tooltip content={copy.sharePracticeNotice} placement="top" interactive>
            <span className="cursor-help font-semibold underline decoration-dotted underline-offset-2">{copy.sharePracticeToggle}</span>
          </Tooltip>
        </label>
        <div className="space-y-1 rounded-lg border border-divider bg-canvas px-3 py-2 text-xs text-secondary">
          <p className="font-medium text-ink">{copy.localSharePreviewTitle}</p>
          <p>{formatPracticeSharingStats(localSummary)}</p>
          {sharing.enabled && !busy && (
            <>
              <p className="pt-1 font-medium text-ink">{copy.accountSharePreviewTitle}</p>
              <p>{formatPracticeSharingStats(sharing)}</p>
              <p>{copy.lastPracticedLabel}：{formatLastPracticed(sharing.last_practiced_at)}</p>
            </>
          )}
        </div>
        {busy && <p role="status" className="text-xs text-secondary">{copy.savingPracticeSharing}</p>}
      </>
    )}
    {!loading && sharing && error && <p role="alert" className="text-sm text-error">{error}</p>}
    {!loading && message && <p role="status" className="text-xs text-secondary">{message}</p>}
  </section>
);

export default CommunityPracticeSharingSection;
