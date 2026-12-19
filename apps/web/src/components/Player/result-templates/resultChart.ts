import type { RecordingResultPoint } from '../recordingResultHistory';

const DATE_FORMAT = new Intl.DateTimeFormat('sv-SE', {
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});

export function formatResultDate(date: Date): string {
  return DATE_FORMAT.format(date);
}

/** SVG 与 Canvas 使用相同的坐标和标记尺寸。 */
export const CHART_STYLE = {
  width: 310,
  height: 59,
  haloRadius: 8,
  haloOpacity: 0.16,
  labelY: 55,
  averageCenterRadius: 1.4,
  strokeWidth: 1.6,
} as const;

/** 固定纵轴刻度，在低分圆点与分数之间留出间距。 */
export function getResultChart(points: readonly RecordingResultPoint[]) {
  const first = points.length === 1;
  const positions = points.map((point, index) => {
    const current = index === points.length - 1;
    return {
      ...point,
      current,
      x: first ? 144 : 14 + 282 * index / (points.length - 1),
      y: 37.5 - point.total * 0.285,
      radius: current ? 5 : point.average ? 4 : 3,
      hollow: Boolean(point.average) || point.partial,
    };
  });
  return { first, positions };
}
