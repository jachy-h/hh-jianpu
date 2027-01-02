import * as Dialog from '@radix-ui/react-dialog';
import React, { forwardRef, useEffect, useRef } from 'react';
import type { MToastMessage } from '../types';

function cx(...values: (string | false | null | undefined)[]): string {
  return values.filter(Boolean).join(' ');
}

export interface IconProps {
  readonly name: string;
  readonly className?: string;
  readonly filled?: boolean;
}

export const Icon: React.FC<IconProps> = ({ name, className, filled = false }) => (
  <span
    className={cx('material-symbols-outlined m-icon', filled && 'm-icon--filled', className)}
    aria-hidden="true"
  >
    {name}
  </span>
);

export type ButtonVariant = 'primary' | 'secondary' | 'ghost' | 'accent' | 'danger';
export type ButtonSize = 'sm' | 'md' | 'lg';

export interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  readonly variant?: ButtonVariant;
  readonly size?: ButtonSize;
  readonly block?: boolean;
}

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(({
  variant = 'secondary',
  size = 'md',
  block = false,
  className,
  type = 'button',
  ...props
}, ref) => (
  <button
    ref={ref}
    type={type}
    className={cx('m-button', `m-button--${variant}`, `m-button--${size}`, block && 'm-button--block', className)}
    {...props}
  />
));
Button.displayName = 'MButton';

export interface IconButtonProps extends Omit<React.ButtonHTMLAttributes<HTMLButtonElement>, 'aria-label'> {
  readonly icon: string;
  readonly label: string;
  readonly active?: boolean;
  readonly filled?: boolean;
  readonly tone?: 'default' | 'primary' | 'danger' | 'muted';
  readonly size?: 'sm' | 'md';
}

export const IconButton = forwardRef<HTMLButtonElement, IconButtonProps>(({
  icon, label, active = false, filled = false, tone = 'default', size = 'md', className, type = 'button', ...props
}, ref) => (
  <button
    ref={ref}
    type={type}
    aria-label={label}
    aria-pressed={active || undefined}
    className={cx('m-icon-button', `m-icon-button--${size}`, `m-icon-button--${tone}`, active && 'is-active', className)}
    {...props}
  >
    <Icon name={icon} filled={filled} />
  </button>
));
IconButton.displayName = 'MIconButton';

export const Input = forwardRef<HTMLInputElement, React.InputHTMLAttributes<HTMLInputElement>>(({ className, ...props }, ref) => (
  <input ref={ref} className={cx('m-input', className)} {...props} />
));
Input.displayName = 'MInput';

export interface RangeControlProps {
  readonly id: string;
  readonly label: string;
  readonly value: number;
  readonly min: number;
  readonly max: number;
  readonly step?: number;
  readonly displayValue: string;
  readonly hint?: string;
  readonly onChange: (value: number) => void;
}

export const RangeControl: React.FC<RangeControlProps> = ({
  id, label, value, min, max, step = 1, displayValue, hint, onChange,
}) => (
  <section className="m-ctrl-section">
    <label className="m-ctrl-label" htmlFor={id}>
      <span>{label}</span>
      <strong>{displayValue}</strong>
    </label>
    <input
      id={id}
      className="m-range"
      type="range"
      min={min}
      max={max}
      step={step}
      value={value}
      onChange={event => onChange(Number(event.currentTarget.value))}
    />
    {hint && <p className="m-field-hint m-range-hint">{hint}</p>}
  </section>
);

export const Textarea = forwardRef<HTMLTextAreaElement, React.TextareaHTMLAttributes<HTMLTextAreaElement>>(({ className, ...props }, ref) => (
  <textarea ref={ref} className={cx('m-textarea', className)} {...props} />
));
Textarea.displayName = 'MTextarea';

export interface SwitchProps {
  readonly checked: boolean;
  readonly onChange: (checked: boolean) => void;
  readonly label: string;
  readonly disabled?: boolean;
}

export const Switch: React.FC<SwitchProps> = ({ checked, onChange, label, disabled = false }) => (
  <button
    type="button"
    role="switch"
    aria-checked={checked}
    aria-label={label}
    disabled={disabled}
    className={cx('m-switch', checked && 'is-on')}
    onClick={() => onChange(!checked)}
  >
    <span className="m-switch-thumb" aria-hidden="true" />
  </button>
);

export interface SegmentedControlProps<T extends string> {
  readonly value: T;
  readonly options: readonly { readonly id: T; readonly label: string }[];
  readonly onChange: (value: T) => void;
  readonly label: string;
  readonly className?: string;
}

export function SegmentedControl<T extends string>({
  value, options, onChange, label, className,
}: SegmentedControlProps<T>): React.ReactElement {
  return (
    <div className={cx('m-segmented', className)} role="group" aria-label={label}>
      {options.map(option => (
        <button
          key={option.id}
          type="button"
          className={cx('m-segment', value === option.id && 'is-active')}
          aria-pressed={value === option.id}
          onClick={() => onChange(option.id)}
        >
          {option.label}
        </button>
      ))}
    </div>
  );
}

export interface SheetProps {
  readonly placement?: 'bottom' | 'center' | 'top';
  readonly footer?: React.ReactNode;
  readonly initialFocusId?: string;
  readonly open: boolean;
  readonly onOpenChange: (open: boolean) => void;
  readonly title: string;
  readonly children: React.ReactNode;
  readonly className?: string;
}

export const Sheet: React.FC<SheetProps> = ({ open, onOpenChange, title, children, className, footer, initialFocusId, placement = 'bottom' }) => {
  const openerRef = useRef<HTMLElement | null>(null);

  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Portal>
        <Dialog.Overlay className="m-sheet-backdrop" />
        <Dialog.Content
          className={cx(
            'm-sheet-panel',
            placement === 'center' && 'm-sheet-panel--center',
            placement === 'top' && 'm-sheet-panel--top',
            className,
          )}
          aria-describedby={undefined}
          onOpenAutoFocus={event => {
            const active = document.activeElement;
            openerRef.current = active instanceof HTMLElement ? active : null;
            const initialControl = initialFocusId ? document.getElementById(initialFocusId) : null;
            if (initialControl) {
              event.preventDefault();
              initialControl.focus({ preventScroll: true });
            }
          }}
          onCloseAutoFocus={event => {
            event.preventDefault();
            const opener = openerRef.current;
            if (opener?.isConnected && !document.querySelector('.m-sheet-panel[data-state="open"]')) {
              opener.focus({ preventScroll: true });
            }
          }}
        >
          <div className="m-sheet-head">
            <Dialog.Title className="m-sheet-title">{title}</Dialog.Title>
            <Dialog.Close asChild>
              <IconButton icon="close" label="关闭" tone="muted" />
            </Dialog.Close>
          </div>
          <div className="m-sheet-scroll">{children}</div>
          {footer && <div className="m-sheet-footer">{footer}</div>}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
};

export interface ToastProps {
  readonly toast: MToastMessage | null;
  readonly onDismiss: (id: number) => void;
}

export const Toast: React.FC<ToastProps> = ({ toast, onDismiss }) => {
  useEffect(() => {
    if (!toast) return undefined;
    const timer = window.setTimeout(() => onDismiss(toast.id), 2600);
    return () => window.clearTimeout(timer);
  }, [toast, onDismiss]);
  return (
    <div className={cx('m-toast', toast && 'is-show')} role="status" aria-live="polite">
      {toast?.message ?? ''}
    </div>
  );
};

export interface EmptyStateProps {
  readonly icon: string;
  readonly title: string;
  readonly description: string;
  readonly action?: React.ReactNode;
}

export const EmptyState: React.FC<EmptyStateProps> = ({ icon, title, description, action }) => (
  <div className="m-empty">
    <span className="m-empty-icon"><Icon name={icon} /></span>
    <strong>{title}</strong>
    <p>{description}</p>
    {action}
  </div>
);

export const Spinner: React.FC<{ readonly label?: string }> = ({ label = '正在加载' }) => (
  <span className="m-spinner-wrap" role="status">
    <span className="m-spinner" aria-hidden="true" />
    <span>{label}</span>
  </span>
);
