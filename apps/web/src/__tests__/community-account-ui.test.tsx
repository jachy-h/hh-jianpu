import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import CommunityMyScoresSection from '../components/CommunityScores/CommunityMyScoresSection';
import CommunityPracticeSharingSection from '../components/CommunityScores/CommunityPracticeSharingSection';
import {
  communityText as copy, formatScoreTagsActionLabel, isCommunityNicknameErrorMessage,
} from '../communityScoresConfig';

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
  days: [{ date: '2026-12-18', practice_count: 4, duration_seconds: 75 }],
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

describe('社区账号：我分享的曲谱区域', () => {
  it('展示曲名、版本、Tag 与删除入口，并可在行内进入删除确认', () => {
    const html = renderToStaticMarkup(
      <CommunityMyScoresSection
        items={ITEMS}
        loading={false}
        error=""
        statusMessage=""
        confirmingId={null}
        deletingId={null}
        onRequestDelete={noop}
        onCancelDelete={noop}
        onConfirmDelete={noop}
        onRetry={noop}
      />,
    );
    expect(html).toContain(copy.myScoresTitle);
    expect(html).toContain('管理测试曲');
    expect(html).toContain('第 2 版');
    expect(html).toContain('>古风<');
    expect(html).toContain(`aria-label="${copy.deleteScore}"`);
    expect(html).not.toContain('danger-action');
    expect(html).toContain('text-secondary');
    expect(html).toContain('<svg');
    expect(html).not.toContain(copy.deleteScoreNotice);

    const confirming = renderToStaticMarkup(
      <CommunityMyScoresSection
        items={ITEMS}
        loading={false}
        error=""
        statusMessage=""
        confirmingId="id-1"
        deletingId={null}
        onRequestDelete={noop}
        onCancelDelete={noop}
        onConfirmDelete={noop}
        onRetry={noop}
      />,
    );
    expect(confirming).toContain('确认从社区删除《管理测试曲》？');
    expect(confirming).toContain(copy.deleteScoreNotice);
    expect(confirming).toContain(copy.confirmDeleteScore);
    expect(confirming).toContain(copy.cancel);
  });

  it('展示加载、空列表、失败重试与删除中状态', () => {
    const loading = renderToStaticMarkup(
      <CommunityMyScoresSection
        items={[]} loading error="" statusMessage="" confirmingId={null} deletingId={null}
        onRequestDelete={noop} onCancelDelete={noop} onConfirmDelete={noop} onRetry={noop}
      />,
    );
    expect(loading).toContain(copy.myScoresLoading);

    const empty = renderToStaticMarkup(
      <CommunityMyScoresSection
        items={[]} loading={false} error="" statusMessage="" confirmingId={null} deletingId={null}
        onRequestDelete={noop} onCancelDelete={noop} onConfirmDelete={noop} onRetry={noop}
      />,
    );
    expect(empty).toContain(copy.myScoresEmpty);

    const failed = renderToStaticMarkup(
      <CommunityMyScoresSection
        items={[]} loading={false} error={copy.myScoresError} statusMessage=""
        confirmingId={null} deletingId={null}
        onRequestDelete={noop} onCancelDelete={noop} onConfirmDelete={noop} onRetry={noop}
      />,
    );
    expect(failed).toContain(copy.myScoresError);
    expect(failed).toContain(copy.retry);

    const deleting = renderToStaticMarkup(
      <CommunityMyScoresSection
        items={ITEMS} loading={false} error="" statusMessage={copy.scoreDeleted}
        confirmingId="id-1" deletingId="id-1"
        onRequestDelete={noop} onCancelDelete={noop} onConfirmDelete={noop} onRetry={noop}
      />,
    );
    expect(deleting).toContain(copy.deletingScore);
    expect(deleting).toContain(copy.scoreDeleted);
    expect(deleting).toContain('disabled=""');
  });

  it('删除失败时保留列表并显示操作错误', () => {
    const failed = renderToStaticMarkup(
      <CommunityMyScoresSection
        items={ITEMS}
        loading={false}
        error=""
        actionError={copy.deleteScoreError}
        statusMessage=""
        confirmingId="id-1"
        deletingId={null}
        onRequestDelete={noop}
        onCancelDelete={noop}
        onConfirmDelete={noop}
        onRetry={noop}
      />,
    );
    expect(failed).toContain(copy.deleteScoreError);
    expect(failed).toContain('管理测试曲');
    expect(failed).toContain(copy.confirmDeleteScore);
  });

  it('为我的分享曲谱提供添加／编辑标签入口，并展开统一标签编辑器', () => {
    const withoutTags = [{ ...ITEMS[0], tags: [] }];
    const add = renderToStaticMarkup(
      <CommunityMyScoresSection
        items={withoutTags} loading={false} error="" statusMessage=""
        confirmingId={null} deletingId={null}
        onRequestDelete={noop} onCancelDelete={noop} onConfirmDelete={noop} onRetry={noop}
        onRequestEditTags={noop}
      />,
    );
    expect(add).toContain(copy.addScoreTags);
    expect(add).toContain(`aria-label="${formatScoreTagsActionLabel('管理测试曲', false)}"`);

    const edit = renderToStaticMarkup(
      <CommunityMyScoresSection
        items={ITEMS} loading={false} error="" statusMessage=""
        confirmingId={null} deletingId={null}
        onRequestDelete={noop} onCancelDelete={noop} onConfirmDelete={noop} onRetry={noop}
        onRequestEditTags={noop}
      />,
    );
    expect(edit).toContain(copy.editScoreTags);
    expect(edit).toContain(`aria-label="${formatScoreTagsActionLabel('管理测试曲', true)}"`);

    const editing = renderToStaticMarkup(
      <CommunityMyScoresSection
        items={ITEMS} loading={false} error="" statusMessage={copy.scoreTagsSaved}
        confirmingId={null} deletingId={null} editingId="id-1"
        onRequestDelete={noop} onCancelDelete={noop} onConfirmDelete={noop} onRetry={noop}
        onRequestEditTags={noop} onCancelEditTags={noop} onSaveTags={noop}
      />,
    );
    expect(editing).toContain(copy.tagLabel);
    expect(editing).toContain('>古风<');
    expect(editing).toContain(copy.tagSuggestionsLabel);
    expect(editing).toContain(copy.saveScoreTags);
    expect(editing).toContain(copy.cancel);
    expect(editing).toContain(copy.scoreTagsSaved);

    const saving = renderToStaticMarkup(
      <CommunityMyScoresSection
        items={ITEMS} loading={false} error="" statusMessage=""
        confirmingId={null} deletingId={null} editingId="id-1" savingTagsId="id-1"
        tagsError={copy.scoreTagsUpdateError}
        onRequestDelete={noop} onCancelDelete={noop} onConfirmDelete={noop} onRetry={noop}
        onRequestEditTags={noop} onCancelEditTags={noop} onSaveTags={noop}
      />,
    );
    expect(saving).toContain(copy.savingScoreTags);
    expect(saving).toContain(copy.scoreTagsUpdateError);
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
    expect(copy.sharePracticeNotice).toContain('公开给所有人查看');
    expect(copy.sharePracticeNotice).toContain('不包含曲谱源码、歌词或录音内容');
    expect(copy.sharePracticeNotice).toContain('练习过的社区曲谱');
    expect(copy.sharePracticeNotice).toContain('最近一次练习时间');
    expect(copy.sharePracticeNotice).toContain('至少 1 个账号');
    expect(copy.sharePracticeNotice).toContain('最多展示 5 个参与者头像与昵称');
    expect(copy.sharePracticeNotice).toContain('曲谱卡片最多 3 个头像');
    expect(copy.sharePracticeNotice).toContain('+N');
    expect(copy.sharePracticeNotice).toContain('同一账号多台设备会合并统计');
    expect(copy.sharePracticeNotice).toContain('清除本站数据后会视为新设备');
    expect(copy.sharePracticeNotice).toContain('关闭后会删除已统计的全部数据，重新参与可重置');
  });

  it('默认开启并展示本设备统计预览', () => {
    const html = renderToStaticMarkup(
      <CommunityPracticeSharingSection
        sharing={{ ...SHARING_DISABLED, enabled: true }}
        localSummary={LOCAL_SUMMARY}
        loading={false}
        busy={false}
        error=""
        message=""
        onToggle={noop}
        onRetry={noop}
      />,
    );
    expect(html.split(`>${copy.sharePracticeTitle}<`).length - 1).toBe(1);
    expect(html).toContain(copy.sharePracticeToggle);
    expect(html).toContain('cursor-help');
    expect(html).not.toContain(copy.sharePracticeNotice);
    expect(html).toContain(copy.localSharePreviewTitle);
    expect(html).toContain('练习 4 遍 · 时长 1 分钟 15 秒 · 活跃 1 天');
    expect(html).toContain('type="checkbox"');
    expect(html).toContain('checked=""');
    expect(html).toContain(copy.accountSharePreviewTitle);
  });

  it('开启时显示选中态、账号聚合统计和最近练习时间', () => {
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
        busy={false}
        error=""
        message={copy.sharingEnabledMessage}
        onToggle={noop}
        onRetry={noop}
      />,
    );
    expect(html).toContain('checked=""');
    expect(html).toContain(copy.accountSharePreviewTitle);
    expect(html).toContain('练习 9 遍 · 时长 1 小时 1 分钟 · 活跃 3 天');
    expect(html).toContain(copy.lastPracticedLabel);
    expect(html).toContain(copy.sharingEnabledMessage);
  });

  it('展示加载、失败重试、更新中与错误提示状态', () => {
    const loading = renderToStaticMarkup(
      <CommunityPracticeSharingSection
        sharing={null} localSummary={LOCAL_SUMMARY} loading busy={false} error=""
        message="" onToggle={noop} onRetry={noop}
      />,
    );
    expect(loading).toContain(copy.loadingPracticeSharing);

    const failed = renderToStaticMarkup(
      <CommunityPracticeSharingSection
        sharing={null} localSummary={LOCAL_SUMMARY} loading={false} busy={false}
        error={copy.sharingLoadError} message="" onToggle={noop} onRetry={noop}
      />,
    );
    expect(failed).toContain(copy.sharingLoadError);
    expect(failed).toContain(copy.retry);

    const busy = renderToStaticMarkup(
      <CommunityPracticeSharingSection
        sharing={SHARING_DISABLED} localSummary={LOCAL_SUMMARY} loading={false} busy
        error={copy.sharingError} message="" onToggle={noop} onRetry={noop}
      />,
    );
    expect(busy).toContain(copy.savingPracticeSharing);
    expect(busy).toContain(copy.sharingError);
    expect(busy).toContain('disabled=""');
  });
});
