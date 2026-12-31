import type { BeatGrid, MelodyNote } from './transcription';

export interface ScoreEvent {
  startTick: number;
  durationTicks: number;
  sourceIds: string[];
  midi: number | null;
  tieIn: boolean;
  tieOut: boolean;
  index: number;
}

export function quantize(
  notes: readonly MelodyNote[],
  grid: BeatGrid,
): { events: ScoreEvent[]; warnings: { index: number; reason: string }[]; bar: number } {
  const step = grid.step ?? 120;
  const meter = grid.meter ?? '4/4';
  const bar = meter === '6/8' ? 1440 : Number(meter[0]) * 480;
  const anchors = [grid.firstBeat, ...(grid.downbeats ?? [])];
  const snap = (time: number) => {
    const right = anchors.findIndex((t) => t > time);
    const left = right < 0 ? anchors.length - 1 : Math.max(0, right - 1);
    const rate = right > 0 ? bar / (anchors[right] - anchors[left]) : grid.tempo * 8;
    const tick = left * bar + (time - anchors[left]) * rate;
    return Math.round(tick / step) * step;
  };
  const events: ScoreEvent[] = [];
  const warnings: { index: number; reason: string }[] = [];
  let position: number | undefined;
  function emit(start: number, end: number, index: number) {
    const note = notes[index];
    for (let t = start; t < end;) {
      const stop = Math.min(end, (Math.floor(t / bar) + 1) * bar);
      events.push({
        startTick: t,
        durationTicks: stop - t,
        index,
        midi: note?.midi ?? null,
        sourceIds: note ? [note.id ?? String(index)] : [],
        tieIn: !!note && t > start,
        tieOut: !!note && stop < end,
      });
      t = stop;
    }
  }
  notes.forEach((note, index) => {
    const next = notes[index + 1];
    const start = snap(note.start);
    const end = Math.min(snap(note.end), next ? snap(next.start) : Infinity);
    if (note.warning || note.end - note.start < 0.1)
      warnings.push({ index, reason: note.warning ?? '音符过短' });
    if (end <= start) {
      warnings.push({ index, reason: '起止点重合，未写入谱面，请拆合或调整速度' });
      return;
    }
    if (position !== undefined) emit(position, start, -1);
    emit(start, end, index);
    position = end;
  });
  if (step === 240 && warnings.some((w) => w.reason.startsWith('起止点'))) {
    return quantize(notes, { ...grid, step: 120 });
  }
  return { events, warnings, bar };
}
