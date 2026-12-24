export interface MetricTooltipBox {
  readonly left: number;
  readonly top: number;
  readonly width: number;
  readonly height: number;
}

export interface MetricTooltipPosition {
  readonly left: number;
  readonly top: number;
  readonly placement: 'top' | 'bottom';
}

/** 把指标说明浮层放在触发元素上方或下方，并限制在当前视口内。 */
export function placeMetricTooltip(
  trigger: MetricTooltipBox,
  tooltip: { readonly width: number; readonly height: number },
  viewport: { readonly width: number; readonly height: number },
): MetricTooltipPosition {
  const margin = 8;
  const gap = 8;
  const triggerBottom = trigger.top + trigger.height;
  const triggerCenter = trigger.left + trigger.width / 2;
  const spaceBelow = viewport.height - triggerBottom - gap - margin;
  const spaceAbove = trigger.top - gap - margin;
  const placement: 'top' | 'bottom' = spaceBelow >= tooltip.height || spaceBelow >= spaceAbove
    ? 'bottom'
    : 'top';
  const rawTop = placement === 'bottom'
    ? triggerBottom + gap
    : trigger.top - gap - tooltip.height;
  const maxLeft = Math.max(margin, viewport.width - tooltip.width - margin);
  const maxTop = Math.max(margin, viewport.height - tooltip.height - margin);
  const left = Math.min(Math.max(triggerCenter - tooltip.width / 2, margin), maxLeft);
  const top = Math.min(Math.max(rawTop, margin), maxTop);
  return { left, top, placement };
}
