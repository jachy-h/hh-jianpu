import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';

const state = vi.hoisted(() => ({ sharingEnabled: true }));

vi.mock('@radix-ui/react-dialog', async importOriginal => ({
  ...await importOriginal<typeof import('@radix-ui/react-dialog')>(),
  Portal: ({ children }: { children: React.ReactNode }) => children,
}));

vi.mock('react-dom', async () => {
  const actual = await vi.importActual<typeof import('react-dom')>('react-dom');
  return { ...actual, createPortal: (node: React.ReactNode) => node };
});

vi.mock('../services/communityScores', () => ({
  communityConfigured: true,
  getCommunityPracticeSharing: vi.fn(async () => ({ enabled: state.sharingEnabled })),
}));

vi.mock('../services/practiceSharing', () => ({
  cachePracticeSharingEnabled: vi.fn(),
  isPracticeSharingCachedEnabled: () => state.sharingEnabled,
  updateCommunityPracticeSharing: vi.fn(async () => ({ enabled: false })),
}));

vi.mock('../services/practicePersonal', () => ({
  confirmPersonalPracticeMerge: vi.fn(async () => undefined),
  dismissPersonalPracticeMerge: vi.fn(async () => undefined),
}));

import CommunityPracticeSyncStatus, { CommunityPracticeSyncStatusContent } from '../components/CommunityScores/CommunityPracticeSyncStatus';
import PracticeMergeDialog from '../components/CommunityScores/PracticeMergeDialog';
import PracticeHeatmap from '../components/MyScores/PracticeHeatmap';
import { communityText as copy } from '../communityScoresConfig';
import { buildPracticeHeatmap } from '../services/practiceLog';
import type { PersonalPracticeState, PersonalPracticeMergePreview } from '../services/practicePersonal';

const PREVIEW: PersonalPracticeMergePreview = {
  sessionEvents: [
    { id: 's1', date: '2026-12-10', practicedAt: '2026-12-10T10:00:00.000Z', durationSec: 30 },
    { id: 's2', date: '2026-12-11', practicedAt: '2026-12-11T10:00:00.000Z', durationSec: null },
  ],
  legacyDays: { '2026-12-09': 2 },
  startDate: '2026-12-09',
  endDate: '2026-12-11',
  activeDays: 3,
  totalCount: 4,
  sessionCount: 2,
  legacyCount: 2,
};

const BASE_STATE: PersonalPracticeState = {
  accountId: 'account-a',
  status: 'ready',
  syncing: false,
  log: {},
  durationLog: {},
  pendingCount: 2,
  conflictCount: 1,
  lastSyncedAt: new Date(2026, 11, 12, 8, 30).getTime(),
  error: null,
  mergePreview: PREVIEW,
  mergePromptOpen: true,
  hasCache: true,
};

const noop = () => undefined;

describe('个人练习记录界面', () => {
  it('练习记录右侧同步状态与 popover 展示最近同步、待上传、冲突、合并与范围说明', () => {
    const trigger = renderToStaticMarkup(
      <CommunityPracticeSyncStatus state={BASE_STATE} onRetry={noop} onOpenMerge={noop} />,
    );
    expect(trigger).toContain(copy.personalPracticeSynced);
    expect(trigger).toContain(copy.syncStatusTitle);

    const html = renderToStaticMarkup(
      <CommunityPracticeSyncStatusContent state={BASE_STATE} onRetry={noop} onOpenMerge={noop} />,
    );
    expect(html).toContain(copy.syncStatusTitle);
    expect(html).toContain(copy.personalPracticeScopeNotice);
    expect(html).toContain(copy.personalPracticePendingLabel);
    expect(html).toContain('>2 条<');
    expect(html).toContain(copy.personalPracticeLastSyncedLabel);
    expect(html).toContain(copy.personalPracticeSynced);
    expect(html).toContain(copy.practiceScopeSummary);
    expect(html).toContain('有 1 条记录已归属其他社区账号');
    expect(html).toContain('2026-12-09 至 2026-12-11，共 3 天 4 遍');
    expect(html).toContain(copy.personalPracticeMergeEntry);
    expect(html).not.toContain(copy.personalPracticeSyncError);
  });

  it('同步 loading / error 状态在 popover 中展示重试入口', () => {
    const loading = renderToStaticMarkup(
      <CommunityPracticeSyncStatusContent
        state={{ ...BASE_STATE, status: 'loading', mergePreview: null }}
        onRetry={noop}
        onOpenMerge={noop}
      />,
    );
    expect(loading).toContain(copy.personalPracticeLoading);
    const failed = renderToStaticMarkup(
      <CommunityPracticeSyncStatusContent
        state={{ ...BASE_STATE, status: 'error', error: copy.personalPracticeSyncError }}
        onRetry={noop}
        onOpenMerge={noop}
      />,
    );
    expect(failed).toContain(copy.personalPracticeSyncError);
    expect(failed).toContain(copy.personalPracticeRetry);
    expect(failed).toContain(copy.syncStatusError);
  });

  it('合并弹窗展示目标昵称、范围、旧版限制、公开影响与先关闭统计入口', () => {
    vi.stubGlobal('document', { body: {} });
    state.sharingEnabled = true;
    try {
      const html = renderToStaticMarkup(
        <PracticeMergeDialog accountId="account-a" preview={PREVIEW} nickname="小甲" onClose={noop} />,
      );
      expect(html).toContain(copy.mergeDialogTitle);
      expect(html).toContain('将把本机尚未归属的练习合并到「小甲」。');
      expect(html).toContain('2026-12-09 至 2026-12-11，共 3 天 4 遍');
      expect(html).toContain(copy.mergeDialogScopeNotice);
      expect(html).toContain(copy.mergeDialogLegacyNotice);
      expect(html).toContain(copy.mergeDialogSharingEnabled);
      expect(html).toContain(copy.mergeDialogDisableSharing);
      expect(html).toContain(copy.mergeDialogConfirm);
      expect(html).toContain(copy.mergeDialogSkip);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('热力图区分恢复中、同步失败与账号空记录，并展示离线下载提示', () => {
    const empty = buildPracticeHeatmap({}, new Date(2026, 11, 8, 12));
    const loading = renderToStaticMarkup(
      <PracticeHeatmap data={empty} syncStatus="loading" isAccountView />,
    );
    expect(loading).toContain(copy.personalPracticeLoading);
    const failed = renderToStaticMarkup(
      <PracticeHeatmap data={empty} syncStatus="error" error={copy.personalPracticeSyncError} onRetry={noop} isAccountView />,
    );
    expect(failed).toContain(copy.personalPracticeSyncError);
    expect(failed).toContain(copy.personalPracticeRetry);
    const readyEmpty = renderToStaticMarkup(
      <PracticeHeatmap data={empty} syncStatus="ready" isAccountView />,
    );
    expect(readyEmpty).toContain(copy.personalPracticeEmptyHint);
    expect(readyEmpty).not.toContain('播放或录音后，这里会点亮');
    const offline = renderToStaticMarkup(
      <PracticeHeatmap data={empty} syncStatus="ready" isAccountView offlineHint />,
    );
    expect(offline).toContain(copy.personalPracticeOfflineHint);
  });
});
