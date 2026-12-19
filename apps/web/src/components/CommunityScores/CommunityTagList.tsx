import React from 'react';
import { communityText as copy } from '../../communityScoresConfig';
import Tag from '../ui/Tag';

interface CommunityTagListProps {
  readonly tags?: readonly string[] | null;
  readonly className?: string;
}

/** 展示社区曲谱的 Tag 小徽标；没有 Tag 时不渲染占位。 */
export const CommunityTagList: React.FC<CommunityTagListProps> = ({ tags, className = '' }) => {
  const visible = (tags ?? []).filter(tag => typeof tag === 'string' && tag.trim()).map(tag => tag.trim());
  if (visible.length === 0) return null;
  return (
    <span role="group" aria-label={copy.tagsAriaLabel} className={`inline-flex flex-wrap items-center gap-1 ${className}`.trim()}>
      {visible.map((tag, index) => (
        <Tag key={`${tag}-${index}`} tag={tag} />
      ))}
    </span>
  );
};

export default CommunityTagList;
