/**
 * 识谱入口：在顶栏展开「听音识谱」与「图片识谱」。
 */

import React, { useCallback, useEffect, useId, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { AudioLines, ChevronDown, ScanLine, ScanSearch } from 'lucide-react';
import { Button } from '../ui/shadcn';

interface ImageImportButtonProps {
  /** 打开现有图片识谱流程（识图弹窗）。 */
  onClick?: () => void;
  /** 在当前页面打开听音识谱弹窗。 */
  onAudioImport?: () => void;
  className?: string;
}

export const RECOGNITION_MENU_ITEMS = [
  { key: 'audio', label: '听音识谱', description: '录制或上传音频，识别为简谱' },
  { key: 'image', label: '图片识谱', description: '上传、拖拽或粘贴简谱图片' },
] as const;

/** 编辑器顶栏的识谱入口：听音识谱与图片识谱都在当前编辑页内打开对应弹窗。 */
export const ImageImportButton: React.FC<ImageImportButtonProps> = ({
  onClick,
  onAudioImport,
  className = '',
}) => {
  const [open, setOpen] = useState(false);
  const [initialFocus, setInitialFocus] = useState(0);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const itemRefs = useRef<(HTMLElement | null)[]>([]);
  const menuId = useId();
  const triggerId = useId();

  const close = useCallback((restoreFocus = false) => {
    setOpen(false);
    if (restoreFocus) triggerRef.current?.focus();
  }, []);

  useEffect(() => {
    if (!open) return;
    const handlePointerDown = (event: PointerEvent) => {
      const target = event.target as Node;
      if (triggerRef.current?.contains(target) || menuRef.current?.contains(target)) return;
      close();
    };
    document.addEventListener('pointerdown', handlePointerDown, true);
    return () => document.removeEventListener('pointerdown', handlePointerDown, true);
  }, [open, close]);

  useEffect(() => {
    if (!open) return;
    itemRefs.current[initialFocus]?.focus();
  }, [open, initialFocus]);

  const handleTriggerClick = () => {
    if (open) {
      close();
    } else {
      setInitialFocus(0);
      setOpen(true);
    }
  };

  const handleTriggerKeyDown = (event: React.KeyboardEvent<HTMLButtonElement>) => {
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      setInitialFocus(0);
      setOpen(true);
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      setInitialFocus(RECOGNITION_MENU_ITEMS.length - 1);
      setOpen(true);
    } else if (event.key === 'Escape' && open) {
      event.preventDefault();
      close();
    }
  };

  const handleMenuKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
    const current = itemRefs.current.findIndex((node) => node === document.activeElement);
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp' || event.key === 'Home' || event.key === 'End') {
      event.preventDefault();
      let next = current;
      if (event.key === 'ArrowDown') next = current < 0 ? 0 : (current + 1) % RECOGNITION_MENU_ITEMS.length;
      else if (event.key === 'ArrowUp') next = current < 0 ? RECOGNITION_MENU_ITEMS.length - 1 : (current - 1 + RECOGNITION_MENU_ITEMS.length) % RECOGNITION_MENU_ITEMS.length;
      else if (event.key === 'Home') next = 0;
      else next = RECOGNITION_MENU_ITEMS.length - 1;
      itemRefs.current[next]?.focus();
    } else if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      close(true);
    } else if (event.key === 'Tab') {
      event.preventDefault();
      close(true);
    }
  };

  const itemClass = 'group flex w-full items-start gap-3 rounded-md px-3 py-2.5 text-left text-ink outline-none transition-colors hover:bg-selection focus-visible:bg-selection focus-visible:ring-2 focus-visible:ring-focus';
  const itemTitleClass = 'block text-sm font-medium text-ink transition-colors group-hover:text-link';
  const itemDescriptionClass = 'mt-0.5 block text-xs leading-5 text-secondary';
  const itemIconClass = 'grid size-9 shrink-0 place-items-center rounded-md bg-selection text-link transition-colors group-hover:bg-selection-hover';

  return (
    <div className={`relative inline-flex ${className}`.trim()}>
      <Button
        ref={triggerRef}
        variant="unstyled"
        size={null}
        type="button"
        id={triggerId}
        aria-label="识谱"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? menuId : undefined}
        data-active={open || undefined}
        onClick={handleTriggerClick}
        onKeyDown={handleTriggerKeyDown}
        className="topbar-action inline-flex h-8 max-md:h-10 max-md:min-w-10 shrink-0 select-none items-center justify-center gap-1.5 rounded-md px-2.5 text-sm font-medium text-secondary transition-colors duration-150 enabled:hover:bg-selection enabled:active:bg-selection-hover enabled:hover:text-link focus-visible:outline focus-visible:outline-2 focus-visible:outline-focus disabled:cursor-not-allowed disabled:bg-disabled disabled:text-muted"
      >
        <span aria-hidden="true" className="grid shrink-0 place-items-center">
          <ScanSearch size={16} />
        </span>
        <span className="hidden whitespace-nowrap md:inline">识谱</span>
        <ChevronDown
          size={13}
          aria-hidden="true"
          className={`shrink-0 transition-transform duration-[var(--hh-panel-duration)] ${open ? 'rotate-180' : ''}`}
        />
      </Button>
      {open && typeof document !== 'undefined' && createPortal(
        <div
          ref={menuRef}
          id={menuId}
          role="menu"
          aria-labelledby={triggerId}
          data-state="open"
          onKeyDown={handleMenuKeyDown}
          className="fixed z-[1200] w-[min(20rem,calc(100vw-1rem))] rounded-lg border border-divider bg-paper p-1.5 text-ink shadow-[var(--ui-shadow-overlay)]"
          style={(() => {
            const rect = triggerRef.current?.getBoundingClientRect();
            if (!rect) return { top: 0, left: 0, visibility: 'hidden' as const };
            const width = Math.min(320, window.innerWidth - 16);
            const left = Math.max(8, Math.min(rect.right - width, window.innerWidth - width - 8));
            return { top: rect.bottom + 8, left, width };
          })()}
        >
          <Button
            ref={(node) => { itemRefs.current[0] = node; }}
            variant="unstyled"
            size={null}
            type="button"
            role="menuitem"
            className={itemClass}
            onClick={() => {
              close();
              onAudioImport?.();
            }}
          >
            <span aria-hidden="true" className={itemIconClass}><AudioLines size={18} /></span>
            <span className="min-w-0">
              <span className={itemTitleClass}>{RECOGNITION_MENU_ITEMS[0].label}</span>
              <span className={itemDescriptionClass}>{RECOGNITION_MENU_ITEMS[0].description}</span>
            </span>
          </Button>
          <Button
            ref={(node) => { itemRefs.current[1] = node; }}
            variant="unstyled"
            size={null}
            type="button"
            role="menuitem"
            className={itemClass}
            onClick={() => {
              close();
              onClick?.();
            }}
          >
            <span aria-hidden="true" className={itemIconClass}><ScanLine size={18} /></span>
            <span className="min-w-0">
              <span className={itemTitleClass}>{RECOGNITION_MENU_ITEMS[1].label}</span>
              <span className={itemDescriptionClass}>{RECOGNITION_MENU_ITEMS[1].description}</span>
            </span>
          </Button>
        </div>,
        document.body,
      )}
    </div>
  );
};
