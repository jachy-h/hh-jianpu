const INTERACTIVE_TOOLTIP_SELECTOR = '.hh-tooltip-interactive';

/** 焦点是否仍位于交互气泡内容内，避免触发器失焦时提前关闭气泡。 */
export function isTooltipInteractiveTarget(target: EventTarget | null): boolean {
  if (typeof target !== 'object' || target === null) return false;
  const element = target as { closest?: unknown };
  if (typeof element.closest !== 'function') return false;
  return (element.closest as (selector: string) => Element | null)(INTERACTIVE_TOOLTIP_SELECTOR) !== null;
}
