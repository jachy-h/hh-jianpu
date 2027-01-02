// ============================================================
// cloudScoreConfig.ts — M 站「我的曲谱」云同步固定文案与状态配色
// ============================================================
import type { CloudScoreItemStatus } from '../cloudScoresConfig';
import type { CloudScoreEnableCandidate } from '../services/cloudScoreSync';

export const M_CLOUD_SCORE_COPY = {
  sectionAriaLabel: '我的曲谱云同步',
  switchAriaLabel: '云同步',
  loginHint: '登录社区账号后可开启云同步，自动同步「我的曲谱」。',
  disabledHint: '开启后会自动把本机曲谱同步到社区账号云端，换设备登录并开启后可恢复。',
  confirmDescription: '开启后将把本机与云端的「我的曲谱」合并，并在之后自动同步。',
  manageEnableHint: '云同步当前已关闭，请在「我的曲谱」重新开启。',
  enabledToast: '已开启云同步',
  uploadDone: '已同步到云端',
} as const;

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
