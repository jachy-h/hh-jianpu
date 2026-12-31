import { Button } from '../components/ui/shadcn';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { dashboardText as copy, type DashboardTocItem } from './dashboardConfig.js';
import { resolveActiveTocItem, type TocPosition } from './dashboardTocModel.js';

export interface DashboardTocProps {
  readonly items: readonly DashboardTocItem[];
}

function sectionForId(id: string): string {
  if (id.includes('overview')) return 'overview';
  if (id.includes('product')) return 'product';
  if (id.includes('community')) return 'community';
  return 'site';
}

export const DashboardToc: React.FC<DashboardTocProps> = ({ items }) => {
  const [open, setOpen] = useState(true);
  const [activeId, setActiveId] = useState<string | null>(() => items[0]?.id ?? null);
  const rootRef = useRef<HTMLElement | null>(null);
  const currentId = items.some(item => item.id === activeId) ? activeId : items[0]?.id ?? null;
  const activeSection = currentId ? sectionForId(currentId) : null;
  const topItems = items.filter(item => !item.parentId);

  const handleToggle = useCallback(() => {
    setOpen(previous => !previous);
  }, []);

  const handleSelect = useCallback((event: React.MouseEvent<HTMLAnchorElement>, id: string) => {
    const target = document.getElementById(id);
    if (!target) return;
    event.preventDefault();
    const details = target.closest('details');
    if (details && !details.open) details.open = true;
    const hiddenAncestor = target.closest<HTMLElement>('[hidden]');
    if (hiddenAncestor?.id) {
      const trigger = document.querySelector<HTMLElement>(`[aria-controls="${hiddenAncestor.id}"]`);
      if (trigger && trigger.getAttribute('aria-expanded') === 'false') trigger.click();
    }
    const reduceMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
    const scroll = () => target.scrollIntoView({
      behavior: reduceMotion ? 'auto' : 'smooth',
      block: 'start',
    });
    setActiveId(id);
    setOpen(false);
    if (details || hiddenAncestor) {
      window.requestAnimationFrame(() => window.requestAnimationFrame(scroll));
    } else {
      scroll();
    }
  }, []);

  useEffect(() => {
    if (!open) return undefined;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false);
    };
    const handlePointerDown = (event: PointerEvent) => {
      if (window.matchMedia?.('(min-width: 1080px)').matches) return;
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
    const applyBackdropTint = () => {
      const sections: { key: string; element: Element }[] = [];
      for (const item of items) {
        if (item.parentId) continue;
        const element = document.getElementById(item.id);
        const section = element?.closest('section') ?? element;
        if (section) sections.push({ key: sectionForId(item.id), element: section });
      }
      const weights: Record<string, number> = { overview: 0, site: 0, product: 0, community: 0 };
      if (sections.length > 0) {
        const marker = Math.min(window.innerHeight * 0.3, 240);
        const zone = Math.max(160, Math.min(window.innerHeight * 0.45, 420));
        let current = 0;
        let blended = false;
        for (let index = 1; index < sections.length; index += 1) {
          const nextSection = sections[index];
          const currentSection = sections[current];
          if (!nextSection || !currentSection) break;
          const top = nextSection.element.getBoundingClientRect().top;
          const progress = Math.max(0, Math.min(1, (marker + zone - top) / zone));
          if (progress >= 1) {
            current = index;
            continue;
          }
          if (progress > 0) {
            weights[currentSection.key] = 1 - progress;
            weights[nextSection.key] = progress;
            blended = true;
          }
          break;
        }
        if (!blended) {
          const active = sections[current];
          if (active) weights[active.key] = 1;
        }
      } else {
        weights.overview = 1;
      }
      const rootStyle = document.documentElement.style;
      rootStyle.setProperty('--tint-overview-opacity', weights.overview.toFixed(3));
      rootStyle.setProperty('--tint-site-opacity', weights.site.toFixed(3));
      rootStyle.setProperty('--tint-product-opacity', weights.product.toFixed(3));
      rootStyle.setProperty('--tint-community-opacity', weights.community.toFixed(3));
    };
    const updateActive = () => {
      frame = 0;
      const entries: TocPosition[] = [];
      for (const item of items) {
        const element = document.getElementById(item.id);
        if (element && element.getClientRects().length > 0) {
          entries.push({ id: item.id, top: element.getBoundingClientRect().top });
        }
      }
      applyBackdropTint();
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
    const observerOptions: MutationObserverInit = {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ['open', 'hidden', 'aria-expanded'],
    };
    if (shell) observer?.observe(shell, observerOptions);
    else observer?.observe(document.body, observerOptions);
    return () => {
      if (frame) window.cancelAnimationFrame(frame);
      window.removeEventListener('scroll', schedule);
      window.removeEventListener('resize', schedule);
      observer?.disconnect();
    };
  }, [items]);

  useEffect(() => {
    if (typeof document === 'undefined') return undefined;
    document.documentElement.dataset.activeSection = activeSection ?? 'overview';
    return undefined;
  }, [activeSection]);

  if (items.length === 0) return null;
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
          {topItems.map(item => {
            const children = items.filter(child => child.parentId === item.id);
            const section = sectionForId(item.id);
            return (
              <li key={item.id} className="comic-toc-group">
                <a
                  href={`#${item.id}`}
                  className={`comic-toc-link comic-toc-link--top${activeSection === section && currentId !== item.id ? ' comic-toc-link--section-active' : ''}`}
                  data-section={section}
                  aria-current={currentId === item.id ? 'location' : undefined}
                  onClick={event => handleSelect(event, item.id)}
                >
                  {item.label}
                </a>
                {children.length > 0 && (
                  <ol className="comic-toc-sublist">
                    {children.map(child => (
                      <li key={child.id}>
                        <a
                          href={`#${child.id}`}
                          className="comic-toc-link comic-toc-link--sub"
                          data-section={section}
                          aria-current={currentId === child.id ? 'location' : undefined}
                          onClick={event => handleSelect(event, child.id)}
                        >
                          {child.label}
                        </a>
                      </li>
                    ))}
                  </ol>
                )}
              </li>
            );
          })}
        </ol>
      </div>
    </nav>
  );
};
