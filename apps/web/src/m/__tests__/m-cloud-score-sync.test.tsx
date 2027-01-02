import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { cloudScoresText as copy } from '../../cloudScoresConfig';
import type { CloudScoreEnablePreview, CloudScoreSyncState } from '../../services/cloudScoreSync';
import {
  M_CLOUD_SCORE_COPY,
  cloudScoreQuotaPercent,
  getMCloudEnableToast,
  getMCloudSyncStatusText,
  getMCloudTopEntry,
  isMCloudSyncSettled,
  resolveCloudScoreExcludeIds,
  shouldShowMCloudSyncCard,
  shouldShowMCloudSyncTopEntry,
} from '../cloudScoreConfig';

const mocks = vi.hoisted(() => ({
  state: null as unknown as CloudScoreSyncState,
  storeState: {
    preferences: { recentIds: [] as string[] },
    myScores: [] as { id: string; title: string; source: string; createdAt: number; updatedAt: number }[],
    notify: vi.fn(),
  },
  preview: vi.fn(),
  enable: vi.fn(),
  disable: vi.fn(),
  syncNow: vi.fn(),
  release: vi.fn(),
  upload: vi.fn(),
  clear: vi.fn(),
  initialize: vi.fn(),
  getState: vi.fn(() => null as unknown as CloudScoreSyncState),
}));

vi.mock('../store', () => ({
  useMStore: (selector: (state: typeof mocks.storeState) => unknown) => selector(mocks.storeState),
}));

vi.mock('../../hooks/useCloudScoreSync', () => ({
  useCloudScoreSync: () => mocks.state,
}));

vi.mock('../../services/communityScores', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../services/communityScores')>();
  return {
    ...actual,
    communityConfigured: true,
    signInToCommunity: vi.fn(),
    registerCommunityAccount: vi.fn(),
  };
});

vi.mock('../../services/cloudScoreSync', () => ({
  previewCloudScoreEnable: (...args: unknown[]) => mocks.preview(...args),
  enableCloudScoreSync: (...args: unknown[]) => mocks.enable(...args),
  disableCloudScoreSync: (...args: unknown[]) => mocks.disable(...args),
  syncCloudScoresNow: (...args: unknown[]) => mocks.syncNow(...args),
  releaseCloudScore: (...args: unknown[]) => mocks.release(...args),
  requestCloudScoreUpload: (...args: unknown[]) => mocks.upload(...args),
  clearCloudScores: (...args: unknown[]) => mocks.clear(...args),
  initializeCloudScoreSync: (...args: unknown[]) => mocks.initialize(...args),
  getCloudScoreSyncState: () => mocks.getState(),
}));

vi.mock('../ui', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../ui')>();
  return {
    ...actual,
    Sheet: ({
      open, title, children, footer,
    }: {
      open: boolean;
      title: string;
      children: React.ReactNode;
      footer?: React.ReactNode;
    }) => (
      open ? (
        <div role="dialog" aria-label={title}>
          <h2>{title}</h2>
          {children}
          {footer}
        </div>
      ) : null
    ),
  };
});

import { initializeMCloudScoreRuntime } from '../cloudScoreRuntime';
import { CloudScoreEnablePreviewBody } from '../components/CloudScoreSyncConfirmSheet';
import { CloudScoreManageSheet } from '../components/CloudScoreManageSheet';
import { CloudScoreQuotaBar } from '../components/CloudScoreQuotaBar';
import { CloudScoreSyncCard } from '../components/CloudScoreSyncCard';
import { ScoreRow } from '../components/ScoreRow';
import { LibraryPage } from '../pages/LibraryPage';
import { toLocalScoreEntry } from '../catalog';

const ACCOUNT = '00000000-0000-4000-8000-0000000000a1';
const noop = () => undefined;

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
    availableSlots: 48,
    candidates: [
      { id: 'm_a', title: '曲谱甲', updatedAt: 1 },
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

const localScores = [
  { id: 'm_synced', title: '已同步曲谱', source: 'Q 1 2 3 4 ||', createdAt: 1, updatedAt: 1 },
  { id: 'm_local', title: '仅本机曲谱', source: 'Q 5 6 7 1 ||', createdAt: 1, updatedAt: 1 },
  { id: 'm_quota', title: '超出上限曲谱', source: 'Q 1 1 1 1 ||', createdAt: 1, updatedAt: 1 },
  { id: 'm_bad', title: '超限曲谱', source: 'Q 2 2 2 2 ||', createdAt: 1, updatedAt: 1 },
];

beforeEach(() => {
  mocks.preview.mockReset();
  mocks.enable.mockReset();
  mocks.disable.mockReset();
  mocks.syncNow.mockReset();
  mocks.release.mockReset();
  mocks.upload.mockReset();
  mocks.clear.mockReset();
  mocks.initialize.mockReset();
  mocks.state = makeState();
  mocks.getState.mockImplementation(() => mocks.state);
  mocks.storeState.preferences = { recentIds: [] };
  mocks.storeState.myScores = [];
  mocks.storeState.notify.mockReset();
});

function renderCard(): string {
  return renderToStaticMarkup(<CloudScoreSyncCard onOpenLogin={noop} onOpenManage={noop} />);
}

function renderLibrary(): string {
  return renderToStaticMarkup(
    <MemoryRouter>
      <LibraryPage />
    </MemoryRouter>,
  );
}

describe('M 站「我的曲谱」云同步', () => {
  it('M 站启动时初始化共享云同步引擎', () => {
    initializeMCloudScoreRuntime();
    expect(mocks.initialize).toHaveBeenCalledTimes(1);
  });

  it('未登录时显示登录引导，但仍可查看本地曲谱且不显示云状态', () => {
    mocks.state = makeState({ accountId: null, enabled: false, status: 'guest', itemStates: {} });
    mocks.storeState.myScores = [localScores[0]!];
    const html = renderToStaticMarkup(
      <MemoryRouter>
        <LibraryPage />
      </MemoryRouter>,
    );
    expect(html).toContain(M_CLOUD_SCORE_COPY.loginHint);
    expect(html).toContain(copy.loginAction);
    expect(html).toContain('已同步曲谱');
    expect(html).toContain('茉莉花');
    expect(html).not.toContain('m-score-cloud-status');
    expect(html).not.toContain('m-cloud-top-entry');
  });

  it('云同步状态决定谱夹卡片与顶栏入口的显示', () => {
    const guest = makeState({ accountId: null, enabled: false, status: 'guest', lastSyncedAt: null });
    expect(isMCloudSyncSettled(guest)).toBe(false);
    expect(shouldShowMCloudSyncCard(guest)).toBe(true);
    expect(shouldShowMCloudSyncTopEntry(guest)).toBe(false);

    const disabled = makeState({ enabled: false, status: 'disabled' });
    expect(isMCloudSyncSettled(disabled)).toBe(false);
    expect(shouldShowMCloudSyncCard(disabled)).toBe(true);
    expect(shouldShowMCloudSyncTopEntry(disabled)).toBe(false);

    const firstSync = makeState({ lastSyncedAt: null, syncing: true, status: 'syncing' });
    expect(isMCloudSyncSettled(firstSync)).toBe(false);
    expect(shouldShowMCloudSyncCard(firstSync)).toBe(true);
    expect(shouldShowMCloudSyncTopEntry(firstSync)).toBe(false);

    const settled = makeState();
    expect(isMCloudSyncSettled(settled)).toBe(true);
    expect(shouldShowMCloudSyncCard(settled)).toBe(false);
    expect(shouldShowMCloudSyncTopEntry(settled)).toBe(true);

    const backgroundSyncing = makeState({ syncing: true, status: 'syncing', pendingCount: 2 });
    expect(isMCloudSyncSettled(backgroundSyncing)).toBe(true);
    expect(shouldShowMCloudSyncCard(backgroundSyncing)).toBe(false);

    const failed = makeState({ status: 'error', error: copy.syncError });
    expect(isMCloudSyncSettled(failed)).toBe(false);
    expect(shouldShowMCloudSyncCard(failed)).toBe(true);
    expect(shouldShowMCloudSyncTopEntry(failed)).toBe(false);

    const overLimit = makeState({ used: 51, limit: 50, overLimit: true });
    expect(isMCloudSyncSettled(overLimit)).toBe(false);
    expect(shouldShowMCloudSyncCard(overLimit)).toBe(true);
    expect(shouldShowMCloudSyncTopEntry(overLimit)).toBe(false);
  });

  it('顶栏入口按同步状态展示图标与文案，并生成完成提示', () => {
    expect(getMCloudTopEntry(makeState({ syncing: true, status: 'syncing', pendingCount: 2 }))).toEqual({
      state: 'syncing',
      icon: 'sync',
      label: M_CLOUD_SCORE_COPY.topEntrySyncing,
      spinning: true,
    });
    expect(getMCloudTopEntry(makeState({ syncing: false, status: 'ready', pendingCount: 3 }))).toEqual({
      state: 'pending',
      icon: 'cloud_sync',
      label: M_CLOUD_SCORE_COPY.topEntryPending(3),
      spinning: false,
    });
    expect(getMCloudTopEntry(makeState())).toEqual({
      state: 'synced',
      icon: 'cloud_done',
      label: M_CLOUD_SCORE_COPY.topEntrySynced,
      spinning: false,
    });
    expect(getMCloudEnableToast(true)).toBe(M_CLOUD_SCORE_COPY.completedToast);
    expect(getMCloudEnableToast(false)).toBe(M_CLOUD_SCORE_COPY.enabledToast);
    expect(getMCloudSyncStatusText(makeState({ lastSyncedAt: 1_700_000_000_000 }))).toBe(
      copy.syncedAt(copy.formatTime(1_700_000_000_000)),
    );
  });

  it('同步完成后谱夹隐藏云同步卡片，顶栏显示云图标入口', () => {
    mocks.state = makeState();
    const html = renderLibrary();
    expect(html).not.toContain('m-cloud-card');
    expect(html).not.toContain(M_CLOUD_SCORE_COPY.loginHint);
    expect(html).toContain('m-cloud-top-entry');
    expect(html).toContain('data-cloud-top-entry-state="synced"');
    expect(html).toContain(`aria-label="${M_CLOUD_SCORE_COPY.topEntrySynced}"`);
    expect(html).toContain('全部曲谱');
  });

  it('后台同步中与有待同步项时顶栏入口反映状态且卡片保持隐藏', () => {
    mocks.state = makeState({ syncing: true, status: 'syncing', pendingCount: 2 });
    const syncing = renderLibrary();
    expect(syncing).not.toContain('m-cloud-card');
    expect(syncing).toContain('data-cloud-top-entry-state="syncing"');
    expect(syncing).toContain('is-syncing');
    expect(syncing).toContain(`aria-label="${M_CLOUD_SCORE_COPY.topEntrySyncing}"`);

    mocks.state = makeState({ syncing: false, status: 'ready', pendingCount: 2 });
    const pending = renderLibrary();
    expect(pending).not.toContain('m-cloud-card');
    expect(pending).toContain('data-cloud-top-entry-state="pending"');
    expect(pending).toContain(`aria-label="${M_CLOUD_SCORE_COPY.topEntryPending(2)}"`);
  });

  it('首次同步中、失败或超额时谱夹保留卡片且不显示顶栏入口', () => {
    mocks.state = makeState({ lastSyncedAt: null, syncing: true, status: 'syncing' });
    const first = renderLibrary();
    expect(first).toContain('m-cloud-card');
    expect(first).toContain(copy.syncingNow);
    expect(first).not.toContain('m-cloud-top-entry');

    mocks.state = makeState({ status: 'error', error: copy.syncError });
    const failed = renderLibrary();
    expect(failed).toContain('m-cloud-card');
    expect(failed).toContain(copy.syncError);
    expect(failed).toContain(copy.retry);
    expect(failed).not.toContain('m-cloud-top-entry');

    mocks.state = makeState({ used: 51, limit: 50, overLimit: true });
    const over = renderLibrary();
    expect(over).toContain('m-cloud-card');
    expect(over).toContain(copy.overLimitBanner(51, 50, 1));
    expect(over).not.toContain('m-cloud-top-entry');
  });

  it('已登录未开启时显示开启入口与说明', () => {
    mocks.state = makeState({ enabled: false, status: 'disabled', itemStates: {} });
    const html = renderCard();
    expect(html).toContain(M_CLOUD_SCORE_COPY.disabledHint);
    expect(html).toContain(copy.enableAction);
    expect(html).not.toContain(copy.loginHint);
  });

  it('已开启时展示额度、同步时间、待同步数量与操作，超额时给出警告', () => {
    mocks.state = makeState({
      used: 3,
      limit: 2,
      overLimit: true,
      pendingCount: 2,
      lastSyncedAt: 1_700_000_060_000,
    });
    const html = renderCard();
    expect(html).toContain(copy.quota(3, 2));
    expect(html).toContain(copy.pendingCount(2));
    expect(html).toContain(copy.syncedAt(copy.formatTime(1_700_000_060_000)));
    expect(html).toContain(copy.overLimitBanner(3, 2, 1));
    expect(html).toContain(copy.overLimitManageAction);
    expect(html).toContain(copy.syncNow);
    expect(html).toContain(copy.manage);
    expect(html).not.toContain('role="switch"');
    expect(html).toContain('role="progressbar"');
    expect(html).toContain('is-warning');
  });

  it('同步中与同步失败时分别展示对应状态和重试入口', () => {
    mocks.state = makeState({ syncing: true, status: 'syncing' });
    const syncing = renderCard();
    expect(syncing).toContain(copy.syncing);
    expect(syncing).toContain(copy.syncingNow);

    mocks.state = makeState({ status: 'error', error: copy.syncError });
    const failed = renderCard();
    expect(failed).toContain(copy.statusSyncError);
    expect(failed).toContain(copy.syncError);
    expect(failed).toContain(copy.retry);
  });

  it('开启预览展示合并统计、候选勾选与无效提示，并计算排除项', () => {
    const preview = makePreview();
    const html = renderToStaticMarkup(
      <CloudScoreEnablePreviewBody
        preview={preview}
        selectedIds={new Set(['m_a'])}
        onToggle={noop}
      />,
    );
    expect(html).toContain(copy.confirmCounts(3, 2, 50));
    expect(html).toContain(copy.previewUploadLabel);
    expect(html).toContain(copy.previewDownloadLabel);
    expect(html).toContain(copy.previewUpdateLabel);
    expect(html).toContain(copy.previewConflictLabel);
    expect(html).toContain('data-cloud-preview-metric="upload"');
    expect(html).toContain(copy.confirmConflictHint(1));
    expect(html).toContain(copy.confirmCloudDeleteHint(1));
    expect(html).toContain(copy.confirmInvalidHint(1));
    expect(html).toContain(copy.confirmCandidatesTitle(2, 48));
    expect(html).toContain(copy.confirmSelectedCount(1, 2));
    expect(html).toContain(copy.confirmRemainingLocal(1));
    expect(html).toContain('曲谱甲');
    expect(html).toContain('曲谱乙');
    expect(html).toContain('checked');

    expect(resolveCloudScoreExcludeIds(preview.candidates, new Set(['m_a']))).toEqual(['m_b']);
    expect(resolveCloudScoreExcludeIds(preview.candidates, new Set(['m_a', 'm_b']))).toEqual([]);
    expect(resolveCloudScoreExcludeIds(preview.candidates, new Set())).toEqual(['m_a', 'm_b']);
  });

  it('开启预超额与名额不足时给出提示且无候选时显示空说明', () => {
    const html = renderToStaticMarkup(
      <CloudScoreEnablePreviewBody
        preview={makePreview({
          used: 55,
          overLimit: true,
          availableSlots: 0,
          candidates: [],
          invalidCount: 0,
        })}
        selectedIds={new Set()}
        onToggle={noop}
      />,
    );
    expect(html).toContain(copy.confirmOverLimit(55, 50));
    expect(html).not.toContain(copy.confirmInvalidHint(0));
    expect(html).toContain(copy.confirmCandidatesEmpty);
  });

  it('管理抽屉展示各曲谱同步状态、额度与移出 / 上传操作', () => {
    mocks.storeState.myScores = localScores;
    mocks.state = makeState({
      used: 1,
      limit: 50,
      itemStates: {
        m_synced: { status: 'synced', reason: null },
        m_local: { status: 'local_only', reason: null },
        m_quota: { status: 'quota', reason: null },
        m_bad: { status: 'invalid', reason: copy.invalidReason.title },
      },
    });
    const html = renderToStaticMarkup(<CloudScoreManageSheet open onClose={noop} />);
    expect(html).toContain(copy.manageTitle);
    expect(html).toContain(copy.manageDescription);
    expect(html).toContain(copy.quota(1, 50));
    expect(html).toContain(copy.manageActionRelease);
    expect(html).toContain(copy.manageActionSync);
    expect(html).toContain(copy.itemStatus.synced);
    expect(html).toContain(copy.itemStatus.local_only);
    expect(html).toContain(copy.itemStatus.quota);
    expect(html).toContain(copy.itemStatus.invalid);
    expect(html).toContain(copy.manageInvalidHint(copy.invalidReason.title));
    expect(html).toContain(copy.manageClearCloudTitle);
    expect(html).toContain(copy.disableAction);
    expect(html).toContain(getMCloudSyncStatusText(mocks.state));
    expect(html).toContain(copy.syncNow);
    expect(html).toContain('data-cloud-item-status="synced"');
    expect(html).toContain('data-cloud-item-status="local_only"');
    expect(html).toContain('data-cloud-item-status="quota"');
    expect(html).toContain('data-cloud-item-status="invalid"');
  });

  it('管理抽屉展示同步中状态与立即同步按钮，失败时展示错误', () => {
    mocks.state = makeState({ syncing: true, status: 'syncing', pendingCount: 2 });
    const syncing = renderToStaticMarkup(<CloudScoreManageSheet open onClose={noop} />);
    expect(syncing).toContain(getMCloudSyncStatusText(mocks.state));
    expect(syncing).toContain(copy.syncingNow);
    expect(syncing).toContain('aria-busy="true"');
    expect(syncing).not.toContain(copy.pendingCount(2));

    mocks.state = makeState({ status: 'error', error: copy.syncError });
    const failed = renderToStaticMarkup(<CloudScoreManageSheet open onClose={noop} />);
    expect(failed).toContain(copy.syncError);
    expect(failed).toContain(copy.retry);
  });

  it('额度已满时禁用仅本机曲谱的上传，超额与关闭状态给出说明', () => {
    mocks.storeState.myScores = [localScores[1]!];
    mocks.state = makeState({
      used: 2,
      limit: 2,
      overLimit: true,
      itemStates: { m_local: { status: 'local_only', reason: null } },
    });
    const full = renderToStaticMarkup(<CloudScoreManageSheet open onClose={noop} />);
    expect(full).toContain(copy.overLimitBanner(2, 2, 0));
    expect(full).toContain(copy.quotaFullHint);
    expect(full).toContain(`>${copy.manageActionSync}</button>`);

    mocks.state = makeState({ enabled: false, status: 'disabled', itemStates: {} });
    const disabled = renderToStaticMarkup(<CloudScoreManageSheet open onClose={noop} />);
    expect(disabled).toContain(M_CLOUD_SCORE_COPY.manageEnableHint);
    expect(disabled).toContain(copy.close);
  });

  it('曲谱行显示云同步状态徽标与提示', () => {
    const score = toLocalScoreEntry({
      id: 'm_local',
      title: '本地练习',
      source: 'Q 1 2 3 4 ||',
      updatedAt: 1,
    });
    const html = renderToStaticMarkup(
      <MemoryRouter>
        <ScoreRow score={score} cloudStatus="pending" cloudStatusTitle={copy.itemTooltip.pending} />
      </MemoryRouter>,
    );
    expect(html).toContain('m-score-cloud-status');
    expect(html).toContain(copy.itemStatusShort.pending);
    expect(html).toContain(`title="${copy.itemTooltip.pending}"`);
    expect(html).toContain('m-tone-pill--blue');
  });

  it('额度进度条按上限计算并保留无障碍语义', () => {
    expect(cloudScoreQuotaPercent(3, 2)).toBe(100);
    expect(cloudScoreQuotaPercent(25, 50)).toBe(50);
    expect(cloudScoreQuotaPercent(0, 0)).toBe(0);
    expect(cloudScoreQuotaPercent(1, 0)).toBe(100);

    const html = renderToStaticMarkup(
      <CloudScoreQuotaBar used={3} limit={2} overLimit />,
    );
    expect(html).toContain('role="progressbar"');
    expect(html).toContain(`aria-valuetext="${copy.quota(3, 2)}"`);
    expect(html).toContain('is-warning');
  });
});
