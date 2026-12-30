import { ArrowUpToLine } from 'lucide-react';
import React, { useEffect, useState } from 'react';
import { Button } from './shadcn';

interface BackToTopProps {
  /** 省略时监听页面滚动。 */
  readonly scrollRef?: React.RefObject<HTMLElement>;
  readonly focusRef?: React.RefObject<HTMLElement>;
}

/** 当正文滚出一屏后，提供返回滚动容器顶部的操作。 */
const BackToTop: React.FC<BackToTopProps> = ({ scrollRef, focusRef }) => {
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    const scroller = scrollRef?.current ?? window;

    const updateVisibility = () => {
      const container = scrollRef?.current;
      setVisible(container ? container.scrollTop > container.clientHeight : window.scrollY > window.innerHeight);
    };
    updateVisibility();
    scroller.addEventListener('scroll', updateVisibility, { passive: true });
    window.addEventListener('resize', updateVisibility);
    return () => {
      scroller.removeEventListener('scroll', updateVisibility);
      window.removeEventListener('resize', updateVisibility);
    };
  }, [scrollRef]);

  const handleClick = () => {
    focusRef?.current?.focus({ preventScroll: true });
    const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const scroller = scrollRef?.current ?? window;
    scroller.scrollTo({ top: 0, behavior: reduceMotion ? 'instant' : 'smooth' });
  };

  if (!visible) return null;

  return (
    <Button
      type="button"
      variant="outline"
      size="lg"
      aria-label="返回顶部"
      onClick={handleClick}
      className="fixed bottom-[calc(1rem+env(safe-area-inset-bottom))] right-[calc(1rem+env(safe-area-inset-right))] z-20 w-[var(--ui-height-touch)] p-0 print:hidden"
    >
      <ArrowUpToLine size={18} aria-hidden />
    </Button>
  );
};

export default BackToTop;
