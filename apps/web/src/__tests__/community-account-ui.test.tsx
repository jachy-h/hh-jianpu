import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import CommunityMyScoresSummary from '../components/CommunityScores/CommunityMyScoresSummary';
import { DeleteConfirmPopoverContent } from '../components/ui/DeleteConfirmPopover';
import CommunityPracticeSharingSection from '../components/CommunityScores/CommunityPracticeSharingSection';
import {
  communityText as copy, isCommunityNicknameErrorMessage,
} from '../communityScoresConfig';
import type { MyScore } from '../services/myScores';

const today = new Date();
const todayKey = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`;

const ITEMS = [{
  id: 'id-1',
  short_id: 'c_abc',
  title: '管理测试曲',
  version: 2,
  updated_at: '2026-12-18T10:00:00.000Z',
  tags: ['古风'],
  source_hash: 'a'.repeat(64),
}] as const;

const LOCAL_SUMMARY = {
  days: [{ date: todayKey, practice_count: 4, duration_seconds: 75 }],
  practice_count: 4,
  practice_duration_seconds: 75,
  active_days: 1,
  last_practiced_at: '2026-12-18T10:00:00.000Z',
  scores: [],
};

const SHARING_DISABLED = {
  enabled: false,
  practice_count: 0,
  practice_duration_seconds: 0,
  active_days: 0,
  last_practiced_at: null,
};

const noop = () => undefined;

describe('社区账号：我的谱子汇总', () => {
  const localScores = [
    {
      id: 'l-owner', title: '本机已分享谱', source: '1', createdAt: 1, updatedAt: 3, practiceCount: 5,
      community: { scoreId: 'id-1', shortId: 'c_abc', version: 2, sourceHash: 'a'.repeat(64), role: 'owner' },
    },
    {
      id: 'l-sub', title: '社区云同步副本', source: '2', createdAt: 1, updatedAt: 2, practiceCount: 3,
      community: { scoreId: 'c_remote', shortId: 'c_def', version: 1, sourceHash: 'b'.repeat(64), role: 'subscriber' },
    },
    { id: 'l-plain', title: '本机谱', source: '3', createdAt: 1, updatedAt: 1, practiceCount: 4 },
    { id: 'l-plain2', title: '本机谱 2', source: '4', createdAt: 1, updatedAt: 1 },
  ] as readonly MyScore[];
  const remoteItems = [
    ITEMS[0],
    { ...ITEMS[0], id: 'id-2', short_id: 'c_xyz', title: '云端分享谱', updated_at: '2026-12-19T10:00:00.000Z' },
  ];

  it('展示统计数量、分享状态与云同步状态', () => {
    const html = renderToStaticMarkup(
      <CommunityMyScoresSummary
        items={remoteItems}
        localScores={localScores}
        loading={false}
        error=""
        onRetry={noop}
      />,
    );
    expect(html).toContain(`aria-label="${copy.myScoresTitle}"`);
    expect(html).toContain(copy.myScoresManageHint);
    expect(html).not.toContain('<h3');
    expect(html).not.toContain('<h4');
    expect(html).toContain(copy.myScoresBetaLabel);
    expect(html).toContain('-rotate-6');
    expect(html).toContain('absolute');
    const stat = (label: string, value: string) =>
      new RegExp(`${label}</dt><dd[^>]*>\\s*${value}<`);
    expect(html).toMatch(stat(copy.myScoresStatLocal, '4'));
    expect(html).toMatch(stat(copy.myScoresStatShared, '2'));
    expect(html).toMatch(stat(copy.myScoresStatCloudSynced, '1'));
    expect(html).toMatch(stat(copy.myScoresStatPractice, '12'));
    expect(html).toContain(copy.myScoresShareStatusActive(2));
    expect(html).toContain(copy.myScoresShareStatusHint);
    expect(html).toContain(copy.myScoresSyncStatusActive(1));
    expect(html).toContain(copy.myScoresSyncStatusHint);
    expect(html).not.toContain(copy.myScoresShareStatusEmpty);
    expect(html).not.toContain(copy.myScoresSyncStatusEmpty);
  });

  it('空曲谱展示零值与空状态', () => {
    const html = renderToStaticMarkup(
      <CommunityMyScoresSummary items={[]} localScores={[]} loading={false} error="" onRetry={noop} />,
    );
    expect(html).toContain(copy.myScoresShareStatusEmpty);
    expect(html).toContain(copy.myScoresSyncStatusEmpty);
    expect(html).toMatch(/本机谱子<\/dt><dd[^>]*>\s*0</);
  });

  it('加载与失败状态展示同步状态、错误提示与重试', () => {
    const loading = renderToStaticMarkup(
      <CommunityMyScoresSummary items={[]} localScores={localScores} loading error="" onRetry={noop} />,
    );
    expect(loading).toContain(copy.myScoresCommunityLoading);
    const failed = renderToStaticMarkup(
      <CommunityMyScoresSummary
        items={[]}
        localScores={localScores}
        loading={false}
        error={copy.myScoresError}
        onRetry={noop}
      />,
    );
    expect(failed).toContain(copy.myScoresError);
    expect(failed).toContain(copy.retry);
    expect(failed).toContain(copy.myScoresSyncStatusError);
  });
});

describe('全局删除确认 popover', () => {
  it('展示删除提示、说明、取消与确认，并在删除中禁用按钮', () => {
    const html = renderToStaticMarkup(
      <DeleteConfirmPopoverContent
        prompt="确认从社区删除《管理测试曲》？"
        description={copy.deleteScoreNotice}
        confirmLabel={copy.confirmDeleteScore}
        cancelLabel={copy.cancel}
        onCancel={noop}
        onConfirm={noop}
      />,
    );
    expect(html).toContain('确认从社区删除《管理测试曲》？');
    expect(html).toContain(copy.deleteScoreNotice);
    expect(html).toContain(copy.confirmDeleteScore);
    expect(html).toContain(copy.cancel);

    const deleting = renderToStaticMarkup(
      <DeleteConfirmPopoverContent
        prompt="确认从社区删除《管理测试曲》？"
        confirmLabel={copy.confirmDeleteScore}
        deletingLabel={copy.deletingScore}
        busy
        onCancel={noop}
        onConfirm={noop}
      />,
    );
    expect(deleting).toContain(copy.deletingScore);
    expect(deleting).toContain('disabled=""');
  });
});

describe('社区账号：练习数据分享选择框', () => {
  it('昵称保存校验文案区分空、超长、非法字符、重复与保存失败', () => {
    expect(copy.nicknameEmpty).toContain('不能为空');
    expect(copy.nicknameTooLong).toContain('32');
    expect(copy.nicknameInvalidChars).toContain('换行');
    expect(copy.nicknameTaken).toContain('已被使用');
    expect(copy.nicknameSaveError).toContain('保存失败');
    expect(isCommunityNicknameErrorMessage(copy.nicknameEmpty)).toBe(true);
    expect(isCommunityNicknameErrorMessage(copy.nicknameTooLong)).toBe(true);
    expect(isCommunityNicknameErrorMessage(copy.nicknameInvalidChars)).toBe(true);
    expect(isCommunityNicknameErrorMessage(copy.nicknameTaken)).toBe(true);
    expect(isCommunityNicknameErrorMessage(copy.nicknameSaveError)).toBe(true);
    expect(isCommunityNicknameErrorMessage(copy.profileError)).toBe(false);
    expect(isCommunityNicknameErrorMessage(copy.nicknameSaved)).toBe(false);
    expect(copy.nicknameRule).toContain('32');
    expect(copy.nicknameRule).toContain('重复');
  });

  it('参与社区统计说明写明本机历史、所有曲谱、公开按日与按曲谱汇总与退出清理', () => {
    expect(copy.sharePracticeNotice).toContain('本机历史');
    expect(copy.sharePracticeNotice).toContain('所有曲谱');
    expect(copy.sharePracticeNotice).toContain('公开汇总');
    expect(copy.sharePracticeNotice).toContain('不含曲谱源码、歌词或录音');
    expect(copy.sharePracticeNotice).toContain('匹配到社区曲谱');
    expect(copy.sharePracticeNotice).toContain('最近一次练习时间');
    expect(copy.sharePracticeNotice).toContain('至少有 1 个账号');
    expect(copy.sharePracticeNotice).toContain('最多显示 5 个头像和昵称');
    expect(copy.sharePracticeNotice).toContain('曲谱卡片最多显示 3 个');
    expect(copy.sharePracticeNotice).toContain('同一条会话跨设备只计一次');
    expect(copy.sharePracticeNotice).toContain('已归属的练习随原账号保留');
    expect(copy.sharePracticeNotice).toContain('关闭后会删除已公开的统计，重新参与会同步该账号的本机练习历史');
  });

  it('默认开启并展示本设备统计预览', () => {
    const html = renderToStaticMarkup(
      <CommunityPracticeSharingSection
        sharing={{ ...SHARING_DISABLED, enabled: true }}
        localSummary={LOCAL_SUMMARY}
        loading={false}
        error=""
        onRetry={noop}
      />,
    );
    expect(html).not.toContain(copy.sharePracticeToggle);
    expect(html).toContain(copy.accountPracticeStatsTitle);
    expect(html).toContain(copy.practiceSummaryAriaLabel);
    expect(html).toContain(copy.practiceTrendTitle);
    expect(html).toContain(copy.practiceTrendCount);
    expect(html).toContain(copy.practiceTrendDuration);
    expect(html).toContain('aria-pressed="true"');
    expect(html).toContain('aria-pressed="false"');
    expect(html).not.toContain(copy.practiceCompareTitle);
    expect(html).not.toContain(copy.localSharePreviewTitle);
    expect(html).not.toContain(copy.accountSharePreviewTitle);
  });

  it('开启时显示账号聚合统计和最近练习时间', () => {
    const html = renderToStaticMarkup(
      <CommunityPracticeSharingSection
        sharing={{
          enabled: true,
          practice_count: 9,
          practice_duration_seconds: 3661,
          active_days: 3,
          last_practiced_at: '2026-12-19T10:00:00.000Z',
        }}
        localSummary={LOCAL_SUMMARY}
        loading={false}
        error=""
        onRetry={noop}
      />,
    );
    expect(html).not.toContain(copy.localSharePreviewTitle);
    expect(html).not.toContain(copy.accountSharePreviewTitle);
    expect(html).toContain(copy.practiceTrendAria(copy.practiceTrendCount, '4 遍'));
    expect(html).toContain('练习 9 遍 · 时长 1 小时 1 分钟 · 活跃 3 天');
    expect(html).toContain(copy.lastPracticedLabel);
    expect(html).not.toContain('type="checkbox"');
  });

  it('展示加载、失败重试、已退出账号的本机预览', () => {
    const loading = renderToStaticMarkup(
      <CommunityPracticeSharingSection
        sharing={null} localSummary={LOCAL_SUMMARY} loading error=""
        onRetry={noop}
      />,
    );
    expect(loading).toContain(copy.loadingPracticeSharing);

    const failed = renderToStaticMarkup(
      <CommunityPracticeSharingSection
        sharing={null} localSummary={LOCAL_SUMMARY} loading={false}
        error={copy.sharingLoadError} onRetry={noop}
      />,
    );
    expect(failed).toContain(copy.sharingLoadError);
    expect(failed).toContain(copy.retry);

    const disabled = renderToStaticMarkup(
      <CommunityPracticeSharingSection
        sharing={SHARING_DISABLED} localSummary={LOCAL_SUMMARY} loading={false}
        error="" onRetry={noop}
      />,
    );
    expect(disabled).not.toContain(copy.localSharePreviewTitle);
    expect(disabled).toContain(copy.accountShareDisabledNote);
    expect(disabled).not.toContain('type="checkbox"');
  });
});
