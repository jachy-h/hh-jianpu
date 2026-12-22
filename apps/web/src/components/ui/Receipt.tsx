import React from 'react';
import Tooltip, { type TooltipPlacement, type TooltipTrigger } from './Tooltip';
import './Receipt.css';

export interface ReceiptProps {
  /** 小票标题，例如「Crew」「全曲」「片段」 */
  readonly title: React.ReactNode;
  /** 标题右侧附注，例如 #；仅作装饰，读屏器会忽略 */
  readonly meta?: React.ReactNode;
  /** 小票正文 */
  readonly children: React.ReactNode;
  /** 第二条虚线后的底部内容 */
  readonly footer?: React.ReactNode;
  readonly className?: string;
}

export interface ReceiptRow {
  readonly label: React.ReactNode;
  readonly value: React.ReactNode;
}

export interface ReceiptRowsProps {
  readonly rows: readonly ReceiptRow[];
}

export interface ReceiptPopoverProps {
  /** 小票内容，通常是 <Receipt> 元素 */
  readonly content: React.ReactNode;
  /** 触发元素，与 Tooltip 一致 */
  readonly children: React.ReactElement;
  readonly placement?: TooltipPlacement;
  readonly trigger?: TooltipTrigger;
  readonly interactive?: boolean;
  readonly disabled?: boolean;
  readonly onOpenChange?: (open: boolean) => void;
}

/**
 * 全局小票纸张本体：奶油纸底、上下锯齿撕口、虚线分隔与等宽数字。
 * 标题行 → 虚线 → 正文 → 虚线 → 可选底部内容。
 */
export const Receipt: React.FC<ReceiptProps> = ({ title, meta, children, footer, className = '' }) => (
  <div className={`hh-receipt ${className}`.trim()} data-hh-receipt="">
    <div className="hh-receipt-head" data-hh-receipt-head="">
      <span>{title}</span>
      {meta !== undefined && meta !== null && meta !== false && <span aria-hidden="true">{meta}</span>}
    </div>
    <div className="hh-receipt-rule" aria-hidden="true" />
    <div className="hh-receipt-body" data-hh-receipt-body="">{children}</div>
    <div className="hh-receipt-rule" aria-hidden="true" />
    {footer !== undefined && footer !== null && footer !== false && (
      <div className="hh-receipt-foot" data-hh-receipt-foot="">{footer}</div>
    )}
  </div>
);

/** 小票逐行指标：左侧标签、右侧数值，自动使用等宽数字对齐。 */
export const ReceiptRows: React.FC<ReceiptRowsProps> = ({ rows }) => (
  <dl className="hh-receipt-rows">
    {rows.map((row, index) => (
      <div key={index} className="hh-receipt-row">
        <dt>{row.label}</dt>
        <dd>{row.value}</dd>
      </div>
    ))}
  </dl>
);

/**
 * 小票风格的 Popover：内部复用全局 Tooltip 的 Portal、翻转、避让与关闭逻辑，
 * 透明外壳由内部 Receipt 承担纸张、撕口和阴影。
 */
export const ReceiptPopover: React.FC<ReceiptPopoverProps> = ({
  content,
  children,
  placement = 'top',
  trigger = 'click',
  interactive = true,
  disabled = false,
  onOpenChange,
}) => (
  <Tooltip
    content={content}
    placement={placement}
    tone="light"
    trigger={trigger}
    interactive={interactive}
    disabled={disabled}
    className="hh-tooltip-receipt"
    onOpenChange={onOpenChange}
  >
    {children}
  </Tooltip>
);

export default Receipt;
