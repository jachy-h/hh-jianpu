import React from 'react';
import type { MyCommunityScoreSummary } from '../../services/communityScores';
import type { MyScore } from '../../services/myScores';
import { communityText as copy } from '../../communityScoresConfig';
import { Badge, Button } from '../ui/shadcn';

interface CommunityMyScoresSummaryProps {
  readonly localScores: readonly MyScore[];
  readonly items: readonly MyCommunityScoreSummary[];
  readonly loading: boolean;
  readonly error: string;
  readonly onRetry: () => void;
}

interface SummaryStat {
  readonly key: string;
  readonly label: string;
  readonly value: string;
  readonly unit: string;
}

/** 个人中心「我的谱子」：仅展示曲谱统计、分享状态与云同步状态。 */
const CommunityMyScoresSummary: React.FC<CommunityMyScoresSummaryProps> = ({
  localScores, items, loading, error, onRetry,
}) => {
  const localCount = localScores.length;
  const sharedIds = new Set<string>();
  let cloudSyncedCount = 0;
  let practiceTotal = 0;
  for (const score of localScores) {
    const link = score.community;
    if (link?.role === 'owner') sharedIds.add(link.scoreId);
    if (link?.role === 'subscriber') cloudSyncedCount += 1;
    if (typeof score.practiceCount === 'number' && Number.isFinite(score.practiceCount) && score.practiceCount > 0) {
      practiceTotal += Math.floor(score.practiceCount);
    }
  }
  for (const item of items) sharedIds.add(item.id);
  const sharedCount = sharedIds.size;
  const stats: readonly SummaryStat[] = [
    { key: 'local', label: copy.myScoresStatLocal, value: String(localCount), unit: copy.myScoresUnitScore },
    { key: 'shared', label: copy.myScoresStatShared, value: String(sharedCount), unit: copy.myScoresUnitScore },
    { key: 'cloud', label: copy.myScoresStatCloudSynced, value: String(cloudSyncedCount), unit: copy.myScoresUnitScore },
    { key: 'practice', label: copy.myScoresStatPractice, value: String(practiceTotal), unit: copy.myScoresUnitTimes },
  ];

  return (
    <section
      aria-label={copy.myScoresTitle}
      className="space-y-4 rounded-lg border border-divider bg-paper p-4 shadow-[var(--ui-shadow-panel)]"
    >
      <p className="text-xs leading-5 text-secondary">{copy.myScoresManageHint}</p>
      {!loading && error && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-error/30 bg-error-soft px-3 py-2.5">
          <p role="alert" className="text-sm text-error">{error}</p>
          <Button type="button" variant="outline" size="sm" onClick={onRetry}>{copy.retry}</Button>
        </div>
      )}
      <dl className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {stats.map(stat => (
          <div key={stat.key} className="rounded-md border border-divider bg-canvas/60 px-3 py-2.5">
            <dt className="text-xs text-secondary">{stat.label}</dt>
            <dd className="mt-1 flex items-baseline gap-1 text-lg font-semibold tabular-nums text-ink">
              {stat.value}
              <span className="text-xs font-normal text-secondary">{stat.unit}</span>
            </dd>
          </div>
        ))}
      </dl>
      <div className="grid gap-3 sm:grid-cols-2">
        <div className="rounded-md border border-divider bg-canvas/60 p-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-sm font-medium text-ink">
              {sharedCount > 0 ? copy.myScoresShareStatusActive(sharedCount) : copy.myScoresShareStatusEmpty}
            </p>
            <Badge className="border-link/20 bg-selection px-1.5 py-0.5 text-xs tabular-nums text-link">
              {sharedCount} {copy.myScoresUnitScore}
            </Badge>
          </div>
          <p className="mt-0.5 text-xs leading-5 text-secondary">{copy.myScoresShareStatusHint}</p>
        </div>
        <div className="relative rounded-md border border-divider bg-canvas/60 p-3">
          <span className="pointer-events-none absolute -left-2 -top-2 -rotate-6 rounded-sm border border-warning/40 bg-warning-soft px-1.5 py-0.5 text-[10px] font-semibold leading-none tracking-wide text-warning shadow-[var(--ui-shadow-panel)]">
            {copy.myScoresBetaLabel}
          </span>
          <div className="flex flex-wrap items-center justify-between gap-2">
            {loading ? (
              <p role="status" className="text-sm font-medium text-ink">{copy.myScoresCommunityLoading}</p>
            ) : error ? (
              <p role="alert" className="text-sm font-medium text-error">{copy.myScoresSyncStatusError}</p>
            ) : (
              <p className="text-sm font-medium text-ink">
                {cloudSyncedCount > 0 ? copy.myScoresSyncStatusActive(cloudSyncedCount) : copy.myScoresSyncStatusEmpty}
              </p>
            )}
            {!loading && !error && (
              <Badge className="border-success/30 bg-success-soft px-1.5 py-0.5 text-xs tabular-nums text-success">
                {cloudSyncedCount} {copy.myScoresUnitScore}
              </Badge>
            )}
          </div>
          <p className="mt-0.5 text-xs leading-5 text-secondary">{copy.myScoresSyncStatusHint}</p>
        </div>
      </div>
    </section>
  );
};

export default CommunityMyScoresSummary;
