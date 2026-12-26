import { loadV16, loadV16Pairs, selectV16, selectV16Pair, sustainV16, v16Transition } from './v16';
import type { InstrumentDefinition, InstrumentNote } from './instrument';

const MAX_ONSET_LEAD = 0.2;
/** 连唱时最多把前一个音末尾的多少比例让给下一个音的字头。 */
const PREVIOUS_ONSET_SHARE = 0.6;
/** 短音也保留完整字头；最后一个字头在收束前逐渐淡出，避免硬切。 */
const NORMAL_RELEASE = 0.05;
const STACCATO_RELEASE = 0.025;

interface SyllableTiming {
  readonly offset: number;
  readonly vowel: number;
  readonly overlap: number;
  readonly connectedLead: number;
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
  if (note.resumed) return { start: Math.max(beatTime, now), offset: sample.loopStart, fadeIn: 0.012 };

  const preutterance = (sample.vowel - sample.offset) / rate;
  const previous = note.singingTiming?.previousDuration ?? 0;
  // 元音对齐拍点，把完整字头提前到拍点前；句首、休止后也能提前起字头。
  // 连唱时只占用前一个音末尾的一部分，且不能早于现在或超过字头长度。
  const leadLimit = previous === 0
    ? preutterance
    : Math.min(preutterance, previous * PREVIOUS_ONSET_SHARE, sample.connectedLead);
  const earliest = Math.max(beatTime - MAX_ONSET_LEAD, now);
  const lead = Math.max(0, Math.min(leadLimit, beatTime - earliest));
  const start = Math.max(now, beatTime - lead);
  const actualLead = Math.max(0, beatTime - start);
  return {
    start,
    offset: sample.vowel - actualLead * rate,
    // V16 连唱让字头随前音淡出逐渐进入，短音在拍点前完成淡入。
    fadeIn: previous > 0
      ? Math.max(0.003, Math.min(sample.overlap, actualLead * 0.9))
      : Math.max(0.003, Math.min(0.016 / rate, actualLead / 2)),
  };
}

type PlayableSample = SyllableTiming & {
  paired?: boolean; buffer: AudioBuffer; root: number; tune: number; gain: number; loopEnd: number;
};

function singingBank(
  tone: Parameters<InstrumentDefinition['load']>[0],
  output: Parameters<InstrumentDefinition['load']>[1],
  choose: (degree: number, pitch: number, duration: number) => PlayableSample | undefined,
  transpose = 0,
  pairs: Awaited<ReturnType<typeof loadV16Pairs>> = [],
): Awaited<ReturnType<InstrumentDefinition['load']>> {
  return {
    connectSingingNotes: true,
    createVoice() {
      let previous: { degree: number; pitch: number; rate: number; id: string } | undefined;
      const playing = new Map<string, {
        source: InstanceType<typeof tone.ToneBufferSource>;
        start: number;
        release: number;
        end: number;
      }>();
      return {
        noteOn(note, time) {
          const pitch = 69 + transpose + 12 * Math.log2(note.frequency / 440);
          const timing = note.singingTiming;
          const degree = note.scaleDegree ?? 0;
          const prior = previous && playing.get(previous.id);
          const connected = !note.resumed && timing && timing.previousDuration > 0
            && prior && Math.abs(prior.end - time) < 0.01;
          const pair = connected && previous && timing && timing.previousDuration >= 0.12
            ? selectV16Pair(pairs, previous.degree, pitch - previous.pitch, degree, pitch, timing.duration)
            : undefined;
          const z = pair ?? choose(degree, pitch, note.resumed ? Infinity : timing?.duration ?? Infinity);
          if (!z) return;
          const rate = 2 ** ((pitch - z.root + z.tune) / 12);
          const { start, offset, fadeIn } = timeSyllable(z, note, rate, time, output.immediate());
          const source = new tone.ToneBufferSource({
            context: output.context, url: z.buffer, loop: !z.paired || z.loopStart > 0,
            loopStart: z.loopStart, loopEnd: z.loopEnd,
            playbackRate: rate, fadeIn,
            onended: () => { playing.delete(note.id); source.dispose(); },
          }).connect(output);
          if (timing && !note.resumed) {
            if (!pair && connected && previous && prior) {
              const bend = v16Transition(pitch - previous.pitch, note.scaleDegree ?? 0, time - start, timing.duration);
              if (bend) {
                const tail = prior.source.playbackRate;
                tail.setValueAtTime(previous.rate, start);
                tail.linearRampToValueAtTime(previous.rate * 2 ** (bend / 12), time);
                source.playbackRate.setValueAtTime(rate * 2 ** (-bend / 12), start);
                source.playbackRate.linearRampToValueAtTime(rate, time + 0.012);
              }
            }
            sustainV16(source.playbackRate, rate, time, timing.duration);
            previous = { id: note.id, degree, pitch, rate };
          } else {
            previous = undefined;
          }
          const release = Math.min(note.staccato ? STACCATO_RELEASE : NORMAL_RELEASE,
            (note.singingTiming?.duration ?? Infinity) / 3);
          playing.set(note.id, { source, start, release, end: Infinity });
          source.start(start, offset, undefined, z.gain * (note.velocity ?? 1));
        },
        noteOff(id, time) {
          const entry = playing.get(id);
          if (!entry) return;
          // 调度迟到时从当前时刻收音，避免在过去安排零时长硬切。
          const fadeStart = Math.max(time - entry.release, entry.start, output.immediate());
          const fade = Math.max(0.006, time - fadeStart);
          entry.source.fadeOut = fade;
          entry.source.stop(fadeStart);
          entry.end = fadeStart + fade;
        },
        releaseAll(time = output.immediate()) {
          previous = undefined;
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
    dispose() { choose = () => undefined; },
  };
}

function lightVoice(name: string, label: string, transpose: number): InstrumentDefinition {
  return {
    id: 'solfege-' + name, label,
    async load(tone, output) {
      const [zones, pairs] = await Promise.all([
        loadV16(name, output),
        loadV16Pairs(name, output).catch(() => []),
      ]);
      return singingBank(tone, output, (degree, pitch, duration) =>
        selectV16(zones, degree, pitch, duration), transpose, pairs);
    },
  };
}

export const V16_VOICES = [
  lightVoice('v16-f', 'V16 · 连唱女声', 0),
  lightVoice('v16-m', 'V16 · 连唱男声', -12),
];
