import React, { type ButtonHTMLAttributes } from 'react';
import Tooltip, { type TooltipPlacement, type TooltipTone } from './Tooltip';

export interface ButtonTipProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  /** 按钮显示的文字内容 */
  children: React.ReactNode;
  /** Tip 内容 */
  tipContent: React.ReactNode;
  /** Tip 位置 */
  position?: TooltipPlacement;
  /** Tip 主题：默认深色，浅色背景上可用 light */
  tone?: TooltipTone;
  /** 按钮基础样式类名 */
  baseClassName?: string;
  /** 自定义按钮类名 */
  className?: string;
  /** 点击事件 */
  onClick?: (e: React.MouseEvent<HTMLButtonElement>) => void;
  /** 是否禁用 */
  disabled?: boolean;
  /** 按钮变体 */
  variant?: 'primary' | 'secondary' | 'ghost' | 'danger' | 'nude';
  /** 按钮尺寸 */
  size?: 'sm' | 'md' | 'lg';
}

/**
 * ButtonTip - 带悬浮提示的按钮组件
 *
 * 保持原有 props 兼容，内部统一使用全局 Tooltip。
 */
const ButtonTip: React.FC<ButtonTipProps> = ({
  children,
  tipContent,
  position = 'bottom',
  tone = 'default',
  baseClassName = '',
  className = '',
  onClick,
  disabled = false,
  variant = 'ghost',
  size = 'md',
  ...props
}) => {
  const buttonClassName = `${baseClassName} ${getVariantClass(variant)} ${getSizeClass(size)} ${className}`.trim();

  return (
    <Tooltip content={tipContent} placement={position} tone={tone} disabled={disabled}>
      <button
        className={buttonClassName}
        disabled={disabled}
        {...props}
        onClick={onClick}
      >
        {children}
      </button>
    </Tooltip>
  );
};

// 辅助函数：获取变体样式
function getVariantClass(variant: 'primary' | 'secondary' | 'ghost' | 'danger' | 'nude'): string {
  switch (variant) {
    case 'primary':
      return 'primary-action font-medium rounded-md';
    case 'secondary':
      return 'secondary-control font-medium rounded-md';
    case 'ghost':
      return 'ghost-control rounded-md border-none';
    case 'danger':
      return 'danger-action font-medium rounded-md';
    case 'nude':
      return '';
    default:
      return 'ghost-control rounded-md border-none';
  }
}

// 辅助函数：获取尺寸样式
function getSizeClass(size: 'sm' | 'md' | 'lg'): string {
  switch (size) {
    case 'sm':
      return 'px-2 py-1 text-xs';
    case 'md':
      return 'px-3 py-1.5 text-sm';
    case 'lg':
      return 'px-4 py-2 text-base';
    default:
      return 'px-3 py-1.5 text-sm';
  }
}

export default ButtonTip;
