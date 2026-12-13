import type * as Tone from 'tone';
import type { InstrumentDefinition } from './instrument.js';

interface SynthInstrumentOptions {
  readonly id: string;
  readonly label: string;
  readonly partials?: readonly number[];
  readonly attack?: number;
  readonly decay?: number;
  readonly sustain?: number;
  readonly release?: number;
  readonly volume?: number;
}

/** 合成音色共用独立音符包络和释放逻辑。 */
export function createSynthInstrument(options: SynthInstrumentOptions): InstrumentDefinition {
  const { id, label, partials, attack = 0.008, decay = 0.08, sustain = 0.65, release = 0.06, volume = 0 } = options;
  return {
    id, label,
    load: async (tone, output) => ({
      createVoice: () => {
        const notes = new Map<string, { synth: InstanceType<typeof Tone.Synth>; startTime: number }>();
        const allocated = new Set<InstanceType<typeof Tone.Synth>>();
        return {
          noteOn: (note, time) => {
            const noteRelease = note.staccato ? 0.04 : release;
            const envelope = note.resumed
              ? { attack: 0.005, decay: 0, sustain: 1, release: noteRelease }
              : note.staccato
                ? { attack: 0.005, decay: 0.04, sustain: 0.3, release: noteRelease }
                : { attack, decay, sustain, release: noteRelease };
            const synth = new tone.Synth({
              context: output.context,
              oscillator: partials ? { type: 'custom', partials: [...partials] } : { type: 'triangle' },
              envelope, volume,
              onsilence: () => {
                if (notes.get(note.id)?.synth === synth) notes.delete(note.id);
                // 离线时钟先调度完事件再渲染波形，不能提前断开发生过的声音。
                if (!output.context.isOffline) { allocated.delete(synth); synth.dispose(); }
              },
            }).connect(output);
            allocated.add(synth);
            notes.set(note.id, { synth, startTime: time });
            synth.triggerAttack(note.frequency, time, (note.velocity ?? 1) * (note.resumed ? 0.65 : 1));
          },
          noteOff: (id, time) => { notes.get(id)?.synth.triggerRelease(time); },
          releaseAll: (time = output.now()) => {
            for (const [id, { synth, startTime }] of notes) {
              if (startTime > time) { synth.dispose(); allocated.delete(synth); notes.delete(id); continue; }
              synth.envelope.release = 0.01;
              synth.triggerRelease(time);
            }
          },
          dispose: () => { for (const synth of allocated) synth.dispose(); notes.clear(); allocated.clear(); },
        };
      },
      dispose: () => {},
    }),
  };
}

export const TRIANGLE_INSTRUMENT = createSynthInstrument({ id: 'triangle', label: '柔和合成音' });
