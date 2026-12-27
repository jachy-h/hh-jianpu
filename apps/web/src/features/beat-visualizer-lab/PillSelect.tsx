import { AnimatePresence, motion } from 'motion/react';
import { useDialogFade } from '../../components/ui/useDialogFade';
import { Button } from '../../components/ui/shadcn';
import React, { useCallback, useEffect, useId, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useForcedLandscape } from './ForcedLandscapeContext';

export interface PillSelectOption<T extends string> {
  readonly value: T;
  readonly label: string;
  readonly hint?: string;
}

export interface PillSelectProps<T extends string> {
  readonly label: string;
  readonly value: T;
  readonly options: readonly PillSelectOption<T>[];
  readonly onChange: (value: T) => void;
  readonly disabled?: boolean;
  readonly className?: string;
  readonly align?: 'left' | 'right';
  readonly placement?: 'top' | 'bottom';
}

export const ChevronIcon: React.FC<{ open: boolean }> = ({ open }) => (
  <svg
    viewBox="0 0 24 24"
    className={`h-3 w-3 shrink-0 text-secondary transition-transform duration-150 ${open ? 'rotate-180' : ''}`}
    fill="none"
    stroke="currentColor"
    strokeWidth="2"
    aria-hidden="true"
  >
    <path d="m6 9 6 6 6-6" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);

const CheckIcon: React.FC = () => (
  <svg viewBox="0 0 24 24" className="h-3.5 w-3.5 shrink-0 text-link" fill="none" stroke="currentColor" strokeWidth="2.2" aria-hidden="true">
    <path d="m5 12 4.5 4.5L19 7" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);

/**
 * 与场景一致的胶囊下拉框，替代原生 select。
 * 支持点击、方向键、Enter、Escape；弹出层向上展开，避免遮挡底部控制栏。
 */
export const PillSelect = <T extends string>({
  label,
  value,
  options,
  onChange,
  disabled = false,
  className = '',
  align = 'left',
  placement = 'top',
}: PillSelectProps<T>): React.ReactElement => {
  const [open, setOpen] = useState(false);
  const [highlighted, setHighlighted] = useState(0);
  const [isCompactViewport, setIsCompactViewport] = useState(false);
  const forcedLandscape = useForcedLandscape();
  const isMobile = isCompactViewport && !forcedLandscape;
  const wrapperRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const fade = useDialogFade();
  const sheetRef = useRef<HTMLDivElement>(null);
  const listID = useId();
  const selectedIndex = Math.max(0, options.findIndex((option) => option.value === value));
  const selected = options[selectedIndex] ?? options[0];

  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return;
    const media = window.matchMedia('(max-width: 639px)');
    const update = (): void => setIsCompactViewport(media.matches);
    update();
    media.addEventListener('change', update);
    return () => media.removeEventListener('change', update);
  }, []);

  const close = useCallback((focusButton = true): void => {
    setOpen(false);
    if (focusButton) window.requestAnimationFrame(() => buttonRef.current?.focus());
  }, []);

  const choose = useCallback(
    (option: PillSelectOption<T> | undefined): void => {
      if (!option) return;
      onChange(option.value);
      close();
    },
    [close, onChange],
  );

  useEffect(() => {
    if (!open || isMobile) return;
    const handlePointerDown = (event: PointerEvent): void => {
      if (!wrapperRef.current?.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener('pointerdown', handlePointerDown);
    return () => document.removeEventListener('pointerdown', handlePointerDown);
  }, [open, isMobile]);

  useEffect(() => {
    if (!open) return;
    const handleEscape = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') close();
    };
    document.addEventListener('keydown', handleEscape);
    return () => document.removeEventListener('keydown', handleEscape);
  }, [open, close]);

  useEffect(() => {
    if (open && isMobile) sheetRef.current?.focus();
  }, [open, isMobile]);

  useEffect(() => {
    if (open) setHighlighted(selectedIndex);
  }, [open, selectedIndex]);

  const handleKeyDown = (event: React.KeyboardEvent<HTMLDivElement>): void => {
    if (event.key === 'Escape') {
      event.preventDefault();
      close();
      return;
    }
    if (event.target !== buttonRef.current) return;
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      if (!open) {
        setOpen(true);
        setHighlighted(selectedIndex);
        return;
      }
      const delta = event.key === 'ArrowDown' ? 1 : -1;
      setHighlighted((current) => (current + delta + options.length) % options.length);
      return;
    }
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      if (open) choose(options[highlighted]);
      else {
        setOpen(true);
        setHighlighted(selectedIndex);
      }
    }
  };

  const renderOptions = (): React.ReactNode =>
    options.map((option, index) => {
      const active = option.value === value;
      const rowBackground = index === highlighted
        ? 'bg-selection-hover'
        : active
          ? 'bg-selection'
          : 'bg-paper';
      return (
        <Button variant="unstyled" size={null}
          key={option.value}
          type="button"
          role="option"
          aria-selected={active}
          onMouseEnter={() => setHighlighted(index)}
          onClick={() => choose(option)}
          className={`flex w-full items-center justify-between gap-4 rounded-md px-3 py-2 text-left transition ${rowBackground} ${
            active ? 'text-ink' : 'text-secondary'
          } hover:bg-selection-hover`}
        >
          <span className="min-w-0">
            <span className="block text-xs font-semibold">{option.label}</span>
            {option.hint && <span className="mt-0.5 hidden text-[10px] font-normal text-secondary sm:block">{option.hint}</span>}
          </span>
          {active && <CheckIcon />}
        </Button>
      );
    });

  return (
    <div ref={wrapperRef} className="relative" onKeyDown={handleKeyDown}>
      <Button variant="unstyled" size={null}
        ref={buttonRef}
        type="button"
        aria-label={label}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={open ? listID : undefined}
        disabled={disabled}
        onClick={() => setOpen((current) => !current)}
        className={`inline-flex h-9 items-center gap-1.5 whitespace-nowrap field-control px-2.5 text-xs font-medium disabled:cursor-not-allowed sm:px-3 ${className}`}
      >
        <span>{selected?.label}</span>
        <ChevronIcon open={open} />
      </Button>

      {isMobile && typeof document !== 'undefined' &&
        createPortal(
          <AnimatePresence>
          {open && <motion.div {...fade}
            className="fixed inset-0 z-[60] flex items-end justify-center bg-scrim/30 p-3"
            onPointerDown={(event) => {
              if (event.target === event.currentTarget) close();
            }}
          >
            <div
              ref={sheetRef}
              tabIndex={-1}
              className="w-full max-w-sm overflow-hidden rounded-lg border border-divider bg-paper outline-none"
            >
              <div className="flex items-center justify-between px-4 pb-1 pt-3">
                <span className="text-[10px] font-semibold uppercase tracking-[0.22em] text-secondary">{label}</span>
                <Button variant="unstyled" size={null}
                  type="button"
                  aria-label="关闭"
                  onClick={() => close()}
                  className="grid h-7 w-7 place-items-center rounded-full text-secondary transition hover:bg-selection hover:text-ink"
                >
                  ×
                </Button>
              </div>
              <div
                id={listID}
                role="listbox"
                aria-label={label}
                className="max-h-[min(58vh,26rem)] space-y-0.5 overflow-y-auto p-1.5 pt-0"
              >
                {renderOptions()}
              </div>
            </div>
          </motion.div>}
          </AnimatePresence>,
          document.fullscreenElement instanceof HTMLElement ? document.fullscreenElement : document.body,
        )}

      {open && !isMobile && (
        <div
          id={listID}
          role="listbox"
          aria-label={label}
          className={`absolute z-50 min-w-full w-max max-w-[min(18rem,calc(100vw-2rem))] space-y-0.5 overflow-y-auto rounded-md border border-divider bg-paper p-1.5 shadow-sm ${
            placement === 'bottom'
              ? `top-full mt-2 ${forcedLandscape ? 'max-h-[min(20rem,50vw)]' : 'max-h-[min(20rem,50vh)]'}`
              : `bottom-full mb-2 ${forcedLandscape ? 'max-h-[min(16rem,60vw)]' : 'max-h-[min(16rem,48vh)]'}`
          } ${align === 'right' ? 'right-0' : 'left-0'}`}
        >
          {renderOptions()}
        </div>
      )}
    </div>
  );
};

export default PillSelect;
