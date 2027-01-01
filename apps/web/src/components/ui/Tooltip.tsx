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
import * as TooltipPrimitive from '@radix-ui/react-tooltip';
import { cn } from './classNames';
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

import { isTooltipInteractiveTarget } from './tooltipFocus';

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
  /** 指针可移入气泡内容并停留；移出触发器和气泡后才延迟关闭 */
  interactive?: boolean;
  /** 为 true 时不显示提示 */
  disabled?: boolean;
  /** 附加到气泡根节点的自定义类名，用于特殊主题（如小票样式） */
  className?: string;
  /** 气泡打开/关闭时回调（仅交互式 Tooltip 生效） */
  onOpenChange?: (open: boolean) => void;
  /** 受控打开状态；传入后由外部控制显示与关闭。 */
  open?: boolean;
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
  readonly className?: string;
  readonly portalTarget: HTMLElement;
  readonly interactive: boolean;
  readonly onPointerEnter: React.PointerEventHandler<HTMLDivElement>;
  readonly onPointerLeave: React.PointerEventHandler<HTMLDivElement>;
}

const TooltipLayer: React.FC<TooltipLayerProps> = ({
  anchor,
  content,
  placement,
  tone,
  id,
  className,
  portalTarget,
  interactive,
  onPointerEnter,
  onPointerLeave,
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
      className={`hh-tooltip${interactive ? ' hh-tooltip-interactive' : ''}${className ? ` ${className}` : ''}`}
      style={{ position: strategy, top: y ?? 0, left: x ?? 0 }}
      onPointerEnter={onPointerEnter}
      onPointerLeave={onPointerLeave}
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
const InteractiveTooltip: React.FC<TooltipProps> = ({
  content,
  children,
  placement = 'top',
  tone = 'default',
  trigger = 'hover',
  interactive = false,
  disabled = false,
  className,
  onOpenChange,
  open: controlledOpen,
}) => {
  const [internalOpen, setInternalOpen] = useState(false);
  const isControlled = controlledOpen !== undefined;
  const open = isControlled ? controlledOpen : internalOpen;
  const [portalTarget, setPortalTarget] = useState<HTMLElement | null>(null);
  const triggerRef = useRef<HTMLElement | null>(null);
  const tooltipId = useId();
  const closeTimerRef = useRef<number | null>(null);
  const onOpenChangeRef = useRef(onOpenChange);
  onOpenChangeRef.current = onOpenChange;
  const lastNotifiedOpenRef = useRef<boolean | null>(null);

  const setOpen = useCallback((next: boolean) => {
    if (!isControlled) setInternalOpen(next);
    if (next === open) return;
    lastNotifiedOpenRef.current = next;
    onOpenChangeRef.current?.(next);
  }, [isControlled, open]);

  useEffect(() => {
    if (lastNotifiedOpenRef.current === open) return;
    lastNotifiedOpenRef.current = open;
  }, [open]);

  const clearCloseTimer = useCallback(() => {
    if (closeTimerRef.current !== null && typeof window !== 'undefined') {
      window.clearTimeout(closeTimerRef.current);
    }
    closeTimerRef.current = null;
  }, []);

  const close = useCallback(() => {
    clearCloseTimer();
    setOpen(false);
    setPortalTarget(null);
  }, [clearCloseTimer, setOpen]);

  const show = useCallback(() => {
    if (disabled) return;
    const target = resolvePortalTarget(triggerRef.current);
    if (!target) return;
    clearCloseTimer();
    setPortalTarget(target);
    setOpen(true);
  }, [disabled, clearCloseTimer, setOpen]);

  const scheduleClose = useCallback(() => {
    if (!interactive) {
      close();
      return;
    }
    clearCloseTimer();
    if (typeof window === 'undefined') {
      close();
      return;
    }
    closeTimerRef.current = window.setTimeout(() => {
      closeTimerRef.current = null;
      setOpen(false);
      setPortalTarget(null);
    }, 180);
  }, [interactive, close, clearCloseTimer, setOpen]);

  useEffect(() => () => clearCloseTimer(), [clearCloseTimer]);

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
      if (interactive && event.target instanceof Element && event.target.closest('.hh-tooltip-interactive')) return;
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
  }, [open, close, interactive]);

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
    if (event.pointerType === 'mouse') {
      if (interactive) scheduleClose();
      else close();
    }
  };

  const handleLayerPointerEnter: React.PointerEventHandler<HTMLDivElement> = (event) => {
    if (interactive && event.pointerType === 'mouse') clearCloseTimer();
  };

  const handleLayerPointerLeave: React.PointerEventHandler<HTMLDivElement> = (event) => {
    if (interactive && trigger === 'hover' && event.pointerType === 'mouse') scheduleClose();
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
    if (interactive && isTooltipInteractiveTarget(event.relatedTarget)) return;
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
          className={className}
          portalTarget={portalTarget}
          interactive={interactive}
          onPointerEnter={handleLayerPointerEnter}
          onPointerLeave={handleLayerPointerLeave}
        />
      )}
    </>
  );
};

export const Tooltip: React.FC<TooltipProps> = props => {
  const [anchor, setAnchor] = useState<HTMLElement | null>(null);
  if (props.disabled) return props.children;
  const triggerProps = props.children.props as TriggerProps;
  if (props.interactive || props.trigger === 'click' || triggerProps['aria-describedby']) {
    return <InteractiveTooltip {...props} />;
  }
  const dialog = anchor?.closest('dialog[open]');
  return (
    <TooltipPrimitive.Provider delayDuration={150}>
      <TooltipPrimitive.Root>
        <TooltipPrimitive.Trigger asChild ref={setAnchor}>{props.children}</TooltipPrimitive.Trigger>
        <TooltipPrimitive.Portal container={dialog ?? undefined}>
          <TooltipPrimitive.Content
            side={props.placement ?? 'top'}
            sideOffset={6}
            collisionPadding={8}
            className={cn(
              'pointer-events-none z-[1200] max-w-xs rounded-md px-3 py-1.5 text-xs leading-relaxed ui-tooltip shadow-[var(--ui-shadow-overlay)]',
              props.tone === 'light' ? 'border border-divider bg-paper text-ink' : 'bg-dark-base text-on-dark',
              props.className,
            )}
          >
            {props.content}
          </TooltipPrimitive.Content>
        </TooltipPrimitive.Portal>
      </TooltipPrimitive.Root>
    </TooltipPrimitive.Provider>
  );
};

export default Tooltip;
