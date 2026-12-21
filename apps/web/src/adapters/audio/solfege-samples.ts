import { readJpw } from './jpw';
import type { InstrumentDefinition } from './instrument';

type Zone = ReturnType<typeof readJpw>[number];
const natural = [0, 2, 4, 5, 7, 9, 11];

/** 用级数确定发音，再找最接近目标音高的同名录音。 */
export function selectSyllable<T extends { root: number }>(zones: T[], degree: number, pitch: number) {
  let best: T | undefined;
  for (const zone of zones) {
    if (zone.root % 12 !== natural[degree - 1]) continue;
    if (!best || Math.abs(zone.root - pitch) < Math.abs(best.root - pitch)) best = zone;
  }
  return best;
}

/** 保留字头，循环稳定元音。循环尾部与起点前的 40ms 交叉淡化。 */
export function prepareSyllable(zone: Zone) {
  const { rate, pcm, root, tune } = zone;
  const start = Math.round(rate * 0.46);
  const end = Math.round(rate * 1.04);
  const fade = Math.round(rate * 0.04);
  if (pcm.length < end) throw new Error('唱名采样不完整');
  const samples = new Float32Array(end);
  let energy = 0;
  for (let i = 0; i < end; i++) {
    samples[i] = pcm[i] / 32768;
    if (i >= start) energy += samples[i] ** 2;
  }
  for (let i = 0; i < fade; i++) {
    const t = i / (fade - 1);
    samples[end - fade + i] = samples[end - fade + i] * (1 - t) + samples[start - fade + i] * t;
  }
  const gain = Math.min(0.75, 0.095 / Math.sqrt(energy / (end - start)));
  return { samples, root, tune, rate, gain, loopStart: start / rate, loopEnd: end / rate };
}

function sampledVoice(name: string, label: string): InstrumentDefinition {
  return {
    id: 'solfege-' + name, label,
    async load(tone, output) {
      const response = await fetch(import.meta.env.BASE_URL + 'labs/solfege/solfege-' + name + '.sf2');
      if (!response.ok) throw new Error('唱谱音源加载失败');
      const zones = readJpw(await response.arrayBuffer(), 0)
        .filter(z => natural.includes(z.root % 12))
        .map(zone => {
          const { samples, ...info } = prepareSyllable(zone);
          const buffer = output.context.createBuffer(1, samples.length, info.rate);
          buffer.getChannelData(0).set(samples);
          return { ...info, buffer };
        });
      if (natural.some(key => !zones.some(z => z.root % 12 === key))) throw new Error('唱名音源缺少音级');
      return {
        createVoice() {
          const playing = new Map<string, InstanceType<typeof tone.ToneBufferSource>>();
          return {
            noteOn(note, time) {
              const pitch = 69 + 12 * Math.log2(note.frequency / 440);
              const z = selectSyllable(zones, note.scaleDegree ?? 0, pitch);
              if (!z) return;
              const source = new tone.ToneBufferSource({
                context: output.context, url: z.buffer, loop: true,
                loopStart: z.loopStart, loopEnd: z.loopEnd,
                playbackRate: 2 ** ((pitch - z.root + z.tune) / 12),
                fadeIn: note.resumed ? 0.012 : 0.003, fadeOut: note.staccato ? 0.015 : 0.045,
                onended: () => { playing.delete(note.id); source.dispose(); },
              }).connect(output);
              playing.set(note.id, source);
              source.start(time, note.resumed ? z.loopStart : 0, undefined, z.gain * (note.velocity ?? 1));
            },
            noteOff(id, time) { playing.get(id)?.stop(time); },
            releaseAll(time = output.now()) { playing.forEach(source => source.stop(time)); },
            dispose() { playing.forEach(source => source.dispose()); playing.clear(); },
          };
        },
        dispose() { zones.length = 0; },
      };
    },
  };
}

export const SAMPLE_VOICES = [
  sampledVoice('jennifer', 'Jennifer · 真人女声'),
  sampledVoice('chengu', 'Chengu · 真人男声'),
];
