import React from 'react';

/** 社区列表首屏与「加载更多」时使用的骨架卡片数量。 */
export const COMMUNITY_SKELETON_COUNT = 6;

const TITLE_WIDTHS = ['w-4/5', 'w-3/5', 'w-11/12', 'w-2/3', 'w-3/4', 'w-1/2'] as const;

interface CommunityScoreSkeletonItemProps {
  /** 用不同标题宽度避免骨架看起来完全重复。 */
  readonly index?: number;
}

/** 与真实社区曲谱卡片同高的占位卡片，带轻微流光。 */
export const CommunityScoreSkeletonItem: React.FC<CommunityScoreSkeletonItemProps> = ({ index = 0 }) => (
  <li aria-hidden="true">
    <div className="flex w-full flex-col items-start gap-2 rounded-lg border border-divider bg-score-paper px-4 py-3">
      <span className={`community-skeleton-bar h-4 ${TITLE_WIDTHS[index % TITLE_WIDTHS.length]} rounded`} />
      <span className="community-skeleton-bar h-3 w-2/5 rounded" />
    </div>
  </li>
);

export default CommunityScoreSkeletonItem;
