// ============================================================
// cloudScoreConfig.ts — M 站「我的曲谱」云同步固定文案与状态配色
// ============================================================
import { cloudScoresText as cloudScoresCopy, type CloudScoreItemStatus } from '../cloudScoresConfig';
import type { CloudScoreSyncState } from '../services/cloudScoreSync';
import {
  cloudScoreQuotaPercent,
  getCloudSyncEntry,
  getCloudSyncStatus,
  getCloudSyncVisibility,
  isCloudSyncSettled,
  resolveCloudScoreExcludeIds,
} from '../services/cloudScoreSyncPresentation';

export { cloudScoreQuotaPercent, resolveCloudScoreExcludeIds };

export const M_CLOUD_SCORE_COPY = {
  sectionAriaLabel: cloudScoresCopy.sectionAriaLabel,
  switchAriaLabel: cloudScoresCopy.sectionAriaLabel,
  loginHint: cloudScoresCopy.loginHint,
  disabledHint: cloudScoresCopy.disabledHint,
  confirmDescription: cloudScoresCopy.confirmDescription,
  manageEnableHint: cloudScoresCopy.manageEnableHint,
  enabledToast: cloudScoresCopy.enableStarted,
  completedToast: cloudScoresCopy.enableCompleted,
  uploadDone: cloudScoresCopy.manageUploadDone,
  topEntrySyncing: cloudScoresCopy.entryAriaSyncing,
  topEntryPending: cloudScoresCopy.entryAriaPending,
  topEntrySynced: cloudScoresCopy.entryAriaSynced,
} as const;

type MCloudSyncStatusInput = Pick<
  CloudScoreSyncState,
  'accountId' | 'enabled' | 'status' | 'used' | 'limit' | 'overLimit' | 'lastSyncedAt' | 'error'
>;

export const M_CLOUD_SCORE_STATUS_TONE: Record<
  CloudScoreItemStatus,
  'default' | 'warm' | 'mint' | 'blue' | 'error'
> = {
  synced: 'mint',
  pending: 'blue',
  local_only: 'default',
  quota: 'warm',
  invalid: 'error',
};

/** 云同步已开启并完成过同步且健康：此时谱夹内不再展示云同步卡片。 */
export function isMCloudSyncSettled(cloud: MCloudSyncStatusInput): boolean {
  return isCloudSyncSettled(cloud);
}

/** 未登录、未开启或同步需要处理时，在谱夹顶部展示云同步卡片。 */
export function shouldShowMCloudSyncCard(cloud: MCloudSyncStatusInput): boolean {
  return getCloudSyncVisibility(cloud).showCard;
}

/** 同步完成卡片隐藏后，谱夹顶栏提供持久的云同步管理入口。 */
export function shouldShowMCloudSyncTopEntry(cloud: MCloudSyncStatusInput): boolean {
  return getCloudSyncVisibility(cloud).showEntry;
}

export type MCloudTopEntryState = 'syncing' | 'pending' | 'synced';

export interface MCloudTopEntry {
  readonly state: MCloudTopEntryState;
  readonly icon: string;
  readonly label: string;
  readonly spinning: boolean;
}

/** 顶栏云同步入口的图标与无障碍文案。 */
export function getMCloudTopEntry(
  cloud: Pick<CloudScoreSyncState, 'syncing' | 'status' | 'pendingCount'>,
): MCloudTopEntry {
  const entry = getCloudSyncEntry(cloud);
  const icon = entry.state === 'syncing' ? 'sync' : entry.state === 'pending' ? 'cloud_sync' : 'cloud_done';
  return {
    state: entry.state,
    icon,
    label: entry.ariaLabel,
    spinning: entry.spinning,
  };
}

/** 开启云同步后的提示文案：同步完成后提示已完成。 */
export function getMCloudEnableToast(settled: boolean): string {
  return settled ? M_CLOUD_SCORE_COPY.completedToast : M_CLOUD_SCORE_COPY.enabledToast;
}

/** 云同步状态文案（卡片与管理抽屉共用）。 */
export function getMCloudSyncStatusText(
  cloud: Pick<CloudScoreSyncState, 'accountId' | 'enabled' | 'status' | 'syncing' | 'lastSyncedAt' | 'error'>,
): string {
  return getCloudSyncStatus(cloud).text;
}
