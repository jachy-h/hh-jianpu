import React, { useCallback, useEffect, useRef, useState } from 'react';
import '@fontsource/orbitron/latin-800.css';
import { practiceEncouragementForCount } from '../../practiceConfig';

interface PracticeCountProps {
  readonly count: number;
}

const COUNT_UP_MS = 620;
const easeOutCubic = (progress: number) => 1 - (1 - progress) ** 3;

/**
 * 曲谱标题后的练习次数。
 * 数字使用游戏 HUD 风格的 Orbitron；首次出现和每次 hover 都会从 0 计数到目标值。
 */
const PracticeCount: React.FC<PracticeCountProps> = ({ count }) => {
  const [displayed, setDisplayed] = useState(0);
  const [encouragement, setEncouragement] = useState<string | null>(null);
  const frameRef = useRef<number | null>(null);
  const numberRef = useRef<HTMLSpanElement>(null);

  const animate = useCallback(() => {
    if (frameRef.current !== null) cancelAnimationFrame(frameRef.current);
    if (count <= 0) {
      setDisplayed(0);
      return;
    }
    if (typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) {
      setDisplayed(count);
      return;
    }
    const startedAt = performance.now();
    const tick = (now: number) => {
      const progress = Math.min(1, (now - startedAt) / COUNT_UP_MS);
      setDisplayed(progress >= 1 ? count : Math.max(0, Math.round(count * easeOutCubic(progress))));
      if (progress < 1) frameRef.current = requestAnimationFrame(tick);
      else frameRef.current = null;
    };
    frameRef.current = requestAnimationFrame(tick);
  }, [count]);

  useEffect(() => {
    animate();
    return () => {
      if (frameRef.current !== null) cancelAnimationFrame(frameRef.current);
    };
  }, [animate]);

  if (count <= 0) return null;

  // 重播 pop 动画但不重建节点，避免 hover 中的 DOM 替换引发指针 leave/enter 循环
  const restartPop = () => {
    const element = numberRef.current;
    if (!element) return;
    element.style.animation = 'none';
    void element.offsetWidth;
    element.style.animation = '';
  };

  const showTip = () => {
    setEncouragement(practiceEncouragementForCount(count));
    restartPop();
    animate();
  };
  const hideTip = () => setEncouragement(null);

  return (
    <span
      className="relative inline-grid shrink-0 place-items-center"
      onMouseEnter={showTip}
      onMouseLeave={hideTip}
      onFocus={showTip}
      onBlur={hideTip}
      tabIndex={0}
      aria-label={`练习 ${count} 遍`}
    >
      {/*
        用最终数字作为不可见的占位，保证 hover 时数字从 0 计数、且 pop 动画缩放期间
        外层尺寸不变。否则指针可能因宽度/缩放变化短暂离开再进入，导致计数和 tooltip 反复重启。
      */}
      <span className="practice-count-sizer col-start-1 row-start-1" aria-hidden="true">
        {count}
      </span>
      <span ref={numberRef} className="practice-count col-start-1 row-start-1" aria-hidden="true">{displayed}</span>
      {encouragement && (
        <span
          role="tooltip"
          className="pointer-events-none absolute bottom-full left-1/2 z-30 mb-1.5 -translate-x-1/2 whitespace-nowrap rounded-md bg-stone-800 px-2.5 py-1 text-[11px] font-normal text-white shadow-lg"
        >
          练习 {count} 遍 · {encouragement}
        </span>
      )}
    </span>
  );
};

export default PracticeCount;
