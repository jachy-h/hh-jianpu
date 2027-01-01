import React, { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import { Input } from './shadcn';

export interface TagComboboxProps {
  readonly placeholder: string;
  /** 按输入内容搜索已有标签；空字符串应返回默认展示的已有标签列表。 */
  readonly searchTags: (query: string) => Promise<readonly string[]>;
  readonly exclude?: readonly string[];
  readonly maxTagLength: number;
  readonly maxTags?: number;
  readonly selectedCount?: number;
  readonly onPick: (tag: string) => void;
  readonly onClose?: () => void;
  readonly loadingText: string;
  readonly emptyText: string;
  readonly createLabel: (tag: string) => string;
  readonly invalidMessage: string;
  readonly optionsLabel?: string;
  readonly autoFocus?: boolean;
  readonly disabled?: boolean;
  readonly id?: string;
  readonly className?: string;
}

interface ComboboxOption {
  readonly kind: 'existing' | 'create';
  readonly value: string;
}

const CONTROL_CHAR_PATTERN = /[\p{Cc}\u2028\u2029]/u;

/** 全局标签组合框：输入搜索已有标签，并支持直接新增标签。 */
const TagCombobox: React.FC<TagComboboxProps> = ({
  placeholder,
  searchTags,
  exclude = [],
  maxTagLength,
  maxTags,
  selectedCount = 0,
  onPick,
  onClose,
  loadingText,
  emptyText,
  createLabel,
  invalidMessage,
  optionsLabel,
  autoFocus = false,
  disabled = false,
  id,
  className = '',
}) => {
  const generatedId = useId();
  const inputId = id ?? `${generatedId}-tag-combobox`;
  const listboxId = `${inputId}-listbox`;
  const rootRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const searchRef = useRef(searchTags);
  searchRef.current = searchTags;
  const requestRef = useRef(0);
  const skipInitialSearchRef = useRef(true);
  const [draft, setDraft] = useState('');
  const [results, setResults] = useState<readonly string[]>([]);
  const [loading, setLoading] = useState(true);
  const [activeIndex, setActiveIndex] = useState(0);

  const runSearch = useCallback((query: string) => {
    const requestId = requestRef.current + 1;
    requestRef.current = requestId;
    setLoading(true);
    void Promise.resolve(searchRef.current(query))
      .then((tags) => {
        if (requestRef.current !== requestId) return;
        setResults(Array.isArray(tags) ? tags : []);
      })
      .catch(() => {
        if (requestRef.current === requestId) setResults([]);
      })
      .finally(() => {
        if (requestRef.current === requestId) setLoading(false);
      });
  }, []);

  useEffect(() => {
    runSearch('');
    return () => { requestRef.current += 1; };
  }, [runSearch]);

  useEffect(() => {
    if (skipInitialSearchRef.current) {
      skipInitialSearchRef.current = false;
      return;
    }
    const timer = window.setTimeout(() => {
      runSearch(draft.trim());
    }, 160);
    return () => window.clearTimeout(timer);
  }, [draft, runSearch]);

  useEffect(() => {
    const handlePointerDown = (event: PointerEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) onClose?.();
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      event.stopPropagation();
      onClose?.();
      inputRef.current?.focus();
    };
    document.addEventListener('pointerdown', handlePointerDown, true);
    document.addEventListener('keydown', handleKeyDown, true);
    return () => {
      document.removeEventListener('pointerdown', handlePointerDown, true);
      document.removeEventListener('keydown', handleKeyDown, true);
    };
  }, [onClose]);

  const excludedSet = useMemo(() => new Set(exclude), [exclude]);
  const trimmedDraft = draft.trim();
  const limitReached = typeof maxTags === 'number' && selectedCount >= maxTags;
  const invalidDraft = trimmedDraft !== ''
    && (CONTROL_CHAR_PATTERN.test(trimmedDraft) || Array.from(trimmedDraft).length > maxTagLength);
  const options = useMemo<readonly ComboboxOption[]>(() => {
    if (loading || invalidDraft || limitReached) return [];
    const existing = results.filter(tag => !excludedSet.has(tag));
    const list: ComboboxOption[] = existing.map(tag => ({ kind: 'existing', value: tag }));
    const exists = excludedSet.has(trimmedDraft) || results.includes(trimmedDraft);
    if (trimmedDraft !== '' && !exists) {
      list.unshift({ kind: 'create', value: trimmedDraft });
    }
    return list;
  }, [excludedSet, invalidDraft, limitReached, loading, results, trimmedDraft]);

  useEffect(() => {
    setActiveIndex(0);
  }, [draft, loading, results]);

  const handlePick = useCallback((tag: string) => {
    if (disabled) return;
    onPick(tag);
    setDraft('');
    setActiveIndex(0);
    inputRef.current?.focus();
  }, [disabled, onPick]);

  const handleKeyDown = (event: React.KeyboardEvent<HTMLInputElement>) => {
    if (event.nativeEvent.isComposing) return;
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      setActiveIndex(index => Math.min(Math.max(options.length - 1, 0), index + 1));
      return;
    }
    if (event.key === 'ArrowUp') {
      event.preventDefault();
      setActiveIndex(index => Math.max(0, index - 1));
      return;
    }
    if (event.key === 'Enter') {
      event.preventDefault();
      const option = options[activeIndex] ?? options[0];
      if (option) handlePick(option.value);
      return;
    }
    if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      onClose?.();
      inputRef.current?.focus();
    }
  };

  const showInvalid = !loading && (invalidDraft || limitReached);
  const showEmpty = !loading && !showInvalid && options.length === 0;

  return (
    <div ref={rootRef} className={`relative inline-flex ${className}`.trim()}>
      <Input
        ref={inputRef}
        id={inputId}
        role="combobox"
        aria-expanded="true"
        aria-controls={listboxId}
        aria-autocomplete="list"
        aria-activedescendant={options[activeIndex] ? `${listboxId}-option-${activeIndex}` : undefined}
        aria-invalid={showInvalid ? true : undefined}
        value={draft}
        placeholder={placeholder}
        autoFocus={autoFocus}
        autoComplete="off"
        disabled={disabled}
        className="h-8 w-40 px-2 py-1 text-sm"
        onChange={(event) => setDraft(event.target.value)}
        onKeyDown={handleKeyDown}
      />
      <div
        id={listboxId}
        role="listbox"
        aria-label={optionsLabel}
        className="absolute left-0 top-full z-30 mt-1 max-h-56 w-56 overflow-y-auto rounded-lg border border-divider bg-paper p-1 shadow-[var(--ui-shadow-overlay)]"
      >
        {loading && (
          <p role="status" className="px-2 py-1.5 text-xs leading-5 text-secondary">{loadingText}</p>
        )}
        {showInvalid && (
          <p role="alert" className="px-2 py-1.5 text-xs leading-5 text-error">{invalidMessage}</p>
        )}
        {showEmpty && (
          <p className="px-2 py-1.5 text-xs leading-5 text-secondary">{emptyText}</p>
        )}
        {!loading && !showInvalid && options.map((option, index) => {
          const active = index === activeIndex;
          return (
            <button
              key={`${option.kind}:${option.value}`}
              id={`${listboxId}-option-${index}`}
              type="button"
              role="option"
              aria-selected={active}
              disabled={disabled}
              onMouseDown={event => event.preventDefault()}
              onPointerEnter={() => setActiveIndex(index)}
              onClick={() => handlePick(option.value)}
              className={`flex w-full items-center gap-1.5 rounded-md px-2 py-1.5 text-left text-xs leading-5 transition-colors ${
                active ? 'bg-selection text-link' : 'text-ink hover:bg-selection'
              } disabled:cursor-not-allowed disabled:text-secondary`}
            >
              <span aria-hidden="true" className="shrink-0 text-secondary">
                {option.kind === 'create' ? '+' : '#'}
              </span>
              <span className="min-w-0 truncate">
                {option.kind === 'create' ? createLabel(option.value) : option.value}
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
};

export default TagCombobox;
