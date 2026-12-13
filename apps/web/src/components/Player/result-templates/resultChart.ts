import type { RecordingResultPoint } from '../recordingResultHistory';

const DATE_FORMAT = new Intl.DateTimeFormat('sv-SE', {
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});

export function formatResultDate(date: Date): string {
  return DATE_FORMAT.format(date);
}

export function getResultChart(points: readonly RecordingResultPoint[]) {
  const latest = points[points.length - 1];
  const prior = points[points.length - 2];
  const delta = prior ? latest.total - prior.total : 0;
  const change = delta === 0 ? '±0' : delta > 0 ? `+${delta}` : `−${-delta}`;
  const positions = points.map((point, index) => ({
    ...point,
    x: prior ? 14 + 282 * index / (points.length - 1) : 144,
    y: 38 - (point.total - 60) * 0.48,
  }));
  return { latest, prior, change, positions };
}
