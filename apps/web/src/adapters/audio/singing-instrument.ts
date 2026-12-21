import type { InstrumentDefinition } from './instrument';
import { phonemesForDegree, SINGING_VOICES, vocalSpectrum } from '../../features/singing-lab/voice-model';

interface SingingNote {
  readonly start: number;
  readonly vowelGain: GainNode;
  readonly sustain: AudioScheduledSourceNode[];
  readonly attacks: { source: AudioScheduledSourceNode; end: number }[];
  readonly nodes: AudioNode[];
  readonly coda: GainNode | undefined;
}

const RELEASE = 0.028;
const CODA_LENGTH = 0.048;

/** 唱名人声由辅音起音、带共振峰的持续元音和可选尾音组成，全部在本机合成。 */
export const SINGING_INSTRUMENTS: readonly InstrumentDefinition[] = SINGING_VOICES.map(profile => ({
  id: profile.id,
  label: profile.label,
  load: async (tone, output) => {
    const context = output.context.rawContext;
    const noise = context.createBuffer(1, Math.ceil(context.sampleRate * 0.055), context.sampleRate);
    const samples = noise.getChannelData(0);
    let seed = 471;
    for (let i = 0; i < samples.length; i++) {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      samples[i] = (seed / 0x100000000) * 2 - 1;
    }
    return {
      createVoice: () => {
        const active = new Map<string, SingingNote>();

        const release = (id: string, time: number, forced = false) => {
          const note = active.get(id);
          if (!note) return;
          const now = Math.max(time, context.currentTime);
          if (now <= note.start) {
            for (const source of note.sustain) source.stop(now);
            for (const { source } of note.attacks) source.stop(now);
            for (const node of note.nodes) node.disconnect();
            active.delete(id);
            return;
          }
          if (typeof note.vowelGain.gain.cancelAndHoldAtTime === 'function') note.vowelGain.gain.cancelAndHoldAtTime(now);
          else note.vowelGain.gain.cancelScheduledValues(now);
          note.vowelGain.gain.setTargetAtTime(0, now, 0.006);
          if (note.coda) {
            note.coda.gain.cancelScheduledValues(now);
            note.coda.gain.setValueAtTime(0, now);
            if (!forced) {
              note.coda.gain.linearRampToValueAtTime(0.085, now + 0.011);
              note.coda.gain.linearRampToValueAtTime(0, now + CODA_LENGTH);
            }
          }
          for (const source of note.sustain) source.stop(now + (note.coda && !forced ? CODA_LENGTH : RELEASE));
          // 延音走共享播放器时间轴，不伸长辅音。
          for (const { source, end } of note.attacks) {
            if (end > now + 0.006) source.stop(now + 0.006);
          }
        };

        return {
          noteOn: (note, time) => {
            const phonemes = phonemesForDegree(note.scaleDegree);
            if (!phonemes) return;
            const start = Math.max(time, context.currentTime);
            const volume = (note.velocity ?? 1) * (note.resumed ? 0.16 : 0.24);
            const nodes: AudioNode[] = [];
            const attacks: SingingNote['attacks'] = [];
            const voiced = (formants: typeof phonemes.vowel) => {
              const gain = context.createGain();
              const oscillator = context.createOscillator();
              const harmonics = vocalSpectrum(note.frequency, formants, profile, context.sampleRate);
              oscillator.setPeriodicWave(context.createPeriodicWave(new Float32Array(harmonics.length), harmonics));
              oscillator.frequency.value = note.frequency;
              gain.gain.value = 0;
              oscillator.connect(gain);
              tone.connect(gain, output);
              nodes.push(oscillator, gain);
              oscillator.start(start);
              return { oscillator, gain };
            };

            const vowel = voiced(phonemes.vowel);
            const coda = phonemes.coda ? voiced(phonemes.coda) : undefined;
            const attack = note.resumed ? 0.009 : phonemes.noise ? phonemes.noise.seconds * 0.65 : phonemes.onset ? 0.035 : 0.012;
            vowel.gain.gain.setValueAtTime(0, start);
            vowel.gain.gain.linearRampToValueAtTime(volume * 0.12, start + attack * 0.5);
            vowel.gain.gain.linearRampToValueAtTime(volume, start + attack);
            vowel.gain.gain.setTargetAtTime(volume * 0.82, start + attack + 0.015, 0.08);

            if (!note.resumed && phonemes.onset) {
              const onset = voiced(phonemes.onset);
              onset.gain.gain.setValueAtTime(0, start);
              onset.gain.gain.linearRampToValueAtTime(volume * 0.58, start + 0.009);
              onset.gain.gain.linearRampToValueAtTime(0, start + 0.040);
              onset.oscillator.stop(start + 0.042);
              attacks.push({ source: onset.oscillator, end: start + 0.042 });
            }
            if (!note.resumed && phonemes.noise) {
              const attackNoise = context.createBufferSource();
              const filter = context.createBiquadFilter();
              const gain = context.createGain();
              attackNoise.buffer = noise;
              filter.type = 'bandpass';
              filter.frequency.value = phonemes.noise.center;
              filter.Q.value = 0.75;
              gain.gain.setValueAtTime(0, start);
              gain.gain.linearRampToValueAtTime(phonemes.noise.peak * profile.brightness, start + 0.003);
              gain.gain.linearRampToValueAtTime(0, start + phonemes.noise.seconds);
              attackNoise.connect(filter).connect(gain);
              tone.connect(gain, output);
              nodes.push(attackNoise, filter, gain);
              attackNoise.start(start);
              attackNoise.stop(start + phonemes.noise.seconds);
              attacks.push({ source: attackNoise, end: start + phonemes.noise.seconds });
            }

            const sustain = coda ? [vowel.oscillator, coda.oscillator] : [vowel.oscillator];
            const instance = { start, vowelGain: vowel.gain, coda: coda?.gain, sustain, attacks, nodes };
            active.set(note.id, instance);
            vowel.oscillator.onended = () => {
              for (const node of nodes) node.disconnect();
              if (active.get(note.id) === instance) active.delete(note.id);
            };
          },
          noteOff: release,
          releaseAll: (time = context.currentTime) => { for (const id of active.keys()) release(id, time, true); },
          dispose: () => {
            for (const note of active.values()) {
              for (const source of note.sustain) source.stop();
              for (const { source } of note.attacks) source.stop();
              for (const node of note.nodes) node.disconnect();
            }
            active.clear();
          },
        };
      },
      dispose: () => {},
    };
  },
}));
