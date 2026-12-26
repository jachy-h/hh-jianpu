import { Button } from '../ui/shadcn';
import React from 'react';
import { communityText as copy } from '../../communityScoresConfig';

interface CommunityTagFilterProps {
  readonly tags: readonly string[];
  readonly activeTag?: string;
  readonly onSelect: (tag?: string) => void;
}

const chipClass = (active: boolean) => [
  'inline-flex min-h-[24px] items-center rounded-[5px] border px-2 text-[11px] font-normal leading-none transition-colors',
  'focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus',
  active
    ? 'border-link/40 bg-link-soft text-link'
    : 'border-divider bg-paper text-secondary hover:border-link/40 hover:text-ink',
].join(' ');

/** 社区曲谱标签筛选：点击标签按标签过滤，再次点击或选择「全部」清空筛选。 */
export const CommunityTagFilter: React.FC<CommunityTagFilterProps> = ({
  tags, activeTag, onSelect,
}) => (
  <div role="group" aria-label={copy.tagFilterLabel} className="flex flex-wrap items-center gap-1.5">
    <Button variant="unstyled"
      type="button"
      aria-pressed={!activeTag}
      onClick={() => onSelect(undefined)}
      className={chipClass(!activeTag)}
    >
      {copy.tagFilterAll}
    </Button>
    {tags.map(tag => {
      const active = activeTag === tag;
      return (
        <Button variant="unstyled"
          key={tag}
          type="button"
          aria-pressed={active}
          onClick={() => onSelect(active ? undefined : tag)}
          className={chipClass(active)}
        >
          <span aria-hidden="true" className="mr-0.5 opacity-60">#</span>
          {tag}
        </Button>
      );
    })}
  </div>
);

export default CommunityTagFilter;
