import { describe, expect, it } from 'vitest';
import { cloudScoresText as copy } from '../cloudScoresConfig';
import type { CloudScoreEnablePreview, CloudScoreSyncState } from '../services/cloudScoreSync';
import {
  buildCloudPreviewView,
  cloudScoreQuotaPercent,
  filterCloudManageScores,
  getCloudEnableFeedback,
  getCloudManageFilters,
  getCloudSyncEntry,
  getCloudSyncPrimaryAction,
  getCloudSyncQuota,
  getCloudSyncStatus,
  getCloudSyncVisibility,
  hasCloudQuotaBlockedItems,
  isCloudSyncSettled,
  resolveCloudScoreExcludeIds,
  toggleCloudPreviewSelection,
} from '../services/cloudScoreSyncPresentation';

const ACCOUNT = '00000000-0000-4000-8000-0000000000a1';

function makeState(overrides: Partial<CloudScoreSyncState> = {}): CloudScoreSyncState {
  return {
    accountId: ACCOUNT,
    enabled: true,
    status: 'ready',
    syncing: false,
    limit: 50,
    defaultLimit: 50,
    used: 3,
    overLimit: false,
    lastSyncedAt: 1_700_000_000_000,
    pendingCount: 0,
    error: null,
    itemStates: {},
    ...overrides,
  };
}

function makePreview(overrides: Partial<CloudScoreEnablePreview> = {}): CloudScoreEnablePreview {
  return {
    localCount: 3,
    cloudCount: 2,
    used: 2,
    limit: 50,
    defaultLimit: 50,
    overLimit: false,
    availableSlots: 1,
    candidates: [
      { id: 'm_a', title: '曲谱甲', updatedAt: 3 },
      { id: 'm_b', title: '曲谱乙', updatedAt: 2 },
    ],
    defaultSelectedIds: ['m_a'],
    uploadCount: 2,
    downloadCount: 1,
    updateCount: 1,
    conflictCount: 1,
    cloudDeleteCount: 1,
    invalidCount: 1,
    ...overrides,
  };
}

describe('云同步共享展示模型', () => {
  it('按账号、开启、首次同步与健康状态决定卡片和入口显隐', () => {
    const guest = makeState({ accountId: null, enabled: false, status: 'guest', lastSyncedAt: null });
    expect(getCloudSyncVisibility(guest)).toEqual({ settled: false, showCard: true, showEntry: false });

    const disabled = makeState({ enabled: false, status: 'disabled' });
    expect(getCloudSyncVisibility(disabled)).toEqual({ settled: false, showCard: true, showEntry: false });

    const firstSync = makeState({ lastSyncedAt: null, syncing: true, status: 'syncing' });
    expect(getCloudSyncVisibility(firstSync)).toEqual({ settled: false, showCard: true, showEntry: false });

    const healthy = makeState();
    expect(isCloudSyncSettled(healthy)).toBe(true);
    expect(getCloudSyncVisibility(healthy)).toEqual({ settled: true, showCard: false, showEntry: true });

    const backgroundSyncing = makeState({ syncing: true, status: 'syncing', pendingCount: 2 });
    expect(getCloudSyncVisibility(backgroundSyncing)).toEqual({ settled: true, showCard: false, showEntry: true });

    expect(getCloudSyncVisibility(makeState({ status: 'error', error: copy.syncError })).showCard).toBe(true);
    expect(getCloudSyncVisibility(makeState({ used: 51, limit: 50, overLimit: true })).showCard).toBe(true);
    expect(getCloudSyncVisibility(makeState({ used: 50, limit: 50 })).showEntry).toBe(true);
  });

  it('生成统一的状态文案与主操作文案', () => {
    expect(getCloudSyncStatus(makeState({ syncing: true, status: 'syncing', lastSyncedAt: null }))).toEqual({
      kind: 'first_syncing',
      text: copy.firstSyncing,
      isError: false,
    });
    expect(getCloudSyncStatus(makeState({ syncing: true, status: 'syncing' })).text).toBe(copy.syncing);
    expect(getCloudSyncStatus(makeState({ lastSyncedAt: null })).text).toBe(copy.syncedNever);
    expect(getCloudSyncStatus(makeState())).toEqual({
      kind: 'synced',
      text: copy.syncedAt(copy.formatTime(1_700_000_000_000)),
      isError: false,
    });
    expect(getCloudSyncStatus(makeState({ status: 'error', error: copy.syncError }))).toEqual({
      kind: 'error',
      text: copy.statusSyncError,
      isError: true,
    });

    expect(getCloudSyncPrimaryAction(makeState())).toMatchObject({ kind: 'sync', label: copy.syncNow, busy: false });
    expect(getCloudSyncPrimaryAction(makeState({ syncing: true, status: 'syncing' }))).toMatchObject({
      kind: 'syncing',
      label: copy.syncingNow,
      busy: true,
    });
    expect(getCloudSyncPrimaryAction(makeState({ status: 'error', error: copy.syncError }))).toMatchObject({
      kind: 'retry',
      label: copy.retry,
      busy: false,
    });
  });

  it('计算额度进度、超额与满额状态', () => {
    expect(cloudScoreQuotaPercent(25, 50)).toBe(50);
    expect(cloudScoreQuotaPercent(3, 2)).toBe(100);
    expect(cloudScoreQuotaPercent(0, 0)).toBe(0);
    expect(cloudScoreQuotaPercent(1, 0)).toBe(100);

    expect(getCloudSyncQuota(makeState({ used: 10, limit: 50 }))).toMatchObject({
      percent: 20, overLimit: false, overCount: 0, full: false, remaining: 40,
    });
    expect(getCloudSyncQuota(makeState({ used: 50, limit: 50 }))).toMatchObject({
      overLimit: false, full: true, remaining: 0,
    });
    expect(getCloudSyncQuota(makeState({ used: 55, limit: 50, overLimit: true }))).toMatchObject({
      overLimit: true, overCount: 5, full: false,
    });
    expect(hasCloudQuotaBlockedItems(makeState({
      itemStates: { m_1: { status: 'quota', reason: null } },
    }))).toBe(true);
  });

  it('生成常驻入口的三种状态', () => {
    expect(getCloudSyncEntry(makeState({ syncing: true, status: 'syncing', pendingCount: 2 }))).toEqual({
      state: 'syncing',
      label: copy.entryLabelSyncing,
      ariaLabel: copy.entryAriaSyncing,
      spinning: true,
    });
    expect(getCloudSyncEntry(makeState({ pendingCount: 3 }))).toEqual({
      state: 'pending',
      label: copy.entryLabelPending(3),
      ariaLabel: copy.entryAriaPending(3),
      spinning: false,
    });
    expect(getCloudSyncEntry(makeState())).toEqual({
      state: 'synced',
      label: copy.entryLabelSynced,
      ariaLabel: copy.entryAriaSynced,
      spinning: false,
    });
  });

  it('开启后按真实结果返回提示文案', () => {
    expect(getCloudEnableFeedback(makeState({ status: 'error', error: copy.syncError }))).toBe(copy.enableSyncFailed);
    expect(getCloudEnableFeedback(makeState())).toBe(copy.enableCompleted);
    expect(getCloudEnableFeedback(makeState({ lastSyncedAt: null, status: 'syncing', syncing: true }))).toBe(copy.enableStarted);
  });

  it('预览指标按已选数量统计上传并限制勾选名额', () => {
    const preview = makePreview();
    const selected = new Set(['m_a']);
    const view = buildCloudPreviewView(preview, selected);
    expect(view.metrics.find(metric => metric.key === 'upload')?.count).toBe(1);
    expect(view.metrics.find(metric => metric.key === 'conflict')).toMatchObject({ count: 1, attention: true });
    expect(view.selectedCount).toBe(1);
    expect(view.unselectedCount).toBe(1);
    expect(view.slots).toBe(1);

    const atCap = toggleCloudPreviewSelection(selected, 'm_b', preview.availableSlots);
    expect([...atCap]).toEqual(['m_a']);
    const freed = toggleCloudPreviewSelection(selected, 'm_a', preview.availableSlots);
    expect([...freed]).toEqual([]);
    const next = toggleCloudPreviewSelection(freed, 'm_b', preview.availableSlots);
    expect([...next]).toEqual(['m_b']);
    expect(toggleCloudPreviewSelection(new Set(), 'm_a', 0).size).toBe(0);

    expect(resolveCloudScoreExcludeIds(preview.candidates, new Set(['m_a']))).toEqual(['m_b']);
    expect(resolveCloudScoreExcludeIds(preview.candidates, new Set(['m_a', 'm_b']))).toEqual([]);

    const selectedView = buildCloudPreviewView(preview, new Set(['m_a', 'm_b']));
    expect(selectedView.metrics.find(metric => metric.key === 'upload')?.count).toBe(2);
    expect(selectedView.unselectedCount).toBe(0);
  });

  it('管理筛选统计并过滤全部、各状态与需处理项', () => {
    const scores = [
      { id: 'm_synced', title: '已同步' },
      { id: 'm_pending', title: '待同步' },
      { id: 'm_local', title: '仅本机' },
      { id: 'm_quota', title: '超额' },
      { id: 'm_bad', title: '无法同步' },
    ];
    const itemStates = {
      m_synced: { status: 'synced' as const, reason: null },
      m_pending: { status: 'pending' as const, reason: null },
      m_local: { status: 'local_only' as const, reason: null },
      m_quota: { status: 'quota' as const, reason: null },
      m_bad: { status: 'invalid' as const, reason: '原因' },
    };
    const filters = getCloudManageFilters(scores, itemStates);
    expect(filters.map(filter => [filter.id, filter.count])).toEqual([
      ['all', 5],
      ['synced', 1],
      ['pending', 1],
      ['local_only', 1],
      ['attention', 2],
    ]);
    expect(filterCloudManageScores(scores, itemStates, 'all')).toHaveLength(5);
    expect(filterCloudManageScores(scores, itemStates, 'local_only').map(score => score.id)).toEqual(['m_local']);
    expect(filterCloudManageScores(scores, itemStates, 'attention').map(score => score.id)).toEqual(['m_quota', 'm_bad']);
    expect(getCloudManageFilters([], itemStates)).toEqual([
      { id: 'all', label: copy.manageFilter.all, count: 0 },
      { id: 'synced', label: copy.manageFilter.synced, count: 0 },
      { id: 'pending', label: copy.manageFilter.pending, count: 0 },
      { id: 'local_only', label: copy.manageFilter.local_only, count: 0 },
      { id: 'attention', label: copy.manageFilter.attention, count: 0 },
    ]);
  });
});
