import { forwardRef, type ButtonHTMLAttributes, type HTMLAttributes, type InputHTMLAttributes, type TextareaHTMLAttributes } from 'react';
import { Slot } from '@radix-ui/react-slot';
import { cva, type VariantProps } from 'class-variance-authority';
import { cn } from './classNames';

const buttonVariants = cva(
  'inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-md ui-button-label transition-colors focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-focus disabled:pointer-events-none disabled:opacity-50',
  {
    variants: {
      variant: {
        default: 'primary-action shadow',
        outline: 'secondary-control shadow-sm',
        ghost: 'ghost-control',
        destructive: 'danger-action shadow-sm',
        unstyled: null,
      },
      size: {
        sm: 'min-h-[var(--ui-height-small)] px-2.5 py-1 text-xs',
        md: 'min-h-[var(--ui-height-control)] px-3 py-1.5',
        lg: 'min-h-[var(--ui-height-touch)] px-4 py-2',
        icon: 'size-[var(--ui-height-control)]',
      },
    },
    defaultVariants: { variant: 'default', size: 'md' },
  },
);

interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement>, VariantProps<typeof buttonVariants> {
  readonly asChild?: boolean;
}

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(function Button(
  { asChild, className, variant, size, ...props }, ref,
) {
  const Component = asChild ? Slot : 'button';
  return <Component ref={ref} data-ui-button="" className={cn(variant === 'unstyled' ? null : buttonVariants({ variant, size }), className) || undefined} {...props} />;
});

const fieldClass = 'field-control w-full min-w-0 bg-transparent px-3 py-1 text-sm shadow-sm outline-none placeholder:text-secondary disabled:cursor-not-allowed disabled:opacity-50';

export const Input = forwardRef<HTMLInputElement, InputHTMLAttributes<HTMLInputElement>>(function Input(
  { className, ...props }, ref,
) {
  return <input ref={ref} className={cn('h-9', fieldClass, className)} {...props} />;
});

export const Textarea = forwardRef<HTMLTextAreaElement, TextareaHTMLAttributes<HTMLTextAreaElement>>(function Textarea(
  { className, ...props }, ref,
) {
  return <textarea ref={ref} className={cn('min-h-16 py-2', fieldClass, className)} {...props} />;
});

interface CardProps extends HTMLAttributes<HTMLDivElement> {
  readonly asChild?: boolean;
}

export const Card = forwardRef<HTMLDivElement, CardProps>(function Card({ asChild, className, ...props }, ref) {
  const Component = asChild ? Slot : 'div';
  return <Component ref={ref} className={cn('rounded-lg border border-divider bg-paper text-ink shadow-[var(--ui-shadow-panel)]', className)} {...props} />;
});

export function Badge({ className, ...props }: HTMLAttributes<HTMLSpanElement>) {
  return <span className={cn('inline-flex items-center rounded-md border border-divider px-2 py-0.5 text-xs font-medium text-secondary', className)} {...props} />;
}
