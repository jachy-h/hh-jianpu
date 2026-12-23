import { useEffect, useState } from 'react';
import { SOLFEGE_ACTIVE_STROKE, SOLFEGE_FONT_SIZE, SOLFEGE_FONT_WEIGHT } from './config';
import { SOLFEGE_LABEL_TEXTS } from './syllables';

export function measureSolfegeWidths(context: CanvasRenderingContext2D): ReadonlyMap<string, number> {
  context.textAlign = 'center';
  const widths = new Map<string, number>();
  for (const label of SOLFEGE_LABEL_TEXTS) {
    const { actualBoundingBoxLeft, actualBoundingBoxRight, width } = context.measureText(label);
    // SVG 唱名居中锚定。较宽的一侧决定保守的对称边界，再计入高亮描边。
    const inkHalfWidth = Math.max(actualBoundingBoxLeft, actualBoundingBoxRight);
    const occupiedWidth = Number.isFinite(inkHalfWidth) && inkHalfWidth > 0 ? 2 * inkHalfWidth : width;
    if (Number.isFinite(occupiedWidth) && occupiedWidth > 0) {
      widths.set(label, Math.ceil(occupiedWidth + SOLFEGE_ACTIVE_STROKE));
    }
  }
  return widths;
}

export function useSolfegeWidths(enabled: boolean): ReadonlyMap<string, number> | undefined {
  const [widths, setWidths] = useState<ReadonlyMap<string, number>>();

  useEffect(() => {
    if (!enabled) return;
    const context = document.createElement('canvas').getContext('2d');
    if (!context) return;
    const family = getComputedStyle(document.documentElement).getPropertyValue('--ui-font').trim() || 'system-ui, sans-serif';
    context.font = `${SOLFEGE_FONT_WEIGHT} ${SOLFEGE_FONT_SIZE}px ${family}`;
    const measure = () => {
      const next = measureSolfegeWidths(context);
      setWidths(previous => previous?.size === next.size && [...next].every(([label, width]) => previous.get(label) === width)
        ? previous : next);
    };
    measure();
    const fonts = document.fonts;
    fonts?.addEventListener('loadingdone', measure);
    return () => fonts?.removeEventListener('loadingdone', measure);
  }, [enabled]);

  return enabled ? widths : undefined;
}
