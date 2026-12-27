import { recordingProfile, type RecordingInstrument } from './recordingInstruments';
import { presets } from './labTimbres';
import { PIANO, TIMBRE_CATALOG } from './timbres';

export function referenceTimbre(instrument: RecordingInstrument) {
  const program = instrument === 'whistle' ? 78 : recordingProfile(instrument)?.program;
  return TIMBRE_CATALOG.find(item => item.voice.id === instrument)?.voice
    ?? presets.find(preset => preset.program === program)?.voice
    ?? PIANO;
}

async function loadReference(instrument: RecordingInstrument) {
  const tone = await import('tone');
  const output = new tone.Gain(0.65).toDestination();
  const selected = referenceTimbre(instrument);
  try {
    const bank = await selected.load(tone, output).catch(error => {
      if (selected === PIANO) throw error;
      return PIANO.load(tone, output);
    });
    return { bank, output };
  } catch (error) {
    output.dispose();
    throw error;
  }
}

/** 同一设置面板共享音色加载；暂停、切换乐器和卸载都会作废未完成的试听。 */
export function createReferencePreview(instrument: RecordingInstrument) {
  let pending: ReturnType<typeof loadReference> | undefined;
  let generation = 0;
  let release: (() => void) | undefined;
  let timer: ReturnType<typeof setTimeout> | undefined;

  function stop() {
    generation++;
    clearTimeout(timer);
    release?.();
    release = undefined;
  }

  async function play(pitch: number) {
    stop();
    const request = generation;
    try {
      const tone = await import('tone');
      if (request !== generation) return;
      await tone.start();
      if (request !== generation) return;
      pending ??= loadReference(instrument).catch(error => { pending = undefined; throw error; });
      const { bank } = await pending;
      if (request !== generation) return;
      const voice = bank.createVoice();
      release = () => {
        // 用音频时钟立即启动短淡出，不等待播放器的调度提前量。
        voice.releaseAll(tone.immediate());
        setTimeout(() => voice.dispose(), 200);
      };
      voice.noteOn({ id: 'reference', frequency: 440 * 2 ** ((pitch - 69) / 12) }, tone.immediate());
      timer = setTimeout(() => {
        voice.noteOff('reference', tone.immediate());
        timer = setTimeout(() => { voice.dispose(); release = undefined; }, 300);
      }, 900);
    } catch (error) {
      if (request !== generation) return;
      stop();
      throw error;
    }
  }

  function dispose() {
    stop();
    const resource = pending;
    pending = undefined;
    void resource?.then(({ bank, output }) => {
      setTimeout(() => { bank.dispose(); output.dispose(); }, 250);
    }, () => {});
  }

  return { play, stop, dispose };
}
