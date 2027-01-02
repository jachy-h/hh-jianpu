// ============================================================
// cloudScoreConfig.ts — M 站「我的曲谱」云同步固定文案与状态配色
// ============================================================
import { cloudScoresText as cloudScoresCopy, type CloudScoreItemStatus } from '../cloudScoresConfig';
import type { CloudScoreEnableCandidate, CloudScoreSyncState } from '../services/cloudScoreSync';

export const M_CLOUD_SCORE_COPY = {
  sectionAriaLabel: '我的曲谱云同步',
  switchAriaLabel: '云同步',
  loginHint: '登录社区账号后可开启云同步，自动同步「我的曲谱」。',
  disabledHint: '开启后会自动把本机曲谱同步到社区账号云端，换设备登录并开启后可恢复。',
  confirmDescription: '开启后将把本机与云端的「我的曲谱」合并，并在之后自动同步。',
  manageEnableHint: '云同步当前已关闭，请在「我的曲谱」重新开启。',
  enabledToast: '已开启云同步',
  completedToast: '云同步已完成',
  uploadDone: '已同步到云端',
  topEntrySyncing: '云同步：正在同步',
  topEntryPending: (count: number) => `云同步：待同步 ${count} 项`,
  topEntrySynced: '云同步：已同步，点击管理',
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

/** 计算云端额度占比（0–100），未设置上限且已有数据时按满额展示。 */
export function cloudScoreQuotaPercent(used: number, limit: number): number {
  if (limit > 0) return Math.min(100, (used / limit) * 100);
  return used > 0 ? 100 : 0;
}

/** 计算未勾选、需要保留在本机的曲谱 ID。 */
export function resolveCloudScoreExcludeIds(
  candidates: readonly CloudScoreEnableCandidate[],
  selectedIds: ReadonlySet<string>,
): string[] {
  return candidates.filter(candidate => !selectedIds.has(candidate.id)).map(candidate => candidate.id);
}

/** 云同步已开启并完成过同步且健康：此时谱夹内不再展示云同步卡片。 */
export function isMCloudSyncSettled(cloud: MCloudSyncStatusInput): boolean {
  return cloud.enabled
    && cloud.lastSyncedAt !== null
    && cloud.status !== 'error'
    && !cloud.error
    && !cloud.overLimit
    && cloud.used <= cloud.limit;
}

/** 未登录、未开启或同步需要处理时，在谱夹顶部展示云同步卡片。 */
export function shouldShowMCloudSyncCard(cloud: MCloudSyncStatusInput): boolean {
  if (!cloud.accountId) return true;
  if (!cloud.enabled) return true;
  return !isMCloudSyncSettled(cloud);
}

/** 同步完成卡片隐藏后，谱夹顶栏提供持久的云同步管理入口。 */
export function shouldShowMCloudSyncTopEntry(cloud: MCloudSyncStatusInput): boolean {
  return Boolean(cloud.accountId) && isMCloudSyncSettled(cloud);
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
  if (cloud.syncing || cloud.status === 'syncing') {
    return {
      state: 'syncing',
      icon: 'sync',
      label: M_CLOUD_SCORE_COPY.topEntrySyncing,
      spinning: true,
    };
  }
  if (cloud.pendingCount > 0) {
    return {
      state: 'pending',
      icon: 'cloud_sync',
      label: M_CLOUD_SCORE_COPY.topEntryPending(cloud.pendingCount),
      spinning: false,
    };
  }
  return {
    state: 'synced',
    icon: 'cloud_done',
    label: M_CLOUD_SCORE_COPY.topEntrySynced,
    spinning: false,
  };
}

/** 开启云同步后的提示文案：同步完成后提示已完成。 */
export function getMCloudEnableToast(settled: boolean): string {
  return settled ? M_CLOUD_SCORE_COPY.completedToast : M_CLOUD_SCORE_COPY.enabledToast;
}

/** 云同步状态文案（卡片与管理抽屉共用）。 */
export function getMCloudSyncStatusText(
  cloud: Pick<CloudScoreSyncState, 'syncing' | 'error' | 'lastSyncedAt'>,
): string {
  if (cloud.syncing) return cloudScoresCopy.syncing;
  if (cloud.error) return cloudScoresCopy.statusSyncError;
  if (cloud.lastSyncedAt) {
    return cloudScoresCopy.syncedAt(cloudScoresCopy.formatTime(cloud.lastSyncedAt));
  }
  return cloudScoresCopy.syncedNever;
}
