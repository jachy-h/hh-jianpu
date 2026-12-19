import * as TabsPrimitive from '@radix-ui/react-tabs';
import { forwardRef, type ComponentPropsWithoutRef, type ElementRef } from 'react';
import { cn } from './classNames';

export const Tabs = TabsPrimitive.Root;
export const TabsContent = TabsPrimitive.Content;

export const TabsList = forwardRef<ElementRef<typeof TabsPrimitive.List>, ComponentPropsWithoutRef<typeof TabsPrimitive.List>>(
  function TabsList({ className, ...props }, ref) {
    return <TabsPrimitive.List ref={ref} className={cn('inline-flex min-h-9 items-center gap-0.5 rounded-md bg-control p-0.5 ring-1 ring-inset ring-divider', className)} {...props} />;
  },
);

export const TabsTrigger = forwardRef<ElementRef<typeof TabsPrimitive.Trigger>, ComponentPropsWithoutRef<typeof TabsPrimitive.Trigger>>(
  function TabsTrigger({ className, ...props }, ref) {
    return (
      <TabsPrimitive.Trigger ref={ref} className={cn(
        'inline-flex h-8 items-center justify-center gap-1 whitespace-nowrap rounded-md px-2 text-xs font-medium text-secondary outline-none transition-colors hover:text-ink focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-inset focus-visible:ring-brand data-[disabled]:opacity-50 aria-selected:bg-link-soft aria-selected:text-link sm:text-sm',
        className,
      )} {...props} />
    );
  },
);
