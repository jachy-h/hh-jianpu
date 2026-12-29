import { Button } from '../components/ui/shadcn';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { dashboardText as copy, type DashboardTocItem } from './dashboardConfig.js';
import { resolveActiveTocItem, type TocPosition } from './dashboardTocModel.js';

export interface DashboardTocProps {
  readonly items: readonly DashboardTocItem[];
}

export const DashboardToc: React.FC<DashboardTocProps> = ({ items }) => {
  const [open, setOpen] = useState(false);
  const [activeId, setActiveId] = useState<string | null>(() => items[0]?.id ?? null);
  const rootRef = useRef<HTMLElement | null>(null);

  const handleToggle = useCallback(() => {
    setOpen(previous => !previous);
  }, []);

  const handleSelect = useCallback((event: React.MouseEvent<HTMLAnchorElement>, id: string) => {
    const target = document.getElementById(id);
    if (!target) return;
    event.preventDefault();
    const scrollTarget = target.closest('section') ?? target;
    const reduceMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
    scrollTarget.scrollIntoView({
      behavior: reduceMotion ? 'auto' : 'smooth',
      block: 'start',
    });
    setActiveId(id);
    setOpen(false);
  }, []);

  useEffect(() => {
    if (!open) return undefined;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false);
    };
    const handlePointerDown = (event: PointerEvent) => {
      const root = rootRef.current;
      if (root && event.target instanceof Node && !root.contains(event.target)) {
        setOpen(false);
      }
    };
    document.addEventListener('keydown', handleKeyDown);
    document.addEventListener('pointerdown', handlePointerDown);
    return () => {
      document.removeEventListener('keydown', handleKeyDown);
      document.removeEventListener('pointerdown', handlePointerDown);
    };
  }, [open]);

  useEffect(() => {
    if (typeof window === 'undefined') return undefined;
    let frame = 0;
    const updateActive = () => {
      frame = 0;
      const entries: TocPosition[] = [];
      for (const item of items) {
        const element = document.getElementById(item.id);
        if (element) entries.push({ id: item.id, top: element.getBoundingClientRect().top });
      }
      const marker = Math.min(window.innerHeight * 0.3, 240);
      const atBottom = window.scrollY + window.innerHeight >= document.documentElement.scrollHeight - 4;
      const next = resolveActiveTocItem(entries, marker, atBottom);
      if (!next) return;
      setActiveId(previous => (previous === next ? previous : next));
    };
    const schedule = () => {
      if (frame) return;
      frame = window.requestAnimationFrame(updateActive);
    };
    updateActive();
    window.addEventListener('scroll', schedule, { passive: true });
    window.addEventListener('resize', schedule);
    const observer = typeof MutationObserver === 'undefined' ? null : new MutationObserver(schedule);
    const shell = document.querySelector('.comic-shell');
    if (shell) observer?.observe(shell, { childList: true });
    else observer?.observe(document.body, { childList: true });
    return () => {
      if (frame) window.cancelAnimationFrame(frame);
      window.removeEventListener('scroll', schedule);
      window.removeEventListener('resize', schedule);
      observer?.disconnect();
    };
  }, [items]);

  if (items.length === 0) return null;
  const currentId = items.some(item => item.id === activeId) ? activeId : items[0]?.id ?? null;

  return (
    <nav
      ref={rootRef}
      className={`comic-toc${open ? ' is-open' : ''}`}
      aria-label={copy.tocAriaLabel}
      data-dashboard-toc=""
    >
      <Button variant="unstyled"
        type="button"
        className="comic-toc-toggle"
        aria-label={copy.tocToggle}
        aria-expanded={open}
        aria-controls="dashboard-toc-list"
        onClick={handleToggle}
      >
        <span className="comic-toc-toggle-mark" aria-hidden="true" />
      </Button>
      <div id="dashboard-toc-list" className="comic-toc-panel">
        <p className="comic-toc-title">{copy.tocTitle}</p>
        <ol className="comic-toc-list">
          {items.map(item => (
            <li key={item.id}>
              <a
                href={`#${item.id}`}
                className="comic-toc-link"
                aria-current={currentId === item.id ? 'location' : undefined}
                onClick={event => handleSelect(event, item.id)}
              >
                {item.label}
              </a>
            </li>
          ))}
        </ol>
      </div>
    </nav>
  );
};
