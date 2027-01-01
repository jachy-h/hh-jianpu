import React from 'react';
import { Link } from 'react-router-dom';
import ButtonTip from '../ui/ButtonTip';
import Tooltip from '../ui/Tooltip';

export interface TopBarActionButtonProps {
  /** 图标，移动端只显示图标。 */
  readonly icon: React.ReactNode;
  /** 桌面端文字。 */
  readonly label: string;
  /** 窄屏使用的短文字；不传时窄屏只显示图标。 */
  readonly shortLabel?: string;
  /** 悬浮提示，也用作无障碍名称的补充说明。 */
  readonly tip: React.ReactNode;
  readonly onClick?: () => void;
  readonly disabled?: boolean;
  readonly active?: boolean;
  /** 追加在按钮上的类名（例如在小屏隐藏）。 */
  readonly className?: string;
  /** 文字后面的附加标记，例如 BETA。 */
  readonly badge?: React.ReactNode;
  readonly ariaLabel?: string;
  /** 传入时渲染为路由链接，保留新标签页打开与复制地址等链接语义。 */
  readonly to?: string;
  /** 搭配 `to` 使用：在新标签页打开链接。 */
  readonly openInNewTab?: boolean;
  /** 跨模块入口使用普通文档链接，触发整页导航与独立模块加载。 */
  readonly href?: string;
  /** 仅显示图标，文字留给悬浮提示与无障碍名称。 */
  readonly iconOnly?: boolean;
}

/**
 * 顶栏统一动作按钮：
 * - 桌面端显示「图标 + 文字」，窄屏只保留图标，避免挤压标题；
 * - 尺寸、圆角、悬停与焦点态和顶栏动作组保持一致；
 * - 传 `to` 时渲染成链接，样式与按钮态完全一致。
 */
const TopBarActionButton: React.FC<TopBarActionButtonProps> = ({
  icon,
  label,
  shortLabel,
  tip,
  onClick,
  disabled = false,
  active = false,
  className = '',
  badge,
  ariaLabel,
  to,
  openInNewTab = false,
  href,
  iconOnly = false,
}) => {
  const sizeClassName = iconOnly
    ? 'w-8 px-0 max-md:w-10'
    : `px-2.5 ${shortLabel ? 'max-sm:px-2' : 'max-sm:w-10 max-sm:px-0'}`;
  const actionClassName = `topbar-action inline-flex h-8 max-md:h-10 max-md:min-w-10 shrink-0 select-none items-center justify-center gap-1.5 rounded-md text-sm font-medium text-secondary transition-colors duration-150 enabled:hover:bg-selection enabled:active:bg-selection-hover enabled:hover:text-link focus-visible:outline focus-visible:outline-2 focus-visible:outline-focus disabled:cursor-not-allowed disabled:bg-disabled disabled:text-muted ${sizeClassName} ${active ? 'bg-selection text-link' : ''} ${className}`.trim();
  const content = (
    <>
      <span aria-hidden="true" className="grid shrink-0 place-items-center">
        {icon}
      </span>
      {!iconOnly && (
        <>
          <span className="hidden whitespace-nowrap md:inline">{label}</span>
          {shortLabel && <span className="whitespace-nowrap md:hidden">{shortLabel}</span>}
        </>
      )}
      {badge}
    </>
  );

  if (href) {
    return (
      <Tooltip content={tip} placement="bottom">
        <a
          href={href}
          onClick={onClick}
          aria-label={ariaLabel ?? label}
          data-active={active || undefined}
          className={actionClassName}
        >
          {content}
        </a>
      </Tooltip>
    );
  }

  if (to) {
    return (
      <Tooltip content={tip} placement="bottom">
        <Link
          to={to}
          target={openInNewTab ? '_blank' : undefined}
          rel={openInNewTab ? 'noopener noreferrer' : undefined}
          onClick={onClick}
          aria-label={ariaLabel ?? label}
          data-active={active || undefined}
          className={actionClassName}
        >
          {content}
        </Link>
      </Tooltip>
    );
  }

  return (
    <ButtonTip
      tipContent={tip}
      position="bottom"
      onClick={onClick}
      disabled={disabled}
      variant="nude"
      size="sm"
      aria-label={ariaLabel ?? label}
      data-active={active || undefined}
      className={actionClassName}
    >
      {content}
    </ButtonTip>
  );
};

export default TopBarActionButton;
