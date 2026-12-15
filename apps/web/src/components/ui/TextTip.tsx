import React from 'react';
import Tooltip, { type TooltipPlacement } from './Tooltip';

export interface TextTipProps {
  /** 显示的文字内容 */
  children: React.ReactNode;
  /** Tip 内容 */
  tipContent: React.ReactNode;
  /** Tip 位置 */
  position?: TooltipPlacement;
  /** 文字颜色 */
  color?: string;
  /** 点击事件 */
  onClick?: () => void;
  /** 自定义 className */
  className?: string;
}

/**
 * TextTip - 悬浮提示组件
 *
 * 保持原有 props 兼容，内部统一使用全局 Tooltip。
 */
const TextTip: React.FC<TextTipProps> = ({
  children,
  tipContent,
  position = 'top',
  color,
  className = '',
  onClick,
}) => {
  return (
    <Tooltip content={tipContent} placement={position}>
      <span
        className={className}
        style={color ? { color } : undefined}
        onClick={onClick}
      >
        {children}
      </span>
    </Tooltip>
  );
};

export default TextTip;
