export interface CountInPlacement {
  readonly x: number;
  readonly y: number;
  readonly radius: number;
}

/** 脉冲环半径 + 描边留白；小球右缘不能越过这个距离。 */
const COUNT_IN_RING_OUTER_PADDING = 2;
/** JetBrains Mono 数字半宽约为 0.3em，给小球和数字之间留出安全间距。 */
const COUNT_IN_GLYPH_HALF_WIDTH_RATIO = 0.3;
/** 小球外缘与音符/休止符字形之间的最小间距。 */
const COUNT_IN_GAP_RATIO = 0.12;
const COUNT_IN_MIN_GAP = 2;

/** 把预备拍小球放到锚点（音符或休止符）左侧，避免压住字形。 */
export function countInIndicatorPlacement(
  anchorX: number,
  anchorY: number,
  noteFontSize: number,
): CountInPlacement {
  const radius = Math.max(7, Math.min(10, noteFontSize * 0.42));
  const ringOuterRadius = radius + COUNT_IN_RING_OUTER_PADDING;
  const gap = Math.max(COUNT_IN_MIN_GAP, noteFontSize * COUNT_IN_GAP_RATIO);
  const preferredX = anchorX - noteFontSize * COUNT_IN_GLYPH_HALF_WIDTH_RATIO - ringOuterRadius - gap;
  return {
    x: Math.max(ringOuterRadius, preferredX),
    y: anchorY,
    radius,
  };
}
