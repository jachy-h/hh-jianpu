import React, { forwardRef } from 'react';
import { CloudCheck, CloudUpload, RefreshCw } from 'lucide-react';
import { Button } from '../ui/shadcn';
import { useCloudScoreSync } from '../../hooks/useCloudScoreSync';
import { communityConfigured } from '../../services/communityScores';
import { getCloudSyncEntry } from '../../services/cloudScoreSyncPresentation';

interface CloudScoreSyncEntryProps {
  readonly onOpenManage: () => void;
}

/** 「我的谱子」操作栏里的常驻云同步入口，仅在已开启且同步健康时显示。 */
const CloudScoreSyncEntry = forwardRef<HTMLButtonElement, CloudScoreSyncEntryProps>(function CloudScoreSyncEntry(
  { onOpenManage },
  ref,
) {
  const cloud = useCloudScoreSync();
  if (!communityConfigured) return null;
  const entry = getCloudSyncEntry(cloud);
  const Icon = entry.state === 'syncing' ? RefreshCw : entry.state === 'pending' ? CloudUpload : CloudCheck;

  return (
    <Button
      ref={ref}
      type="button"
      variant="outline"
      size="md"
      onClick={onOpenManage}
      aria-label={entry.ariaLabel}
      data-cloud-entry-state={entry.state}
      className="shrink-0 gap-1.5 px-2.5"
    >
      <Icon
        size={15}
        aria-hidden="true"
        className={`shrink-0 ${entry.spinning ? 'motion-safe:animate-spin' : ''}`}
      />
      <span className="truncate">{entry.label}</span>
    </Button>
  );
});

export default CloudScoreSyncEntry;
