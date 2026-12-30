import { useState, type ReactElement } from 'react';
import * as SelectPrimitive from '@radix-ui/react-select';
import { Check, ChevronDown, ChevronUp } from 'lucide-react';
import { cn } from './classNames';

export interface SelectOption<T extends string> {
  readonly value: T;
  readonly label: string;
  readonly hint?: string;
  readonly group?: string;
  readonly disabled?: boolean;
}

export interface SelectProps<T extends string> {
  readonly value: T;
  readonly options: readonly SelectOption<T>[];
  readonly onChange: (value: T) => void;
  readonly ariaLabel?: string;
  readonly placeholder?: string;
  readonly disabled?: boolean;
  readonly tone?: 'light' | 'dark';
  readonly size?: 'sm' | 'md';
  readonly placement?: 'top' | 'bottom';
  readonly align?: 'left' | 'right';
  readonly className?: string;
  readonly id?: string;
}

/** Radix 为各选项保留键盘导航和读屏语义。 */
export function Select<T extends string>({
  value, options, onChange, ariaLabel, placeholder = '请选择', disabled,
  tone = 'light', size = 'md', placement = 'bottom', align = 'left', className, id,
}: SelectProps<T>): ReactElement {
  const [trigger, setTrigger] = useState<HTMLButtonElement | null>(null);
  const dialog = trigger?.closest('dialog[open]');
  const selected = options.find(option => option.value === value);
  const groups = [...new Set(options.flatMap(option => option.group ? [option.group] : []))];
  const dark = tone === 'dark';
  const renderOption = (option: SelectOption<T>) => (
    <SelectPrimitive.Item
      key={option.value}
      value={'option:' + option.value}
      disabled={option.disabled}
      textValue={option.label}
      className={cn(
        'relative flex cursor-default select-none items-center gap-2 rounded-sm py-1.5 pl-2 pr-8 text-sm outline-none data-[disabled]:pointer-events-none data-[disabled]:text-secondary data-[disabled]:bg-disabled',
        dark ? 'data-[highlighted]:bg-dark-hover' : 'data-[highlighted]:bg-selection',
      )}
    >
      <SelectPrimitive.ItemText>{option.label}</SelectPrimitive.ItemText>
      {option.hint && <span className={cn('ml-auto text-xs', dark ? 'text-dark-muted' : 'text-secondary')}>{option.hint}</span>}
      <SelectPrimitive.ItemIndicator className="absolute right-2"><Check className="size-4" /></SelectPrimitive.ItemIndicator>
    </SelectPrimitive.Item>
  );

  // Radix 将空字符串保留给占位符。前缀也让空值保持可选。
  return (
    <SelectPrimitive.Root
      value={selected ? 'option:' + selected.value : ''}
      disabled={disabled}
      onValueChange={next => {
        const option = options.find(item => 'option:' + item.value === next);
        if (option) onChange(option.value);
      }}
    >
      <SelectPrimitive.Trigger
        data-hh-select=""
        ref={setTrigger}
        id={id}
        aria-label={ariaLabel}
        aria-haspopup="listbox"
        className={cn(
          'flex w-full items-center justify-between gap-2 rounded-md border px-3 outline-none transition-colors focus-visible:ring-2 focus-visible:ring-focus disabled:cursor-not-allowed disabled:opacity-100 disabled:text-secondary [&>span]:truncate',
          dark ? 'border-control-border bg-dark-panel text-on-dark hover:bg-dark-hover disabled:text-dark-muted' : 'border-control-border bg-paper text-ink hover:bg-canvas',
          size === 'sm' ? 'min-h-[var(--ui-height-small)] text-sm' : 'min-h-[var(--ui-height-control)] text-sm',
          className,
        )}
      >
        <SelectPrimitive.Value placeholder={placeholder}>{selected?.label}</SelectPrimitive.Value>
        <SelectPrimitive.Icon asChild><ChevronDown className="size-4 shrink-0 opacity-50" aria-hidden /></SelectPrimitive.Icon>
      </SelectPrimitive.Trigger>
      <SelectPrimitive.Portal container={dialog ?? undefined}>
        <SelectPrimitive.Content
          position="popper"
          side={placement}
          align={align === 'left' ? 'start' : 'end'}
          sideOffset={4}
          collisionPadding={8}
          className={cn(
            'relative z-[1100] max-h-[var(--radix-select-content-available-height)] min-w-[var(--radix-select-trigger-width)] overflow-hidden rounded-md border shadow-[var(--ui-shadow-overlay)]',
            dark ? 'border-control-border bg-dark-panel text-on-dark' : 'border-divider bg-paper text-ink',
          )}
        >
          <SelectPrimitive.ScrollUpButton className="flex justify-center py-1"><ChevronUp className="size-4" /></SelectPrimitive.ScrollUpButton>
          <SelectPrimitive.Viewport className="p-1">
            {options.filter(option => !option.group).map(renderOption)}
            {groups.map(group => (
              <SelectPrimitive.Group key={group}>
                <SelectPrimitive.Label className="px-2 py-1.5 text-xs font-semibold opacity-75">{group}</SelectPrimitive.Label>
                {options.filter(option => option.group === group).map(renderOption)}
              </SelectPrimitive.Group>
            ))}
          </SelectPrimitive.Viewport>
          <SelectPrimitive.ScrollDownButton className="flex justify-center py-1"><ChevronDown className="size-4" /></SelectPrimitive.ScrollDownButton>
        </SelectPrimitive.Content>
      </SelectPrimitive.Portal>
    </SelectPrimitive.Root>
  );
}

export default Select;
