/**
 * 「我的谱子」云同步的共享展示模型。
 *
 * 主站与 M 站共用同一套状态判定、入口状态、额度计算、开启预览与服务端筛选逻辑，
 * 组件只负责按各自平台的控件与样式渲染。
 */
import { cloudScoresText as copy, type CloudScoreItemStatus } from '../cloudScoresConfig';
import type {
  CloudScoreEnableCandidate,
  CloudScoreEnablePreview,
  CloudScoreItemState,
  CloudScoreSyncState,
} from './cloudScoreSync';

type CloudSyncSettledInput = Pick<
  CloudScoreSyncState,
  'enabled' | 'status' | 'used' | 'limit' | 'overLimit' | 'lastSyncedAt' | 'error'
>;

type CloudSyncVisibilityInput = CloudSyncSettledInput & Pick<CloudScoreSyncState, 'accountId'>;

export interface CloudSyncVisibility {
  readonly settled: boolean;
  readonly showCard: boolean;
  readonly showEntry: boolean;
}

export function isCloudSyncOverLimit(
  state: Pick<CloudScoreSyncState, 'overLimit' | 'used' | 'limit'>,
): boolean {
  return state.overLimit || state.used > state.limit;
}

/** 已开启、完成过同步且健康（无错误、未超额、未用满额度）。 */
export function isCloudSyncSettled(state: CloudSyncSettledInput): boolean {
  return state.enabled
    && state.lastSyncedAt !== null
    && state.status !== 'error'
    && !state.error
    && !isCloudSyncOverLimit(state);
}

/** 卡片仅在引导或需要处理时显示；健康后收起并由常驻入口接管。 */
export function getCloudSyncVisibility(state: CloudSyncVisibilityInput): CloudSyncVisibility {
  const settled = isCloudSyncSettled(state);
  const showEntry = Boolean(state.accountId) && settled;
  return {
    settled,
    showCard: !showEntry,
    showEntry,
  };
}

export type CloudSyncStatusKind =
  | 'guest'
  | 'disabled'
  | 'first_syncing'
  | 'syncing'
  | 'waiting'
  | 'synced'
  | 'error';

export interface CloudSyncStatusView {
  readonly kind: CloudSyncStatusKind;
  readonly text: string;
  readonly isError: boolean;
}

/** 当前同步状态文案，供卡片、管理面板与测试共用。 */
export function getCloudSyncStatus(
  state: Pick<CloudScoreSyncState, 'accountId' | 'enabled' | 'status' | 'syncing' | 'lastSyncedAt' | 'error'>,
): CloudSyncStatusView {
  if (!state.accountId) return { kind: 'guest', text: '', isError: false };
  if (!state.enabled) return { kind: 'disabled', text: '', isError: false };
  if (state.syncing || state.status === 'syncing') {
    if (state.lastSyncedAt === null) {
      return { kind: 'first_syncing', text: copy.firstSyncing, isError: false };
    }
    return { kind: 'syncing', text: copy.syncing, isError: false };
  }
  if (state.status === 'error' || state.error) {
    return { kind: 'error', text: copy.statusSyncError, isError: true };
  }
  if (state.lastSyncedAt !== null) {
    return {
      kind: 'synced',
      text: copy.syncedAt(copy.formatTime(state.lastSyncedAt)),
      isError: false,
    };
  }
  return { kind: 'waiting', text: copy.syncedNever, isError: false };
}

export type CloudSyncPrimaryActionKind = 'sync' | 'syncing' | 'retry';

export interface CloudSyncPrimaryAction {
  readonly kind: CloudSyncPrimaryActionKind;
  readonly label: string;
  readonly busy: boolean;
}

/** 主同步按钮文案：同步中 / 重试 / 立即同步，避免同时出现两个重复入口。 */
export function getCloudSyncPrimaryAction(
  state: Pick<CloudScoreSyncState, 'status' | 'syncing' | 'error'>,
): CloudSyncPrimaryAction {
  if (state.syncing || state.status === 'syncing') {
    return { kind: 'syncing', label: copy.syncingNow, busy: true };
  }
  if (state.status === 'error' || state.error) {
    return { kind: 'retry', label: copy.retry, busy: false };
  }
  return { kind: 'sync', label: copy.syncNow, busy: false };
}

/** 计算云端额度占比（0–100），未设置上限且已有数据时按满额展示。 */
export function cloudScoreQuotaPercent(used: number, limit: number): number {
  if (limit > 0) return Math.min(100, (used / limit) * 100);
  return used > 0 ? 100 : 0;
}

export interface CloudSyncQuota {
  readonly used: number;
  readonly limit: number;
  readonly percent: number;
  readonly overLimit: boolean;
  readonly overCount: number;
  readonly full: boolean;
  readonly remaining: number;
}

export function getCloudSyncQuota(
  state: Pick<CloudScoreSyncState, 'used' | 'limit' | 'overLimit'>,
): CloudSyncQuota {
  const overLimit = isCloudSyncOverLimit(state);
  const overCount = Math.max(0, state.used - state.limit);
  return {
    used: state.used,
    limit: state.limit,
    percent: cloudScoreQuotaPercent(state.used, state.limit),
    overLimit,
    overCount,
    full: !overLimit && state.used >= state.limit,
    remaining: Math.max(0, state.limit - state.used),
  };
}

export function hasCloudQuotaBlockedItems(
  state: Pick<CloudScoreSyncState, 'itemStates'>,
): boolean {
  return Object.values(state.itemStates).some(item => item.status === 'quota');
}

export type CloudSyncEntryKind = 'syncing' | 'pending' | 'synced';

export interface CloudSyncEntry {
  readonly state: CloudSyncEntryKind;
  readonly label: string;
  readonly ariaLabel: string;
  readonly spinning: boolean;
}

/** 健康常驻入口的图标状态与文案；图标由各平台按 state 映射。 */
export function getCloudSyncEntry(
  state: Pick<CloudScoreSyncState, 'syncing' | 'status' | 'pendingCount'>,
): CloudSyncEntry {
  if (state.syncing || state.status === 'syncing') {
    return {
      state: 'syncing',
      label: copy.entryLabelSyncing,
      ariaLabel: copy.entryAriaSyncing,
      spinning: true,
    };
  }
  if (state.pendingCount > 0) {
    return {
      state: 'pending',
      label: copy.entryLabelPending(state.pendingCount),
      ariaLabel: copy.entryAriaPending(state.pendingCount),
      spinning: false,
    };
  }
  return {
    state: 'synced',
    label: copy.entryLabelSynced,
    ariaLabel: copy.entryAriaSynced,
    spinning: false,
  };
}

/** 开启同步后的提示文案：按真实结果区分完成、首次同步失败与已开启。 */
export function getCloudEnableFeedback(
  state: CloudSyncVisibilityInput & Pick<CloudScoreSyncState, 'syncing'>,
): string {
  if (state.status === 'error' || state.error) return copy.enableSyncFailed;
  if (isCloudSyncSettled(state)) return copy.enableCompleted;
  return copy.enableStarted;
}

export interface CloudPreviewMetric {
  readonly key: 'upload' | 'download' | 'update' | 'conflict';
  readonly label: string;
  readonly count: number;
  readonly attention: boolean;
}

export interface CloudPreviewView {
  readonly metrics: readonly CloudPreviewMetric[];
  readonly selectedCount: number;
  readonly unselectedCount: number;
  readonly slots: number;
}

export function getSelectedCloudCandidateCount(
  candidates: readonly CloudScoreEnableCandidate[],
  selectedIds: ReadonlySet<string>,
): number {
  return candidates.filter(candidate => selectedIds.has(candidate.id)).length;
}

/** 勾选上传候选；达到可用名额上限后不再增加，取消勾选可释放名额。 */
export function toggleCloudPreviewSelection(
  selectedIds: ReadonlySet<string>,
  id: string,
  slots: number,
): ReadonlySet<string> {
  if (selectedIds.has(id)) {
    const next = new Set(selectedIds);
    next.delete(id);
    return next;
  }
  if (slots <= 0 || selectedIds.size >= slots) return selectedIds;
  const next = new Set(selectedIds);
  next.add(id);
  return next;
}

/** 计算未勾选、需要保留在本机的曲谱 ID。 */
export function resolveCloudScoreExcludeIds(
  candidates: readonly CloudScoreEnableCandidate[],
  selectedIds: ReadonlySet<string>,
): string[] {
  return candidates.filter(candidate => !selectedIds.has(candidate.id)).map(candidate => candidate.id);
}

export function buildCloudPreviewView(
  preview: CloudScoreEnablePreview,
  selectedIds: ReadonlySet<string>,
): CloudPreviewView {
  const selectedCount = getSelectedCloudCandidateCount(preview.candidates, selectedIds);
  return {
    metrics: [
      {
        key: 'upload',
        label: copy.previewUploadLabel,
        count: selectedCount,
        attention: false,
      },
      {
        key: 'download',
        label: copy.previewDownloadLabel,
        count: preview.downloadCount,
        attention: false,
      },
      {
        key: 'update',
        label: copy.previewUpdateLabel,
        count: preview.updateCount,
        attention: false,
      },
      {
        key: 'conflict',
        label: copy.previewConflictLabel,
        count: preview.conflictCount,
        attention: preview.conflictCount > 0,
      },
    ],
    selectedCount,
    unselectedCount: preview.candidates.length - selectedCount,
    slots: preview.availableSlots,
  };
}

export type CloudManageFilterId = 'all' | 'synced' | 'pending' | 'local_only' | 'attention';

export interface CloudManageFilter {
  readonly id: CloudManageFilterId;
  readonly label: string;
  readonly count: number;
}

const CLOUD_MANAGE_FILTER_ORDER: readonly CloudManageFilterId[] = [
  'all',
  'synced',
  'pending',
  'local_only',
  'attention',
];

export function getCloudManageItemState(
  itemStates: Readonly<Record<string, CloudScoreItemState>>,
  scoreId: string,
): CloudScoreItemState {
  return itemStates[scoreId] ?? { status: 'pending', reason: null };
}

function isAttentionStatus(status: CloudScoreItemStatus): boolean {
  return status === 'quota' || status === 'invalid';
}

export function getCloudManageFilters<T extends { readonly id: string }>(
  scores: readonly T[],
  itemStates: Readonly<Record<string, CloudScoreItemState>>,
): readonly CloudManageFilter[] {
  const counts: Record<CloudManageFilterId, number> = {
    all: scores.length,
    synced: 0,
    pending: 0,
    local_only: 0,
    attention: 0,
  };
  for (const score of scores) {
    const { status } = getCloudManageItemState(itemStates, score.id);
    if (status === 'synced') counts.synced += 1;
    else if (status === 'pending') counts.pending += 1;
    else if (status === 'local_only') counts.local_only += 1;
    else if (isAttentionStatus(status)) counts.attention += 1;
  }
  return CLOUD_MANAGE_FILTER_ORDER.map(id => ({
    id,
    label: copy.manageFilter[id],
    count: counts[id],
  }));
}

export function filterCloudManageScores<T extends { readonly id: string }>(
  scores: readonly T[],
  itemStates: Readonly<Record<string, CloudScoreItemState>>,
  filter: CloudManageFilterId,
): readonly T[] {
  if (filter === 'all') return scores;
  return scores.filter((score) => {
    const { status } = getCloudManageItemState(itemStates, score.id);
    if (filter === 'attention') return isAttentionStatus(status);
    return status === filter;
  });
}
