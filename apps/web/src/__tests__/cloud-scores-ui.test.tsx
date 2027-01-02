import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { cloudScoresText as copy } from '../cloudScoresConfig';
import type { CloudScoreSyncState } from '../services/cloudScoreSync';

const mocks = vi.hoisted(() => ({
  state: null as unknown as CloudScoreSyncState,
  myScores: [] as unknown[],
  preview: vi.fn(),
  enable: vi.fn(),
  disable: vi.fn(),
  syncNow: vi.fn(),
  release: vi.fn(),
  upload: vi.fn(),
  clear: vi.fn(),
}));

vi.mock('../hooks/useCloudScoreSync', () => ({
  useCloudScoreSync: () => mocks.state,
}));

vi.mock('../services/communityScores', () => ({
  communityConfigured: true,
}));

vi.mock('../services/cloudScoreSync', () => ({
  previewCloudScoreEnable: (...args: unknown[]) => mocks.preview(...args),
  enableCloudScoreSync: (...args: unknown[]) => mocks.enable(...args),
  disableCloudScoreSync: (...args: unknown[]) => mocks.disable(...args),
  syncCloudScoresNow: (...args: unknown[]) => mocks.syncNow(...args),
  releaseCloudScore: (...args: unknown[]) => mocks.release(...args),
  requestCloudScoreUpload: (...args: unknown[]) => mocks.upload(...args),
  clearCloudScores: (...args: unknown[]) => mocks.clear(...args),
}));

vi.mock('../store/useStore', () => ({
  useStore: (selector: (state: { myScores: unknown[] }) => unknown) => selector({ myScores: mocks.myScores }),
}));

vi.mock('zustand/react/shallow', () => ({
  useShallow: (selector: unknown) => selector,
}));

vi.mock('../components/ui/Modal', () => ({
  default: ({ open, children }: { open: boolean; children: React.ReactNode }) => (
    open ? <div role="dialog">{children}</div> : null
  ),
}));

vi.mock('../components/ui/Tooltip', () => ({
  default: ({ children }: { children: React.ReactNode }) => <>{children}</>,
}));

import CloudScoreSyncPanel from '../components/MyScores/CloudScoreSyncPanel';
import CloudScoreSyncEntry from '../components/MyScores/CloudScoreSyncEntry';
import CloudScoreManageDialog from '../components/MyScores/CloudScoreManageDialog';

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

const noop = () => undefined;

beforeEach(() => {
  mocks.state = makeState();
  mocks.myScores = [];
  mocks.preview.mockReset();
  mocks.enable.mockReset();
  mocks.disable.mockReset();
  mocks.syncNow.mockReset();
  mocks.release.mockReset();
  mocks.upload.mockReset();
  mocks.clear.mockReset();
});

function renderPanel(): string {
  return renderToStaticMarkup(
    <CloudScoreSyncPanel onOpenLogin={noop} onOpenConfirm={noop} onOpenManage={noop} />,
  );
}

function renderEntry(): string {
  return renderToStaticMarkup(<CloudScoreSyncEntry onOpenManage={noop} />);
}

function renderManage(): string {
  return renderToStaticMarkup(<CloudScoreManageDialog open onClose={noop} />);
}

describe('「我的谱子」云同步界面', () => {
  it('未登录时显示登录提示与登录入口', () => {
    mocks.state = makeState({ accountId: null, enabled: false, status: 'guest', itemStates: {} });
    const html = renderPanel();
    expect(html).toContain(copy.sectionTitle);
    expect(html).toContain(copy.loginHint);
    expect(html).toContain(copy.loginAction);
  });

  it('未开启时显示开启入口与说明', () => {
    mocks.state = makeState({ enabled: false, status: 'disabled', itemStates: {} });
    const html = renderPanel();
    expect(html).toContain(copy.disabledHint);
    expect(html).toContain(copy.enableAction);
    expect(html).not.toContain('role="switch"');
  });

  it('已开启但超额或失败时展示警告、错误与操作，不再显示开关', () => {
    mocks.state = makeState({
      used: 3,
      limit: 2,
      overLimit: true,
      lastSyncedAt: 1_700_000_060_000,
    });
    const html = renderPanel();
    expect(html).toContain(copy.quota(3, 2));
    expect(html).toContain(copy.syncedAt(copy.formatTime(1_700_000_060_000)));
    expect(html).toContain(copy.overLimitBanner(3, 2, 1));
    expect(html).toContain(copy.overLimitManageAction);
    expect(html).toContain(copy.syncNow);
    expect(html).toContain(copy.manage);
    expect(html).not.toContain('role="switch"');

    mocks.state = makeState({ status: 'error', error: copy.syncError });
    const failed = renderPanel();
    expect(failed).toContain(copy.syncError);
    expect(failed).toContain(copy.retry);
    expect(failed).toContain(copy.statusSyncError);
  });

  it('首次同步中展示首次同步状态与禁用态按钮', () => {
    mocks.state = makeState({ lastSyncedAt: null, syncing: true, status: 'syncing' });
    const html = renderPanel();
    expect(html).toContain(copy.firstSyncing);
    expect(html).toContain(copy.syncingNow);
    expect(html).toContain('aria-busy="true"');
  });

  it('额度已满时提示名额已满并可直达管理', () => {
    mocks.state = makeState({
      used: 2,
      limit: 2,
      lastSyncedAt: null,
      itemStates: { m_1: { status: 'quota', reason: null } },
    });
    const html = renderPanel();
    expect(html).toContain(copy.manageFullQuota(2));
    expect(html).toContain(copy.overLimitManageAction);
  });

  it('健康同步后收起状态卡，操作栏入口按状态显示文案', () => {
    expect(renderPanel()).toBe('');
    const synced = renderEntry();
    expect(synced).toContain(copy.entryLabelSynced);
    expect(synced).toContain(`aria-label="${copy.entryAriaSynced}"`);
    expect(synced).toContain('data-cloud-entry-state="synced"');

    mocks.state = makeState({ pendingCount: 2 });
    const pending = renderEntry();
    expect(pending).toContain(copy.entryLabelPending(2));
    expect(pending).toContain(`aria-label="${copy.entryAriaPending(2)}"`);
    expect(pending).toContain('data-cloud-entry-state="pending"');

    mocks.state = makeState({ syncing: true, status: 'syncing' });
    const syncing = renderEntry();
    expect(syncing).toContain(copy.entryLabelSyncing);
    expect(syncing).toContain('data-cloud-entry-state="syncing"');
    expect(syncing).toContain('motion-safe:animate-spin');
  });

  it('管理弹窗展示状态概览、筛选数量与各曲谱操作', () => {
    mocks.myScores = [
      { id: 'm_synced', title: '已同步曲谱', source: '1', createdAt: 1, updatedAt: 1 },
      { id: 'm_local', title: '仅本机曲谱', source: '2', createdAt: 1, updatedAt: 1 },
      { id: 'm_quota', title: '超出上限曲谱', source: '3', createdAt: 1, updatedAt: 1 },
      { id: 'm_bad', title: '超限曲谱', source: '4', createdAt: 1, updatedAt: 1 },
    ];
    mocks.state = makeState({
      used: 1,
      limit: 1,
      itemStates: {
        m_synced: { status: 'synced', reason: null },
        m_local: { status: 'local_only', reason: null },
        m_quota: { status: 'quota', reason: null },
        m_bad: { status: 'invalid', reason: copy.invalidReason.title },
      },
    });
    const html = renderManage();
    expect(html).toContain(copy.manageTitle);
    expect(html).toContain(copy.manageDescription);
    expect(html).toContain(copy.quota(1, 1));
    expect(html).toContain(copy.syncNow);
    expect(html).toContain(copy.manageActionRelease);
    expect(html).toContain(copy.manageActionSync);
    expect(html).toContain(copy.itemStatus.synced);
    expect(html).toContain(copy.itemStatus.local_only);
    expect(html).toContain(copy.itemStatus.quota);
    expect(html).toContain(copy.itemStatus.invalid);
    expect(html).toContain(copy.manageFilter.all);
    expect(html).toContain(copy.manageFilter.attention);
    expect(html).toContain(copy.manageFullQuota(1));
    expect(html).toContain(copy.manageClearCloudTitle);
    expect(html).toContain(copy.disableAction);
    expect(html).toContain('data-cloud-item-status="synced"');
    expect(html).toContain('data-cloud-item-status="local_only"');
    expect(html).toContain('data-cloud-item-status="quota"');
    expect(html).toContain('data-cloud-item-status="invalid"');
  });

  it('管理弹窗展示同步中、失败与禁用同步状态', () => {
    mocks.myScores = [{ id: 'm_1', title: '曲谱一', source: '1', createdAt: 1, updatedAt: 1 }];
    mocks.state = makeState({ syncing: true, status: 'syncing', lastSyncedAt: null });
    const syncing = renderManage();
    expect(syncing).toContain(copy.firstSyncing);
    expect(syncing).toContain(copy.syncingNow);
    expect(syncing).toContain('aria-busy="true"');

    mocks.state = makeState({ status: 'error', error: copy.syncError });
    const failed = renderManage();
    expect(failed).toContain(copy.syncError);
    expect(failed).toContain(copy.retry);

    mocks.state = makeState({ enabled: false, status: 'disabled', itemStates: {} });
    const disabledHtml = renderManage();
    expect(disabledHtml).toContain(copy.manageEnableHint);
    expect(disabledHtml).not.toContain(copy.manageClearCloudTitle);
  });

  it('管理弹窗超额时展示警告', () => {
    mocks.myScores = [{ id: 'm_1', title: '曲谱一', source: '1', createdAt: 1, updatedAt: 1 }];
    mocks.state = makeState({
      used: 3,
      limit: 2,
      overLimit: true,
      itemStates: { m_1: { status: 'synced', reason: null } },
    });
    expect(renderManage()).toContain(copy.overLimitBanner(3, 2, 1));
  });
});
