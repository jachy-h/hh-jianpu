import React, { useCallback, useEffect, useId, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useFloating, offset, flip, shift, autoUpdate } from '@floating-ui/react-dom';

export interface SelectOption<T extends string> {
  readonly value: T;
  readonly label: string;
  readonly hint?: string;
  readonly disabled?: boolean;
}

export interface SelectProps<T extends string> {
  readonly value: T;
  readonly options: readonly SelectOption<T>[];
  readonly onChange: (value: T) => void;
  /** 无可见标签时提供给读屏器的名称；外层已有 <label> 时可省略。 */
  readonly ariaLabel?: string;
  readonly placeholder?: string;
  readonly disabled?: boolean;
  readonly tone?: 'light' | 'dark';
  readonly size?: 'sm' | 'md';
  /** 弹层相对触发器的方向，默认向下；靠近视口底部时传 top。 */
  readonly placement?: 'top' | 'bottom';
  readonly align?: 'left' | 'right';
  readonly className?: string;
  readonly id?: string;
}

const TONE_CLASSES = {
  light: {
    trigger: 'border-control-border bg-paper text-ink enabled:hover:bg-selection enabled:active:bg-selection-hover focus-visible:outline-focus disabled:bg-disabled disabled:text-muted',
    menu: 'border-divider bg-paper text-ink',
    option: 'text-ink',
    optionHighlighted: 'bg-canvas',
    optionSelected: 'bg-selection text-ink',
    check: 'text-link',
    hint: 'text-secondary',
  },
  dark: {
    trigger: 'border-dark-border bg-dark-panel text-on-dark enabled:hover:bg-dark-hover enabled:active:bg-dark-base focus-visible:outline-dark-focus disabled:bg-dark-base disabled:text-dark-muted',
    menu: 'border-dark-border bg-dark-panel text-on-dark',
    option: 'text-on-dark',
    optionHighlighted: 'bg-dark-hover',
    optionSelected: 'bg-dark-hover text-on-dark',
    check: 'text-dark-focus',
    hint: 'text-dark-muted',
  },
} as const;

const SIZE_CLASSES = {
  sm: 'min-h-8 gap-1.5 pl-2.5 pr-2 text-xs',
  md: 'min-h-10 gap-2 pl-3 pr-2.5 text-sm',
} as const;

const CHEVRON_SIZE_CLASSES = {
  sm: 'h-3.5 w-3.5',
  md: 'h-4 w-4',
} as const;

const ITEM_TEXT_CLASSES = {
  sm: 'text-xs',
  md: 'text-sm',
} as const;

/**
 * 统一下拉选择：自绘 listbox，避免原生 <option> 弹层无法跟随主题。
 * 触发器保留按钮语义，支持方向键、Home/End、Enter/Space、Escape 与首字母跳转。
 */
export const Select = <T extends string>({
  value,
  options,
  onChange,
  ariaLabel,
  placeholder = '请选择',
  disabled = false,
  tone = 'light',
  size = 'md',
  placement = 'bottom',
  align = 'left',
  className = '',
  id,
}: SelectProps<T>): React.ReactElement => {
  const [open, setOpen] = useState(false);
  const [highlighted, setHighlighted] = useState(0);
  const [portalTarget, setPortalTarget] = useState<HTMLElement | null>(null);
  const [triggerWidth, setTriggerWidth] = useState<number>();
  const wrapperRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const listRef = useRef<HTMLDivElement | null>(null);
  const listId = useId();
  const toneClasses = TONE_CLASSES[tone];
  const selectedIndex = options.findIndex(option => option.value === value);
  const selected = selectedIndex >= 0 ? options[selectedIndex] : undefined;

  // 菜单用 fixed + Portal 挂在最近的弹窗根节点上，避免被可滚动表单容器裁切。
  const { x, y, strategy, refs } = useFloating({
    placement: `${placement === 'top' ? 'top' : 'bottom'}-${align === 'right' ? 'end' : 'start'}`,
    strategy: 'fixed',
    middleware: [offset(6), flip(), shift({ padding: 8 })],
    whileElementsMounted: autoUpdate,
  });

  useEffect(() => {
    refs.setReference(triggerRef.current);
  }, [refs]);

  const setMenuRef = useCallback((node: HTMLDivElement | null) => {
    listRef.current = node;
    refs.setFloating(node);
  }, [refs]);

  const optionId = (index: number): string => `${listId}-option-${index}`;

  const firstEnabledIndex = useCallback((): number => {
    const index = options.findIndex(option => !option.disabled);
    return index >= 0 ? index : 0;
  }, [options]);

  const closeMenu = useCallback((focusTrigger = true): void => {
    setOpen(false);
    if (focusTrigger) window.requestAnimationFrame(() => triggerRef.current?.focus());
  }, []);

  const openMenu = useCallback((): void => {
    const trigger = triggerRef.current;
    const dialog = trigger?.closest('dialog, [role="dialog"]');
    setPortalTarget(dialog instanceof HTMLElement ? dialog : document.body);
    setTriggerWidth(trigger?.offsetWidth);
    setHighlighted(selectedIndex >= 0 ? selectedIndex : firstEnabledIndex());
    setOpen(true);
  }, [firstEnabledIndex, selectedIndex]);

  const choose = useCallback((option: SelectOption<T> | undefined): void => {
    if (!option || option.disabled) return;
    onChange(option.value);
    closeMenu();
  }, [closeMenu, onChange]);

  const moveHighlight = useCallback((delta: number): void => {
    if (!options.length) return;
    setHighlighted(current => {
      let next = current;
      for (let step = 0; step < options.length; step += 1) {
        next = (next + delta + options.length) % options.length;
        if (!options[next].disabled) return next;
      }
      return current;
    });
  }, [options]);

  const jumpToEdge = useCallback((edge: 'first' | 'last'): void => {
    if (edge === 'first') {
      setHighlighted(firstEnabledIndex());
      return;
    }
    for (let index = options.length - 1; index >= 0; index -= 1) {
      if (!options[index].disabled) {
        setHighlighted(index);
        return;
      }
    }
  }, [firstEnabledIndex, options]);

  useEffect(() => {
    if (!open) return;
    const handlePointerDown = (event: PointerEvent): void => {
      const target = event.target as Node;
      if (!wrapperRef.current?.contains(target) && !listRef.current?.contains(target)) setOpen(false);
    };
    document.addEventListener('pointerdown', handlePointerDown);
    return () => document.removeEventListener('pointerdown', handlePointerDown);
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const handleEscape = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') closeMenu();
    };
    document.addEventListener('keydown', handleEscape);
    return () => document.removeEventListener('keydown', handleEscape);
  }, [open, closeMenu]);

  useEffect(() => {
    if (!open) return;
    listRef.current
      ?.querySelector<HTMLElement>(`[data-select-index="${highlighted}"]`)
      ?.scrollIntoView({ block: 'nearest' });
  }, [open, highlighted]);

  const handleKeyDown = (event: React.KeyboardEvent<HTMLDivElement>): void => {
    if (disabled) return;
    if (event.key === 'Tab') {
      if (open) setOpen(false);
      return;
    }
    if (!open) {
      if (event.key === 'ArrowDown' || event.key === 'ArrowUp' || event.key === 'Enter' || event.key === ' ') {
        event.preventDefault();
        openMenu();
      }
      return;
    }
    switch (event.key) {
      case 'Escape':
        event.preventDefault();
        closeMenu();
        break;
      case 'ArrowDown':
        event.preventDefault();
        moveHighlight(1);
        break;
      case 'ArrowUp':
        event.preventDefault();
        moveHighlight(-1);
        break;
      case 'Home':
        event.preventDefault();
        jumpToEdge('first');
        break;
      case 'End':
        event.preventDefault();
        jumpToEdge('last');
        break;
      case 'Enter':
      case ' ':
        event.preventDefault();
        choose(options[highlighted]);
        break;
      default: {
        if (event.key.length !== 1 || event.key === ' ') break;
        const query = event.key.toLocaleLowerCase();
        const start = highlighted + 1;
        for (let step = 0; step < options.length; step += 1) {
          const index = (start + step) % options.length;
          const option = options[index];
          if (!option.disabled && option.label.toLocaleLowerCase().startsWith(query)) {
            setHighlighted(index);
            break;
          }
        }
      }
    }
  };

  const menu = open ? (
    <div
      ref={setMenuRef}
      id={listId}
      role="listbox"
      aria-label={ariaLabel}
      style={{ position: strategy, top: y ?? 0, left: x ?? 0, minWidth: triggerWidth }}
      className={`z-50 max-h-[min(18rem,50vh)] w-max max-w-[min(22rem,calc(100vw-2rem))] overflow-y-auto rounded-md border p-1 shadow-sm ${toneClasses.menu}`}
    >
      {options.map((option, index) => {
        const active = option.value === value;
        const highlightedRow = index === highlighted;
        return (
          <div
            key={option.value}
            id={optionId(index)}
            role="option"
            aria-selected={active}
            aria-disabled={option.disabled || undefined}
            data-select-index={index}
            onMouseDown={event => event.preventDefault()}
            onMouseEnter={() => setHighlighted(index)}
            onClick={() => choose(option)}
            className={`flex w-full items-center justify-between gap-3 rounded-lg px-2.5 py-2 text-left transition-colors ${
              option.disabled
                ? 'cursor-not-allowed opacity-40'
                : active
                  ? `cursor-pointer font-medium ${toneClasses.optionSelected}`
                  : `cursor-pointer ${toneClasses.option} ${highlightedRow ? toneClasses.optionHighlighted : ''}`
            } ${ITEM_TEXT_CLASSES[size]}`}
          >
            <span className="min-w-0">
              <span className="block truncate">{option.label}</span>
              {option.hint && <span className={`mt-0.5 block text-[11px] font-normal ${toneClasses.hint}`}>{option.hint}</span>}
            </span>
            {active && (
              <svg
                aria-hidden="true"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2.4"
                className={`h-4 w-4 shrink-0 ${toneClasses.check}`}
              >
                <path d="m5 12 4.5 4.5L19 7" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
            )}
          </div>
        );
      })}
      {options.length === 0 && <div className={`px-2.5 py-2 text-xs ${toneClasses.hint}`}>无可选项</div>}
    </div>
  ) : null;

  return (
    <div
      ref={wrapperRef}
      className={`relative inline-flex ${className}`}
      onKeyDown={handleKeyDown}
    >
      <button
        ref={triggerRef}
        id={id}
        type="button"
        role="combobox"
        aria-label={ariaLabel}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={open ? listId : undefined}
        aria-activedescendant={open && options.length > 0 ? optionId(highlighted) : undefined}
        disabled={disabled}
        onClick={() => (open ? closeMenu() : openMenu())}
        className={`inline-flex w-full cursor-pointer items-center justify-between rounded-md border text-left transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 disabled:cursor-not-allowed ${SIZE_CLASSES[size]} ${toneClasses.trigger}`}
      >
        <span className="truncate">{selected?.label ?? placeholder}</span>
        <svg
          aria-hidden="true"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          className={`shrink-0 opacity-60 transition-transform duration-150 ${open ? 'rotate-180' : ''} ${CHEVRON_SIZE_CLASSES[size]}`}
        >
          <path d="m6 9 6 6 6-6" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </button>

      {menu && portalTarget && createPortal(menu, portalTarget)}
    </div>
  );
};

export default Select;
