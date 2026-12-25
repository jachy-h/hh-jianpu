import { type createPlaybackMeasures, timeXAt, type AccompanimentNote, type ScoreLayout } from '@hh-jianpu/core';
import { spaceAnnotations } from '../time-score/annotations';

/** 在现有歌词下方为拨弦位置预留空间。 */
export const addPartSpace = (layout: ScoreLayout) => spaceAnnotations(layout, false, true, 15);

/** 按谱面坐标绘制每个伴奏音的起点和持续时间。 */
export function partMarks(bars: ReturnType<typeof createPlaybackMeasures>, notes: AccompanimentNote[], occurrence: number) {
  const selected = new Map<number, number>();
  for (const bar of bars) {
    if (!selected.has(bar.measureNumber) || bar.occurrence === occurrence) selected.set(bar.measureNumber, bar.occurrence);
  }
  // 余音可能跨行。逐小节裁切实线，只在真正拨弦处标出圆点。
  const rows = new Map<number, { start: number; end: number; midi: number; attack: boolean }[]>();
  for (const note of notes) {
    const end = note.startBeat + note.durationBeats;
    for (let i = note.occurrence; i < bars.length && bars[i].startBeat < end; i++) {
      const bar = bars[i];
      if (selected.get(bar.measureNumber) !== i) continue;
      const row = rows.get(bar.measureNumber) ?? [];
      row.push({
        start: Math.max(note.startBeat - bar.startBeat, 0),
        end: Math.min(end, bar.endBeat) - bar.startBeat,
        midi: note.midi, attack: i === note.occurrence,
      });
      rows.set(bar.measureNumber, row);
    }
  }
  return (layout: ScoreLayout) => <g pointerEvents="none" aria-hidden="true">
    {layout.lines.map(line => line.measures.map(({ measure, timeGeometry: time }) => {
      if (!time) return null;
      const y = line.y + line.height + 14;
      const segments = rows.get(measure.number);
      return <g key={measure.number}>
        <line x1={timeXAt(time, time.startBeat)} x2={timeXAt(time, time.endBeat)} y1={y} y2={y}
          stroke="var(--hh-border)" strokeDasharray="2 4" />
        {segments?.map((event, i) => {
          const x = timeXAt(time, time.startBeat + event.start);
          const to = timeXAt(time, time.startBeat + event.end);
          const row = y + (60 - event.midi) * 0.38;
          return <g key={i} fill="var(--hh-link)">
            <rect x={x} y={row - 1.5} width={Math.max(2, to - x - 2)} height="3" rx="1.5" opacity=".48" />
            {event.attack && <circle cx={x} cy={row} r="2.6" />}
          </g>;
        })}
      </g>;
    }))}
  </g>;
}
