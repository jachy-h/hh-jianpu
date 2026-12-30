import * as Dialog from '@radix-ui/react-dialog';
import React, { forwardRef, useEffect } from 'react';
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

export const IconButton: React.FC<IconButtonProps> = ({
  icon, label, active = false, filled = false, tone = 'default', size = 'md', className, type = 'button', ...props
}) => (
  <button
    type={type}
    aria-label={label}
    aria-pressed={active || undefined}
    className={cx('m-icon-button', `m-icon-button--${size}`, `m-icon-button--${tone}`, active && 'is-active', className)}
    {...props}
  >
    <Icon name={icon} filled={filled} />
  </button>
);

export const Input = forwardRef<HTMLInputElement, React.InputHTMLAttributes<HTMLInputElement>>(({ className, ...props }, ref) => (
  <input ref={ref} className={cx('m-input', className)} {...props} />
));
Input.displayName = 'MInput';

export const Textarea = forwardRef<HTMLTextAreaElement, React.TextareaHTMLAttributes<HTMLTextAreaElement>>(({ className, ...props }, ref) => (
  <textarea ref={ref} className={cx('m-textarea', className)} {...props} />
));
Textarea.displayName = 'MTextarea';

export const Select = forwardRef<HTMLSelectElement, React.SelectHTMLAttributes<HTMLSelectElement>>(({ className, children, ...props }, ref) => (
  <select ref={ref} className={cx('m-select', className)} {...props}>{children}</select>
));
Select.displayName = 'MSelect';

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
  readonly open: boolean;
  readonly onOpenChange: (open: boolean) => void;
  readonly title: string;
  readonly children: React.ReactNode;
  readonly className?: string;
}

export const Sheet: React.FC<SheetProps> = ({ open, onOpenChange, title, children, className }) => (
  <Dialog.Root open={open} onOpenChange={onOpenChange}>
    <Dialog.Portal>
      <Dialog.Overlay className="m-sheet-backdrop" />
      <Dialog.Content className={cx('m-sheet-panel', className)} aria-describedby={undefined}>
        <div className="m-sheet-handle" aria-hidden="true" />
        <div className="m-sheet-head">
          <Dialog.Title className="m-sheet-title">{title}</Dialog.Title>
          <Dialog.Close asChild>
            <button type="button" className="m-icon-button m-icon-button--sm" aria-label="关闭">
              <Icon name="close" />
            </button>
          </Dialog.Close>
        </div>
        <div className="m-sheet-scroll">{children}</div>
      </Dialog.Content>
    </Dialog.Portal>
  </Dialog.Root>
);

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
