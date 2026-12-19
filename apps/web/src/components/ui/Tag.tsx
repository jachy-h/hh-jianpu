import React from 'react';
import { Badge, Button } from './shadcn';

export type TagTone = 'ink' | 'add';

export interface TagProps {
  readonly tag: string;
  /** ink：已添加标签的墨色块面；add：虚线添加候选。 */
  readonly tone?: TagTone;
  readonly prefix?: string;
  /** 传入后渲染为可点击的添加按钮。 */
  readonly onClick?: () => void;
  /** 传入后渲染移除按钮。 */
  readonly onRemove?: () => void;
  readonly removeLabel?: string;
  readonly ariaLabel?: string;
  readonly disabled?: boolean;
  readonly className?: string;
}

const CloseIcon: React.FC = () => (
  <svg className="h-2.5 w-2.5" viewBox="0 0 12 12" fill="none" stroke="currentColor" aria-hidden="true">
    <path strokeLinecap="round" strokeWidth={1.8} d="M3 3l6 6M9 3 3 9" />
  </svg>
);

/**
 * 普通文字标签：透明底 + 细描边，# / + 与标签文字同字号、同字重、同颜色；
 * 已添加标签展示与输入胶囊、推荐标签、搜索候选共用同一结构。
 */
export const Tag: React.FC<TagProps> = ({
  tag,
  tone = 'ink',
  prefix,
  onClick,
  onRemove,
  removeLabel,
  ariaLabel,
  disabled = false,
  className = '',
}) => {
  const isAdd = tone === 'add';
  const symbol = prefix ?? (isAdd ? '+' : '#');
  const rootClass = isAdd
    ? 'inline-flex min-h-[22px] max-w-full items-stretch overflow-hidden rounded-sm border border-dashed border-divider bg-transparent text-secondary transition-colors enabled:hover:border-link/50 enabled:hover:bg-selection enabled:hover:text-link disabled:cursor-not-allowed disabled:opacity-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus'
    : 'inline-flex min-h-[22px] max-w-full items-stretch overflow-hidden rounded-sm border border-divider bg-transparent text-secondary';
  const prefixClass = 'inline-flex shrink-0 items-center py-1 pl-2 text-[11px] font-normal leading-none tracking-[0.02em]';
  const labelClass = 'inline-flex min-w-0 items-center break-all py-1 pl-0.5 pr-2 text-[11px] font-normal leading-none tracking-[0.02em]';
  const mergedClass = `${rootClass} ${className}`.trim();

  if (onClick) {
    return (
      <Button variant="unstyled" size={null}
        type="button"
        data-tag-suggestion=""
        disabled={disabled}
        aria-label={ariaLabel ?? tag}
        onMouseDown={event => event.preventDefault()}
        onClick={onClick}
        className={mergedClass}
      >
        <span className={prefixClass} aria-hidden="true">{symbol}</span>
        <span className={labelClass}>{tag}</span>
      </Button>
    );
  }

  return (
    <Badge className={`p-0 ${mergedClass}`}>
      <span className={prefixClass} aria-hidden="true">{symbol}</span>
      <span className={labelClass}>{tag}</span>
      {onRemove && (
        <Button variant="unstyled" size={null}
          type="button"
          disabled={disabled}
          aria-label={removeLabel ?? tag}
          onMouseDown={event => event.preventDefault()}
          onClick={onRemove}
          className="inline-flex w-[18px] shrink-0 items-center justify-center border-l border-divider text-secondary/50 transition-colors enabled:hover:bg-error-soft enabled:hover:text-error disabled:cursor-not-allowed disabled:opacity-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-focus"
        >
          <CloseIcon />
        </Button>
      )}
    </Badge>
  );
};

export default Tag;
