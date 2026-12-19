import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { RefObject } from 'react';

/** 单个方块与列间距（px），用于按容器宽度计算能放下多少周。 */
export const PRACTICE_CALENDAR_CELL_SIZE = 10;
export const PRACTICE_CALENDAR_CELL_GAP = 2;
/** 左侧星期标签的固定占位宽度（px）。 */
export const PRACTICE_CALENDAR_WEEKDAY_LABEL_WIDTH = 16;
/** 极窄容器下至少保留的周数。 */
const MIN_WEEK_COUNT = 8;

const useIsomorphicLayoutEffect = typeof window !== 'undefined' ? useLayoutEffect : useEffect;

/**
 * 按容器宽度计算当前能展示的周数（不超过 maxWeekCount）。
 * 容器 ref 需绑定到网格外层的宽度参照元素上。
 */
export function useVisiblePracticeCalendarWeeks(maxWeekCount: number): {
  readonly containerRef: RefObject<HTMLDivElement>;
  readonly visibleWeekCount: number;
} {
  const containerRef = useRef<HTMLDivElement>(null);
  const [visibleWeekCount, setVisibleWeekCount] = useState(() => Math.max(0, maxWeekCount));

  useIsomorphicLayoutEffect(() => {
    const element = containerRef.current;
    if (!element || maxWeekCount <= 0) return;
    const measure = () => {
      const width = element.clientWidth;
      if (width <= 0) return;
      const stride = PRACTICE_CALENDAR_CELL_SIZE + PRACTICE_CALENDAR_CELL_GAP;
      const fit = Math.floor(
        (width - PRACTICE_CALENDAR_WEEKDAY_LABEL_WIDTH - PRACTICE_CALENDAR_CELL_GAP) / stride,
      );
      setVisibleWeekCount(Math.max(MIN_WEEK_COUNT, Math.min(maxWeekCount, fit)));
    };
    measure();
    if (typeof ResizeObserver === 'function') {
      const observer = new ResizeObserver(measure);
      observer.observe(element);
      return () => observer.disconnect();
    }
    window.addEventListener('resize', measure);
    return () => window.removeEventListener('resize', measure);
  }, [maxWeekCount]);

  return { containerRef, visibleWeekCount };
}
