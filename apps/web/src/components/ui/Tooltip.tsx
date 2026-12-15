import React, {
  cloneElement,
  isValidElement,
  useCallback,
  useEffect,
  useId,
  useRef,
  useState,
  type CSSProperties,
  type ReactElement,
  type ReactNode,
  type Ref,
} from 'react';
import { createPortal } from 'react-dom';
import {
  arrow,
  autoUpdate,
  flip,
  offset,
  shift,
  useFloating,
  type Placement,
} from '@floating-ui/react-dom';

export type TooltipPlacement = 'top' | 'bottom' | 'left' | 'right';
export type TooltipTone = 'default' | 'light';
export type TooltipTrigger = 'hover' | 'click';

export interface TooltipProps {
  /** 提示内容，支持多行与富文本 */
  content: ReactNode;
  /** 单个触发器元素；Tooltip 直接克隆它，不额外包裹 DOM */
  children: ReactElement;
  /** 首选方向，空间不足时自动翻转 */
  placement?: TooltipPlacement;
  /** 气泡主题：默认深色，深色背景上可用浅色 */
  tone?: TooltipTone;
  /** hover：仅悬浮/聚焦显示；click：额外支持点击与触屏切换 */
  trigger?: TooltipTrigger;
  /** 为 true 时不显示提示 */
  disabled?: boolean;
}

interface TriggerProps {
  ref?: Ref<HTMLElement>;
  onClick?: React.MouseEventHandler<HTMLElement>;
  onFocus?: React.FocusEventHandler<HTMLElement>;
  onBlur?: React.FocusEventHandler<HTMLElement>;
  onPointerEnter?: React.PointerEventHandler<HTMLElement>;
  onPointerLeave?: React.PointerEventHandler<HTMLElement>;
  onPointerDown?: React.PointerEventHandler<HTMLElement>;
  'aria-describedby'?: string;
}

type TriggerElement = ReactElement<TriggerProps> & { ref?: Ref<HTMLElement> };

const ARROW_SIZE = 10;
const TOOLTIP_OFFSET = 8;

/** 全局只保留一个打开的气泡，避免嵌套触发器同时出现两个提示。 */
const openTooltips = new Map<string, () => void>();

function assignRef(ref: Ref<HTMLElement> | undefined, node: HTMLElement | null): void {
  if (!ref) return;
  if (typeof ref === 'function') {
    ref(node);
  } else {
    (ref as React.MutableRefObject<HTMLElement | null>).current = node;
  }
}

function canUseHover(): boolean {
  return typeof window === 'undefined'
    || typeof window.matchMedia !== 'function'
    || window.matchMedia('(hover: hover)').matches;
}

function resolvePortalTarget(trigger: HTMLElement | null): HTMLElement | null {
  if (typeof document === 'undefined') return null;
  const dialog = trigger?.closest('dialog[open], [role="dialog"]');
  return dialog instanceof HTMLElement ? dialog : document.body;
}

interface TooltipLayerProps {
  readonly anchor: HTMLElement;
  readonly content: ReactNode;
  readonly placement: Placement;
  readonly tone: TooltipTone;
  readonly id: string;
  readonly portalTarget: HTMLElement;
}

const TooltipLayer: React.FC<TooltipLayerProps> = ({
  anchor,
  content,
  placement,
  tone,
  id,
  portalTarget,
}) => {
  const arrowRef = useRef<HTMLDivElement>(null);
  const {
    x,
    y,
    strategy,
    refs,
    placement: resolvedPlacement,
    middlewareData,
  } = useFloating({
    elements: { reference: anchor },
    placement,
    strategy: 'fixed',
    middleware: [
      offset(TOOLTIP_OFFSET),
      flip({ padding: 8 }),
      shift({ padding: 8 }),
      arrow({ element: arrowRef, padding: 4 }),
    ],
    whileElementsMounted: autoUpdate,
  });

  const side = resolvedPlacement.split('-')[0];
  const staticSide = side === 'top' ? 'bottom' : side === 'bottom' ? 'top' : side === 'left' ? 'right' : 'left';
  const arrowData = middlewareData.arrow;
  const arrowStyle: CSSProperties = {
    left: arrowData?.x != null ? `${arrowData.x}px` : undefined,
    top: arrowData?.y != null ? `${arrowData.y}px` : undefined,
    [staticSide]: `${-(ARROW_SIZE / 2)}px`,
  };

  return createPortal(
    <div
      ref={refs.setFloating}
      id={id}
      role="tooltip"
      data-tone={tone}
      className="hh-tooltip"
      style={{ position: strategy, top: y ?? 0, left: x ?? 0 }}
    >
      {content}
      <div ref={arrowRef} className="hh-tooltip-arrow" style={arrowStyle} aria-hidden="true" />
    </div>,
    portalTarget,
  );
};

/**
 * 全局统一悬浮提示。
 *
 * 气泡通过 Portal 挂到最近的弹窗根节点或 document.body，脱离祖先的
 * overflow 裁剪；定位、翻转、避让与箭头统一交给 Floating UI。
 */
export const Tooltip: React.FC<TooltipProps> = ({
  content,
  children,
  placement = 'top',
  tone = 'default',
  trigger = 'hover',
  disabled = false,
}) => {
  const [open, setOpen] = useState(false);
  const [portalTarget, setPortalTarget] = useState<HTMLElement | null>(null);
  const triggerRef = useRef<HTMLElement | null>(null);
  const tooltipId = useId();

  const close = useCallback(() => {
    setOpen(false);
    setPortalTarget(null);
  }, []);

  const show = useCallback(() => {
    if (disabled) return;
    const target = resolvePortalTarget(triggerRef.current);
    if (!target) return;
    setPortalTarget(target);
    setOpen(true);
  }, [disabled]);

  // 关闭时清理；禁用状态变化时也立刻收起。
  useEffect(() => {
    if (disabled && open) close();
  }, [disabled, open, close]);

  // 同一时间只显示一个气泡，新气泡打开时收起其他气泡。
  useEffect(() => {
    if (!open) return;
    const others = Array.from(openTooltips.entries()).filter(([id]) => id !== tooltipId);
    openTooltips.set(tooltipId, close);
    for (const [, closeOther] of others) closeOther();
    return () => {
      openTooltips.delete(tooltipId);
    };
  }, [open, tooltipId, close]);

  // 点击外部、按 Escape 关闭；Escape 不继续传给弹窗。
  useEffect(() => {
    if (!open) return;
    const handleOutsidePointer = (event: PointerEvent) => {
      if (triggerRef.current?.contains(event.target as Node)) return;
      close();
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      event.stopPropagation();
      close();
    };
    document.addEventListener('pointerdown', handleOutsidePointer, true);
    document.addEventListener('keydown', handleKeyDown, true);
    return () => {
      document.removeEventListener('pointerdown', handleOutsidePointer, true);
      document.removeEventListener('keydown', handleKeyDown, true);
    };
  }, [open, close]);

  if (!isValidElement(children)) return children;

  const child = children as TriggerElement;
  const childProps = child.props;
  const childDescribedBy = childProps['aria-describedby'];
  const describedBy = open
    ? [childDescribedBy, tooltipId].filter(Boolean).join(' ')
    : childDescribedBy;

  const setTriggerRef = (node: HTMLElement | null) => {
    triggerRef.current = node;
    assignRef(child.ref, node);
  };

  const handlePointerEnter: React.PointerEventHandler<HTMLElement> = (event) => {
    childProps.onPointerEnter?.(event);
    if (event.pointerType === 'mouse' && canUseHover()) show();
  };

  const handlePointerLeave: React.PointerEventHandler<HTMLElement> = (event) => {
    childProps.onPointerLeave?.(event);
    if (event.pointerType === 'mouse') close();
  };

  const handlePointerDown: React.PointerEventHandler<HTMLElement> = (event) => {
    childProps.onPointerDown?.(event);
    if (event.pointerType !== 'mouse' && trigger === 'hover') close();
  };

  const handleFocus: React.FocusEventHandler<HTMLElement> = (event) => {
    childProps.onFocus?.(event);
    if (event.currentTarget.matches(':focus-visible')) {
      show();
    }
  };

  const handleBlur: React.FocusEventHandler<HTMLElement> = (event) => {
    childProps.onBlur?.(event);
    close();
  };

  const handleClick: React.MouseEventHandler<HTMLElement> = (event) => {
    childProps.onClick?.(event);
    if (disabled) return;
    if (trigger === 'click' && (event.detail === 0 || !canUseHover())) {
      if (open) {
        close();
      } else {
        show();
      }
      return;
    }
    if (trigger === 'click') {
      show();
      return;
    }
    close();
  };

  const triggerElement = cloneElement(child, {
    ref: setTriggerRef,
    onPointerEnter: handlePointerEnter,
    onPointerLeave: handlePointerLeave,
    onPointerDown: handlePointerDown,
    onFocus: handleFocus,
    onBlur: handleBlur,
    onClick: handleClick,
    'aria-describedby': describedBy,
  });

  return (
    <>
      {triggerElement}
      {open && !disabled && portalTarget && triggerRef.current && (
        <TooltipLayer
          anchor={triggerRef.current}
          content={content}
          placement={placement}
          tone={tone}
          id={tooltipId}
          portalTarget={portalTarget}
        />
      )}
    </>
  );
};

export default Tooltip;
