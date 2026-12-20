import React, { useCallback, useId, useRef, useState } from 'react';
import Tag from './Tag';
import { isTagCommitKey, mergeTagDraft } from './tagInputUtils';

export interface TagInputProps {
  readonly label: string;
  readonly value: readonly string[];
  readonly onChange: (tags: string[]) => void;
  readonly maxTags: number;
  readonly maxTagLength: number;
  /** 校验失败时展示的提示文案。 */
  readonly invalidMessage: string;
  /** 生成单个标签删除按钮的无障碍名称。 */
  readonly removeLabel: (tag: string) => string;
  /** 草稿校验失败或恢复合法时通知父组件，用于阻止提交未确认的非法标签。 */
  readonly onInvalidChange?: (invalid: boolean) => void;
  /** 可一键添加的推荐标签，已添加的标签自动隐藏。 */
  readonly suggestions?: readonly string[];
  readonly suggestionsLabel?: string;
  /** 输入后搜索到的已有标签候选；已添加的标签自动隐藏。 */
  readonly matches?: readonly string[];
  /** 设置后展示已有标签候选区域。 */
  readonly matchesLabel?: string;
  readonly matchesLoading?: boolean;
  readonly matchesSearchingMessage?: string;
  readonly matchesEmptyMessage?: string;
  /** 草稿变化时通知父组件，用于实时搜索已有标签。 */
  readonly onDraftChange?: (draft: string) => void;
  /** 生成推荐标签按钮的无障碍名称。 */
  readonly addLabel?: (tag: string) => string;
  readonly placeholder?: string;
  readonly hint?: string;
  /** 挂载后自动聚焦标签输入框。 */
  readonly autoFocus?: boolean;
  readonly disabled?: boolean;
  readonly id?: string;
  readonly className?: string;
}

/**
 * 统一的标签输入组件：参考邮箱收件人输入，已确认的标签以统一平面票签留在输入框内，
 * 回车、空格、逗号或失焦时确认，输入框为空时按退格删除最后一个，点标签上的关闭按钮删除指定标签。
 */
export const TagInput: React.FC<TagInputProps> = ({
  label,
  value,
  onChange,
  maxTags,
  maxTagLength,
  invalidMessage,
  removeLabel,
  onInvalidChange,
  suggestions,
  suggestionsLabel,
  matches,
  matchesLabel,
  matchesLoading = false,
  matchesSearchingMessage,
  matchesEmptyMessage,
  onDraftChange,
  addLabel,
  placeholder,
  hint,
  autoFocus = false,
  disabled = false,
  id,
  className = '',
}) => {
  const generatedId = useId();
  const inputId = id ?? `${generatedId}-tag-input`;
  const descriptionId = `${inputId}-description`;
  const inputRef = useRef<HTMLInputElement>(null);
  const [draft, setDraft] = useState('');
  const [invalid, setInvalid] = useState(false);

  const commitDraft = useCallback(() => {
    if (disabled) return;
    if (!draft.trim()) {
      setDraft('');
      setInvalid(false);
      onInvalidChange?.(false);
      onDraftChange?.('');
      return;
    }
    const result = mergeTagDraft(value, draft, maxTags, maxTagLength);
    if (!result.ok) {
      setInvalid(true);
      onInvalidChange?.(true);
      return;
    }
    setInvalid(false);
    onInvalidChange?.(false);
    setDraft('');
    onDraftChange?.('');
    if (result.tags.length !== value.length || result.tags.some((tag, index) => tag !== value[index])) {
      onChange(result.tags);
    }
  }, [disabled, draft, maxTagLength, maxTags, onChange, onDraftChange, onInvalidChange, value]);

  const handleRemove = useCallback((index: number) => {
    if (disabled) return;
    setInvalid(false);
    onInvalidChange?.(false);
    onChange(value.filter((_, current) => current !== index));
    inputRef.current?.focus();
  }, [disabled, onChange, onInvalidChange, value]);

  const handleAddSuggestion = useCallback((tag: string) => {
    if (disabled || value.includes(tag) || value.length >= maxTags) return;
    if (Array.from(tag).length > maxTagLength) return;
    setDraft('');
    if (invalid) {
      setInvalid(false);
      onInvalidChange?.(false);
    }
    onDraftChange?.('');
    onChange([...value, tag]);
    inputRef.current?.focus();
  }, [disabled, invalid, maxTagLength, maxTags, onChange, onDraftChange, onInvalidChange, value]);

  const handleKeyDown = (event: React.KeyboardEvent<HTMLInputElement>) => {
    if (event.nativeEvent.isComposing) return;
    if (isTagCommitKey(event.key)) {
      event.preventDefault();
      commitDraft();
      return;
    }
    if (event.key === 'Backspace' && draft === '' && value.length > 0) {
      event.preventDefault();
      setInvalid(false);
      onInvalidChange?.(false);
      onChange(value.slice(0, -1));
    }
  };

  const handleContainerMouseDown = (event: React.MouseEvent<HTMLDivElement>) => {
    if (disabled || event.target === inputRef.current) return;
    if (event.target instanceof HTMLElement && event.target.closest('button')) return;
    event.preventDefault();
    inputRef.current?.focus();
  };

  const showError = invalid && !disabled;
  const visibleMatches = (matches ?? []).filter(tag => !value.includes(tag));
  const showMatches = Boolean(matchesLabel) && (
    matchesLoading || visibleMatches.length > 0 || (draft.trim() !== '' && Boolean(matchesEmptyMessage))
  );
  const visibleSuggestions = (suggestions ?? []).filter(
    tag => !value.includes(tag) && !visibleMatches.includes(tag),
  );

  return (
    <div className={`block space-y-1 text-sm ${className}`.trim()}>
      <label htmlFor={inputId} className="block">{label}</label>
      <div
        className={`field-control flex min-h-[38px] w-full flex-wrap items-center gap-1.5 px-2 py-1.5 transition-colors focus-within:outline focus-within:outline-2 focus-within:outline-focus ${
          disabled ? 'cursor-not-allowed bg-disabled' : 'cursor-text'
        }`}
        onMouseDown={handleContainerMouseDown}
      >
        {value.map((tag, index) => (
          <Tag
            key={`${tag}-${index}`}
            tag={tag}
            onRemove={() => handleRemove(index)}
            removeLabel={removeLabel(tag)}
            disabled={disabled}
          />
        ))}
        <input
          ref={inputRef}
          id={inputId}
          type="text"
          value={draft}
          autoFocus={autoFocus}
          disabled={disabled}
          placeholder={value.length >= maxTags ? undefined : placeholder}
          autoComplete="off"
          aria-invalid={showError ? true : undefined}
          aria-describedby={hint || showError ? descriptionId : undefined}
          className="min-w-[5.5rem] flex-1 border-0 bg-transparent px-1 py-0.5 text-sm text-ink outline-none placeholder:text-secondary focus:outline-none focus-visible:outline-none disabled:cursor-not-allowed disabled:bg-transparent"
          onChange={event => {
            setDraft(event.target.value);
            onDraftChange?.(event.target.value);
            if (invalid) {
              setInvalid(false);
              onInvalidChange?.(false);
            }
          }}
          onKeyDown={handleKeyDown}
          onBlur={event => {
            const related = event.relatedTarget;
            if (related instanceof HTMLElement && related.closest('[data-tag-suggestion]')) return;
            commitDraft();
          }}
        />
      </div>
      {showMatches && (
        <div className="flex flex-wrap items-center gap-1.5 pt-0.5" role="group" aria-label={matchesLabel}>
          {matchesLabel && <span className="text-xs leading-5 text-secondary">{matchesLabel}</span>}
          {matchesLoading ? (
            <span role="status" className="text-xs leading-5 text-secondary">{matchesSearchingMessage}</span>
          ) : visibleMatches.length > 0 ? (
            visibleMatches.map(tag => (
              <Tag
                key={tag}
                tag={tag}
                tone="add"
                onClick={() => handleAddSuggestion(tag)}
                ariaLabel={addLabel ? addLabel(tag) : tag}
                disabled={disabled || value.length >= maxTags}
              />
            ))
          ) : (
            <span className="text-xs leading-5 text-secondary">{matchesEmptyMessage}</span>
          )}
        </div>
      )}
      {showError ? (
        <p id={descriptionId} role="alert" className="text-xs leading-5 text-error">{invalidMessage}</p>
      ) : hint ? (
        <p id={descriptionId} className="text-xs leading-5 text-secondary">{hint}</p>
      ) : null}
      {visibleSuggestions.length > 0 && (
        <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
          {suggestionsLabel && <span className="text-xs leading-5 text-secondary">{suggestionsLabel}</span>}
          {visibleSuggestions.map(tag => (
            <Tag
              key={tag}
              tag={tag}
              tone="add"
              onClick={() => handleAddSuggestion(tag)}
              ariaLabel={addLabel ? addLabel(tag) : tag}
              disabled={disabled || value.length >= maxTags}
            />
          ))}
        </div>
      )}
    </div>
  );
};

export default TagInput;
