import type { InstrumentDefinition } from './instrument';

// Only the two bundled JPW banks: one instrument per preset, mono PCM, key zones.
export function readJpw(data: ArrayBuffer, index: number) {
  const view = new DataView(data);
  const u = (p: number) => view.getUint16(p, true);
  const d = (p: number) => view.getUint32(p, true);
  const chunks = new Map<string, number>();
  for (let p = 12; p + 8 <= data.byteLength;) {
    const tag = String.fromCharCode(...new Uint8Array(data, p, 4));
    chunks.set(tag, p + 8);
    p += tag === 'LIST' ? 12 : 8 + d(p + 4) + (d(p + 4) % 2);
  }
  const at = (key: string) => {
    const pos = chunks.get(key);
    if (!pos) throw new Error('JPW 音色文件不完整');
    return pos;
  };
  const bag = u(at('phdr') + index * 38 + 24);
  const instrument = u(at('pgen') + 4 * u(at('pbag') + bag * 4) + 2);
  const header = at('inst') + instrument * 22 + 20;
  const zones = [];
  let global: Record<number, number> = {};
  for (let i = u(header); i < u(header + 22); i++) {
    const pos = at('ibag') + 4 * i;
    const g = { ...global };
    for (let j = u(pos); j < u(pos + 4); j++) {
      const gen = at('igen') + j * 4;
      g[u(gen)] = view.getInt16(gen + 2, true);
    }
    if (g[53] === undefined) { global = g; continue; }
    const h = at('shdr') + g[53] * 46 + 20;
    const start = d(h);
    const rate = d(h + 16);
    const range = g[43] ?? 0x7f00;
    const seconds = (generator: number) => 2 ** ((g[generator] ?? -12000) / 1200);
    zones.push({
      modDelay: seconds(21), modHz: 8.176 * 2 ** ((g[22] ?? 0) / 1200),
      pitchDepth: g[5] ?? 0, volumeDepth: g[13] ?? 0,
      decayKeyScale: g[40] ?? 0,
      attack: seconds(34), hold: seconds(35), decay: seconds(36),
      sustain: 10 ** (-Math.max(0, g[37] ?? 0) / 200),
      cutoff: 8.176 * 2 ** ((g[8] ?? 13500) / 1200),
      resonance: (g[9] ?? 0) / 10,
      low: range & 255, high: range >> 8,
      pcm: new Int16Array(data, at('smpl') + start * 2, d(h + 4) - start),
      rate, root: g[58] ?? view.getUint8(h + 20),
      tune: (g[51] ?? 0) + ((g[52] ?? 0) + view.getInt8(h + 21)) / 100,
      gain: 10 ** (-(g[48] ?? 0) / 200),
      loop: !!(g[54] & 1), loopStart: (d(h + 8) - start) / rate, loopEnd: (d(h + 12) - start) / rate,
      release: Math.min(2, Math.max(0.03, 2 ** ((g[38] ?? -4000) / 1200))),
    });
  }
  return zones;
}

const files = new Map<string, Promise<ArrayBuffer>>();

export function jpwInstrument(key: string, index: number, label: string, enhanced = false): InstrumentDefinition {
  return {
    id: 'jpw-' + key + '-' + index + (enhanced ? '-enhanced' : ''), label,
    async load(tone, output) {
      if (!files.has(key)) files.set(key, fetch(import.meta.env.BASE_URL + 'labs/timbres/Jpw_' + key + '.sf2')
        .then(response => {
          if (!response.ok) throw new Error('JPW 音色加载失败');
          return response.arrayBuffer();
        }).catch(error => { files.delete(key); throw error; }));
      const zones = readJpw(await files.get(key)!, index).map(zone => {
        const buffer = output.context.createBuffer(1, zone.pcm.length, zone.rate);
        const samples = buffer.getChannelData(0);
        zone.pcm.forEach((sample, i) => { samples[i] = sample / 32768; });
        return { ...zone, buffer };
      });
      const room = enhanced ? new tone.Reverb({
        context: output.context, decay: 1.25, preDelay: 0.018, wet: 0.2,
      }).connect(output) : null;
      if (room) await room.ready;
      return {
        createVoice: () => {
          const playing = new Map<InstanceType<typeof tone.ToneBufferSource>, { id: string; cleanup: () => void }>();
          return {
            noteOn(note, time) {
              const pitch = 69 + 12 * Math.log2(note.frequency / 440);
              for (const z of zones) {
                if (Math.round(pitch) < z.low || Math.round(pitch) > z.high) continue;
                const filter = enhanced ? new tone.Filter({
                  context: output.context, frequency: z.cutoff, Q: z.resonance, type: 'lowpass',
                }).connect(room ?? output) : null;
                const envelope = enhanced ? new tone.Gain({ context: output.context, gain: 0 }).connect(filter!) : null;
                const rate = 2 ** ((pitch - z.root + z.tune) / 12);
                const modulation = enhanced && z.volumeDepth ? new tone.Gain({ context: output.context }).connect(envelope!) : null;
                const oscillators: InstanceType<typeof tone.LFO>[] = [];
                const cleanup = () => {
                  oscillators.forEach(lfo => lfo.dispose());
                  modulation?.dispose();
                  envelope?.dispose();
                  filter?.dispose();
                };
                const source = new tone.ToneBufferSource({
                  context: output.context, url: z.buffer, loop: z.loop,
                  loopStart: z.loop ? z.loopStart : 0, loopEnd: z.loop ? z.loopEnd : 0,
                  playbackRate: rate,
                  fadeOut: note.staccato ? 0.04 : z.release,
                  onended: () => { playing.delete(source); source.dispose(); cleanup(); },
                }).connect(modulation ?? envelope ?? output);
                playing.set(source, { id: note.id, cleanup });
                if (envelope) {
                  // SF2 modLFO uses a delayed triangle, depth in cents and centibels.
                  const modulate = (base: number, ratio: number) => {
                    const lfo = new tone.LFO({
                      context: output.context, type: 'triangle', frequency: z.modHz,
                      min: base / ratio, max: base * ratio,
                    }).start(time + z.modDelay);
                    oscillators.push(lfo);
                    return lfo;
                  };
                  if (z.pitchDepth) modulate(rate, 2 ** (z.pitchDepth / 1200)).connect(source.playbackRate);
                  if (modulation) modulate(1, 10 ** (z.volumeDepth / 200)).connect(modulation.gain);
                  const peak = time + z.attack;
                  const decay = z.decay * 2 ** ((60 - Math.round(pitch)) * z.decayKeyScale / 1200);
                  envelope.gain.setValueAtTime(0, time);
                  envelope.gain.linearRampToValueAtTime(1, peak);
                  envelope.gain.setValueAtTime(1, peak + z.hold);
                  envelope.gain.exponentialRampToValueAtTime(Math.max(0.00001, z.sustain), peak + z.hold + decay);
                }
                source.start(time, 0, undefined, z.gain * (note.velocity ?? 1));
              }
            },
            noteOff(id, time) { playing.forEach((value, source) => { if (value.id === id) source.stop(time); }); },
            releaseAll(time = output.now()) { playing.forEach((_, source) => { source.fadeOut = 0.01; source.stop(time); }); },
            dispose() { playing.forEach(({ cleanup }, source) => { source.dispose(); cleanup(); }); playing.clear(); },
          };
        },
        dispose() { room?.dispose(); zones.length = 0; },
      };
    },
  };
}
