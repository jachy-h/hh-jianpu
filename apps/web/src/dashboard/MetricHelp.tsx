import { Button } from '../components/ui/shadcn';
import React, {
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
} from 'react';
import { createPortal } from 'react-dom';
import {
  getDashboardMetricInfo,
  type DashboardMetricInfo,
} from './dashboardMetricInfo.js';
import { formatSampleShortfall } from './dashboardShortfall.js';
import {
  placeMetricTooltip,
  type MetricTooltipPosition,
} from './metricTooltipPosition.js';

const useIsomorphicLayoutEffect = typeof window !== 'undefined' ? useLayoutEffect : useEffect;

function MetricTooltipContent({
  id,
  info,
  shortfall,
  sampleText,
  tooltipRef,
  position,
}: {
  readonly id: string;
  readonly info: DashboardMetricInfo;
  readonly shortfall?: number | null;
  readonly sampleText?: string;
  readonly tooltipRef: React.RefObject<HTMLDivElement>;
  readonly position: MetricTooltipPosition & { readonly ready: boolean };
}) {
  const shortfallText = formatSampleShortfall(shortfall);
  return (
    <div
      id={id}
      ref={tooltipRef}
      role="tooltip"
      className="comic-metric-tooltip"
      data-metric-tooltip=""
      data-placement={position.placement}
      style={{
        left: `${position.left}px`,
        top: `${position.top}px`,
        visibility: position.ready ? 'visible' : 'hidden',
      }}
    >
      <strong>{info.label}</strong>
      <div className="comic-metric-tooltip-section">
        <b>解释</b>
        <span>{info.explanation}</span>
      </div>
      <div className="comic-metric-tooltip-section">
        <b>计算方式</b>
        <span>{info.calculation}</span>
      </div>
      {sampleText && (
        <div className="comic-metric-tooltip-section comic-metric-tooltip-sample">
          <b>总样本</b>
          <span>{sampleText}</span>
        </div>
      )}
      {shortfallText && (
        <div className="comic-metric-tooltip-section comic-metric-tooltip-shortfall">
          <b>样本缺口</b>
          <span>{shortfallText}</span>
        </div>
      )}
    </div>
  );
}

function useMetricTooltip<T extends HTMLElement>(
  metric: string,
  shortfall?: number | null,
  sampleText?: string,
) {
  const info = getDashboardMetricInfo(metric);
  const [open, setOpen] = useState(false);
  const [position, setPosition] = useState<
    MetricTooltipPosition & { readonly ready: boolean }
  >({ left: 0, top: 0, placement: 'top', ready: false });
  const triggerRef = useRef<T>(null);
  const tooltipRef = useRef<HTMLDivElement>(null);
  const pointerTypeRef = useRef<string>('mouse');
  const tooltipId = useId();

  const setVisible = useCallback((next: boolean) => {
    setOpen(next);
    if (!next) {
      setPosition(previous => (previous.ready ? { ...previous, ready: false } : previous));
    }
  }, []);

  useIsomorphicLayoutEffect(() => {
    if (!open) return;
    const update = () => {
      const trigger = triggerRef.current;
      const tooltip = tooltipRef.current;
      if (!trigger || !tooltip) return;
      const triggerRect = trigger.getBoundingClientRect();
      const tooltipRect = tooltip.getBoundingClientRect();
      const next = placeMetricTooltip(
        {
          left: triggerRect.left,
          top: triggerRect.top,
          width: triggerRect.width,
          height: triggerRect.height,
        },
        { width: tooltipRect.width, height: tooltipRect.height },
        { width: window.innerWidth, height: window.innerHeight },
      );
      setPosition(previous => (
        previous.ready
          && previous.left === next.left
          && previous.top === next.top
          && previous.placement === next.placement
          ? previous
          : { ...next, ready: true }
      ));
    };
    update();
    window.addEventListener('resize', update);
    window.addEventListener('scroll', update, true);
    return () => {
      window.removeEventListener('resize', update);
      window.removeEventListener('scroll', update, true);
    };
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const handlePointerDown = (event: PointerEvent) => {
      const trigger = triggerRef.current;
      if (trigger && event.target instanceof Node && trigger.contains(event.target)) return;
      setVisible(false);
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setVisible(false);
    };
    document.addEventListener('pointerdown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('pointerdown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [open, setVisible]);

  const handlePointerEnter = useCallback((event: React.PointerEvent<HTMLElement>) => {
    if (!info) return;
    pointerTypeRef.current = event.pointerType || 'mouse';
    if (event.pointerType === 'touch') return;
    setVisible(true);
  }, [info, setVisible]);

  const handlePointerLeave = useCallback((event: React.PointerEvent<HTMLElement>) => {
    if (event.pointerType === 'touch') return;
    setVisible(false);
  }, [setVisible]);

  const handlePointerDown = useCallback((event: React.PointerEvent<HTMLElement>) => {
    event.stopPropagation();
    pointerTypeRef.current = event.pointerType || 'mouse';
    if (!info) return;
    if (event.pointerType === 'touch') {
      setVisible(!open);
    }
  }, [info, open, setVisible]);

  const handleFocus = useCallback(() => {
    if (!info) return;
    setVisible(true);
  }, [info, setVisible]);

  const handleBlur = useCallback(() => {
    setVisible(false);
  }, [setVisible]);

  const handleClick = useCallback((event: React.MouseEvent<HTMLElement>) => {
    event.stopPropagation();
  }, []);

  const handleKeyDown = useCallback((event: React.KeyboardEvent<HTMLElement>) => {
    if (event.key === 'Escape') {
      setVisible(false);
      return;
    }
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      event.stopPropagation();
      setVisible(!open);
    }
  }, [open, setVisible]);

  const tooltip = info && open && typeof document !== 'undefined'
    ? createPortal(
      <MetricTooltipContent
        id={tooltipId}
        info={info}
        shortfall={shortfall}
        sampleText={sampleText}
        tooltipRef={tooltipRef}
        position={position}
      />,
      document.body,
    )
    : null;

  return {
    info,
    open,
    tooltipId,
    triggerRef,
    tooltip,
    handlers: {
      onPointerEnter: handlePointerEnter,
      onPointerLeave: handlePointerLeave,
      onPointerDown: handlePointerDown,
      onFocus: handleFocus,
      onBlur: handleBlur,
      onClick: handleClick,
      onKeyDown: handleKeyDown,
    },
  };
}

/** 行内指标标签：显示标签文字与提示标记，悬停/聚焦/点按显示口径说明。 */
export const MetricHelp: React.FC<{
  readonly metric: string;
  readonly children: React.ReactNode;
  readonly className?: string;
  readonly shortfall?: number | null;
  readonly sampleText?: string;
}> = ({ metric, children, className, shortfall, sampleText }) => {
  const { info, open, tooltipId, triggerRef, tooltip, handlers } = useMetricTooltip<
    HTMLButtonElement
  >(metric, shortfall, sampleText);
  const classes = ['comic-metric-help', className].filter(Boolean).join(' ');
  return (
    <>
      <Button variant="unstyled"
        type="button"
        ref={triggerRef}
        className={classes}
        data-metric-help={metric}
        data-metric-shortfall={formatSampleShortfall(shortfall) ? shortfall : undefined}
        data-metric-sample={sampleText}
        data-metric-open={open ? 'true' : undefined}
        aria-label={info ? `${info.label}：查看解释与计算方式` : undefined}
        aria-describedby={open ? tooltipId : undefined}
        {...handlers}
      >
        <span className="comic-metric-help-text">{children}</span>
        <span className="comic-metric-help-mark" aria-hidden="true">?</span>
      </Button>
      {tooltip}
    </>
  );
};

/** 概览卡片容器：整张卡片作为悬停热区，聚焦或点按也能打开指标说明。 */
export const MetricCard: React.FC<{
  readonly metric: string;
  readonly className?: string;
  readonly children: React.ReactNode;
  readonly shortfall?: number | null;
  readonly sampleText?: string;
}> = ({ metric, className, children, shortfall, sampleText }) => {
  const { info, open, tooltipId, triggerRef, tooltip, handlers } = useMetricTooltip<
    HTMLDivElement
  >(metric, shortfall, sampleText);
  const classes = ['comic-metric-card', className].filter(Boolean).join(' ');
  return (
    <>
      <div
        ref={triggerRef}
        className={classes}
        data-metric-help={metric}
        data-metric-shortfall={formatSampleShortfall(shortfall) ? shortfall : undefined}
        data-metric-sample={sampleText}
        data-metric-open={open ? 'true' : undefined}
        role="group"
        tabIndex={0}
        aria-label={info ? `${info.label}：查看解释与计算方式` : undefined}
        aria-describedby={open ? tooltipId : undefined}
        {...handlers}
      >
        {children}
        <span className="comic-metric-card-mark" aria-hidden="true">?</span>
      </div>
      {tooltip}
    </>
  );
};
