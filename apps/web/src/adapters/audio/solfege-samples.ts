import { readJpw } from './jpw';
import type { InstrumentDefinition, InstrumentNote } from './instrument';

type Zone = ReturnType<typeof readJpw>[number];
const natural = [0, 2, 4, 5, 7, 9, 11];

// 从两套 SF2 波形估读的字头起点与元音定位点，单位为毫秒。
type SyllableMarkers = readonly [offsetMs: number, vowelMs: number];
const JENNIFER_MARKERS: Readonly<Partial<Record<number, SyllableMarkers>>> = {
  48: [105, 140], 50: [88, 130], 52: [42, 70], 53: [60, 145], 55: [5, 135], 57: [45, 110], 59: [74, 145],
  60: [116, 140], 62: [98, 125], 64: [82, 125], 65: [104, 130], 67: [14, 130], 69: [67, 125], 71: [67, 130],
  72: [118, 137], 74: [113, 128], 76: [102, 138], 77: [106, 130], 79: [13, 150], 81: [105, 147], 83: [80, 168],
};
const CHENGU_MARKERS: Readonly<Partial<Record<number, SyllableMarkers>>> = {
  36: [111, 124], 38: [36, 112], 40: [46, 133], 41: [26, 121], 43: [5, 130], 45: [86, 119], 47: [76, 130],
  48: [107, 132], 50: [83, 125], 52: [66, 123], 53: [104, 130], 55: [46, 139], 57: [66, 142], 59: [67, 121],
  60: [107, 138], 62: [85, 128], 64: [83, 124], 65: [56, 128], 67: [5, 149], 69: [97, 120], 71: [75, 158],
  72: [105, 140], 74: [95, 117], 76: [43, 128], 77: [101, 129], 79: [82, 149], 81: [74, 129],
};

interface SyllableTiming {
  readonly offset: number;
  readonly vowel: number;
  readonly overlap: number;
  readonly loopStart: number;
}

/** 类似 OTO 的 offset、preutterance 和 overlap。变调后把采样时长换算为输出时长。 */
export function timeSyllable(
  sample: SyllableTiming,
  note: Pick<InstrumentNote, 'resumed' | 'singingTiming'>,
  rate: number,
  beatTime: number,
  now: number,
) {
  const earliest = Math.max(beatTime - 0.060, now);
  if (note.resumed) return { start: Math.max(beatTime, now), offset: sample.loopStart, fadeIn: 0.012 };

  const preutterance = (sample.vowel - sample.offset) / rate;
  const duration = note.singingTiming?.duration ?? Infinity;
  const previous = note.singingTiming?.previousDuration ?? 0;
  if (previous === 0) {
    // 句首、休止后和短顿音从拍点起声，保留拍内能容纳的字头。
    const head = Math.min(preutterance, 0.045, duration * 0.36);
    return { start: Math.max(beatTime, now), offset: sample.vowel - head * rate, fadeIn: 0.003 };
  }

  const lead = Math.max(0, Math.min(preutterance, previous / 3, beatTime - earliest));
  return {
    start: Math.max(now, beatTime - lead),
    offset: sample.vowel - lead * rate,
    fadeIn: Math.max(0.003, Math.min(sample.overlap / rate, lead / 2)),
  };
}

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

function sampledVoice(
  name: string, label: string, markers: Readonly<Partial<Record<number, SyllableMarkers>>>,
): InstrumentDefinition {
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
          const marker = markers[zone.root];
          if (!marker) throw new Error('唱名采样缺少字头标注');
          const [offsetMs, vowelMs] = marker;
          return { ...info, buffer, offset: offsetMs / 1000, vowel: vowelMs / 1000, overlap: 0.016 };
        });
      if (natural.some(key => !zones.some(z => z.root % 12 === key))) throw new Error('唱名音源缺少音级');
      return {
        connectSingingNotes: true,
        createVoice() {
          const playing = new Map<string, {
            source: InstanceType<typeof tone.ToneBufferSource>;
            start: number;
            release: number;
            end: number;
          }>();
          return {
            noteOn(note, time) {
              const pitch = 69 + 12 * Math.log2(note.frequency / 440);
              const z = selectSyllable(zones, note.scaleDegree ?? 0, pitch);
              if (!z) return;
              const rate = 2 ** ((pitch - z.root + z.tune) / 12);
              const { start, offset, fadeIn } = timeSyllable(z, note, rate, time, output.immediate());
              const source = new tone.ToneBufferSource({
                context: output.context, url: z.buffer, loop: true,
                loopStart: z.loopStart, loopEnd: z.loopEnd,
                playbackRate: rate, fadeIn,
                onended: () => { playing.delete(note.id); source.dispose(); },
              }).connect(output);
              const release = Math.min(note.staccato ? 0.008 : 0.018, (note.singingTiming?.duration ?? Infinity) / 4);
              playing.set(note.id, { source, start, release, end: Infinity });
              source.start(start, offset, undefined, z.gain * (note.velocity ?? 1));
            },
            noteOff(id, time) {
              const entry = playing.get(id);
              if (!entry) return;
              const fadeStart = Math.min(time, Math.max(time - entry.release, entry.start, output.immediate()));
              entry.source.fadeOut = time - fadeStart;
              entry.source.stop(fadeStart);
              entry.end = time;
            },
            releaseAll(time = output.immediate()) {
              for (const [id, entry] of playing) {
                if (entry.start >= time) {
                  entry.source.dispose();
                  playing.delete(id);
                } else if (entry.end > time + 0.010) {
                  entry.source.fadeOut = 0.010;
                  entry.source.stop(time);
                  entry.end = time + 0.010;
                }
              }
            },
            dispose() { playing.forEach(({ source }) => source.dispose()); playing.clear(); },
          };
        },
        dispose() { zones.length = 0; },
      };
    },
  };
}

// V13 离线合成，字头长度由各音高的时长模型给出（毫秒）。
const V13_MARKERS: Readonly<Partial<Record<number, SyllableMarkers>>> = {
  48: [0, 70], 50: [0, 43], 52: [0, 97], 53: [0, 115], 55: [0, 115], 57: [0, 94], 59: [0, 115],
  60: [0, 63], 62: [0, 43], 64: [0, 97], 65: [0, 115], 67: [0, 115], 69: [0, 83], 71: [0, 115],
  72: [0, 59],
};

export const V13_VOICE = sampledVoice('v13', 'V13 · 合成男声', V13_MARKERS);

export const SAMPLE_VOICES = [
  sampledVoice('jennifer', 'Jennifer · 真人女声', JENNIFER_MARKERS),
  sampledVoice('chengu', 'Chengu · 真人男声', CHENGU_MARKERS),
];
