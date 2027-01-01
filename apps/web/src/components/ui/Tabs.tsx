import * as TabsPrimitive from '@radix-ui/react-tabs';
import { forwardRef, type ComponentPropsWithoutRef, type ElementRef } from 'react';
import { cn } from './classNames';

export const Tabs = TabsPrimitive.Root;
export const TabsContent = TabsPrimitive.Content;

interface TabsVariant {
  variant?: 'default' | 'panel';
}

export const TabsList = forwardRef<ElementRef<typeof TabsPrimitive.List>, ComponentPropsWithoutRef<typeof TabsPrimitive.List> & TabsVariant>(
  function TabsList({ className, variant = 'default', ...props }, ref) {
    return <TabsPrimitive.List ref={ref} className={cn(
      variant === 'panel' ? 'inline-flex h-full items-stretch' : 'inline-flex min-h-9 items-center gap-0.5 rounded-md bg-control p-0.5 ring-1 ring-inset ring-divider',
      className,
    )} {...props} />;
  },
);

export const TabsTrigger = forwardRef<ElementRef<typeof TabsPrimitive.Trigger>, ComponentPropsWithoutRef<typeof TabsPrimitive.Trigger> & TabsVariant>(
  function TabsTrigger({ className, variant = 'default', ...props }, ref) {
    return (
      <TabsPrimitive.Trigger ref={ref} className={cn(
        'inline-flex items-center justify-center gap-1 whitespace-nowrap font-medium text-secondary outline-none transition-colors hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-brand data-[disabled]:text-secondary data-[disabled]:bg-disabled',
        variant === 'panel'
          ? 'hh-underline-tab h-full px-3 text-sm [--hh-underline-tab-color:var(--hh-text-primary)] aria-selected:text-ink'
          : 'h-8 max-md:min-h-10 rounded-md px-2 text-sm active:bg-selection-hover aria-selected:bg-selection aria-selected:text-link',
        className,
      )} {...props} />
    );
  },
);
