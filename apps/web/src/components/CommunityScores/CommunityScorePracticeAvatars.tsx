import { Button } from '../ui/shadcn';
import React, { useCallback, useEffect, useState } from 'react';
import {
  COMMUNITY_SCORE_PRACTICE_AVATAR_LIMIT,
  communityScorePracticeText as copy,
  formatCommunityScorePracticeNames,
  formatCommunityScorePracticeReceipt,
  formatCommunityScorePracticeTime,
} from '../../communityScorePracticeConfig';
import type { CommunityScorePracticeSummary } from '../../services/communityScorePractice';
import { recordScorePracticeView } from '../../services/scorePracticeViewBaseline';
import { Receipt, ReceiptPopover } from '../ui';
import CommunityAvatar from './CommunityAvatar';
import './CommunityScorePractice.css';

export interface CommunityScorePracticeReceiptProps {
  readonly summary: CommunityScorePracticeSummary;
  /** 主动查看详情时相对上次查看的增长提示；首次/下降时不显示。 */
  readonly changeNotice?: string | null;
}

/** 小票式练习说明：名单人数在上，虚线分隔，最近一次北京时间在下。 */
export const CommunityScorePracticeReceipt: React.FC<CommunityScorePracticeReceiptProps> = ({
  summary, changeNotice,
}) => (
  <Receipt
    title={copy.receiptTitle}
    meta="#"
    footer={(
      <>
        <span className="hh-receipt-label">{copy.recentPracticeLabel}</span>
        <time dateTime={summary.lastPracticedAt}>{formatCommunityScorePracticeTime(summary.lastPracticedAt)}</time>
        <span>{copy.recentPracticeSuffix}</span>
      </>
    )}
  >
    <p className="hh-receipt-names">
      {formatCommunityScorePracticeNames(summary.participantNicknames, summary.participantCount)}
    </p>
    {changeNotice && (
      <p data-community-score-practice-change="" className="mt-1 text-xs leading-5 text-link">
        {changeNotice}
      </p>
    )}
  </Receipt>
);

export interface CommunityScorePracticeAvatarsProps {
  readonly summary?: CommunityScorePracticeSummary;
}

/**
 * 社区曲谱卡片右上角的练习者头像栈。
 *
 * 最多显示 3 个重叠头像，超出时追加 +N 徽标；
 * 悬停、聚焦或点按头像栈时通过统一 Tooltip 展开小票说明。
 */
export const CommunityScorePracticeAvatars: React.FC<CommunityScorePracticeAvatarsProps> = ({ summary }) => {
  const [changeNotice, setChangeNotice] = useState<string | null>(null);
  const scoreId = summary?.scoreId;
  const participantCount = summary?.participantCount;

  useEffect(() => {
    setChangeNotice(null);
  }, [scoreId]);

  const handleOpenChange = useCallback((open: boolean) => {
    if (!open || !summary) return;
    setChangeNotice(recordScorePracticeView(summary.scoreId, summary.participantCount));
  }, [summary]);

  if (!summary || participantCount === undefined || participantCount <= 0) return null;
  const shownAvatars = summary.participantAvatars.slice(0, COMMUNITY_SCORE_PRACTICE_AVATAR_LIMIT);
  if (shownAvatars.length === 0) return null;
  const hiddenCount = Math.max(0, summary.participantCount - shownAvatars.length);
  const receiptText = formatCommunityScorePracticeReceipt(summary);

  return (
    <ReceiptPopover
      content={<CommunityScorePracticeReceipt summary={summary} changeNotice={changeNotice} />}
      placement="top"
      trigger="click"
      interactive
      onOpenChange={handleOpenChange}
    >
      <Button variant="unstyled" size={null}
        type="button"
        data-community-score-practice-stack=""
        aria-label={`${copy.participantStackAriaLabel(summary.participantCount)}：${receiptText}`}
        className="community-score-practice-stack"
      >
        {shownAvatars.map((avatarUrl, index) => (
          <span
            key={`${avatarUrl ?? 'placeholder'}-${index}`}
            className={`community-score-practice-avatar${index > 0 ? ' community-score-practice-avatar-overlap' : ''}`}
          >
            <CommunityAvatar avatarUrl={avatarUrl} size="xs" decorative />
          </span>
        ))}
        {hiddenCount > 0 && (
          <span
            data-community-score-practice-more=""
            aria-hidden="true"
            className="community-score-practice-more"
          >
            {copy.avatarMore(hiddenCount)}
          </span>
        )}
      </Button>
    </ReceiptPopover>
  );
};

export default CommunityScorePracticeAvatars;
