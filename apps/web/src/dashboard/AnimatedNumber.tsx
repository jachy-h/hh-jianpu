import React, { useEffect, useRef, useState } from 'react';

function canAnimateNumbers(): boolean {
  return typeof window !== 'undefined'
    && typeof window.requestAnimationFrame === 'function'
    && typeof window.matchMedia === 'function'
    && !window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

interface AnimatedNumberProps {
  readonly value: number;
  readonly format: (value: number) => string;
  readonly durationMs?: number;
}

/**
 * 数字加载后从当前显示值缓动到目标值。
 *
 * SSR / 测试环境与减少动态效果偏好直接显示目标值，避免无障碍与快照测试抖动。
 */
export const AnimatedNumber: React.FC<AnimatedNumberProps> = ({
  value,
  format,
  durationMs = 760,
}) => {
  const [display, setDisplay] = useState<number>(() => (canAnimateNumbers() ? 0 : value));
  const currentRef = useRef(display);

  useEffect(() => {
    if (!canAnimateNumbers()) {
      currentRef.current = value;
      setDisplay(value);
      return;
    }
    const from = currentRef.current;
    if (from === value) {
      setDisplay(value);
      return;
    }
    const startedAt = performance.now();
    let frame = 0;
    const tick = (now: number) => {
      const progress = Math.min(1, Math.max(0, (now - startedAt) / durationMs));
      const eased = 1 - (1 - progress) ** 3;
      const next = progress >= 1 ? value : from + (value - from) * eased;
      currentRef.current = next;
      setDisplay(next);
      if (progress < 1) frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [durationMs, value]);

  return <span data-dashboard-count-up={value}>{format(display)}</span>;
};
