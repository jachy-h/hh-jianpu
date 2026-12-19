import React, { type ButtonHTMLAttributes } from 'react';
import { Button } from './shadcn';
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
  const buttonVariant = {
    primary: 'default', secondary: 'outline', ghost: 'ghost', danger: 'destructive', nude: 'unstyled',
  } as const;

  return (
    <Tooltip content={tipContent} placement={position} tone={tone} disabled={disabled}>
      <Button
        variant={buttonVariant[variant]}
        size={size}
        className={`${baseClassName} ${className}`}
        disabled={disabled}
        {...props}
        onClick={onClick}
      >
        {children}
      </Button>
    </Tooltip>
  );
};

export default ButtonTip;
