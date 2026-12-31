import { BasicPitch, noteFramesToTime, outputToNotesPoly } from '@spotify/basic-pitch';
import { engine, loadGraphModel, setBackend } from '@tensorflow/tfjs';
import { setWasmPaths } from '@tensorflow/tfjs-backend-wasm';
import tfWasm from '@tensorflow/tfjs-backend-wasm/dist/tfjs-backend-wasm.wasm?url';
import tfSimd from '@tensorflow/tfjs-backend-wasm/dist/tfjs-backend-wasm-simd.wasm?url';
import tfThreaded from '@tensorflow/tfjs-backend-wasm/dist/tfjs-backend-wasm-threaded-simd.wasm?url';
import modelUrl from '@spotify/basic-pitch/model/model.json?url';
import weightsUrl from '@spotify/basic-pitch/model/group1-shard1of1.bin?url';
import { appendMelodySection, SAMPLE_RATE, type MelodyNote } from './transcription';

const SECTION_SAMPLES = 24 * SAMPLE_RATE;
const OVERLAP_SAMPLES = SAMPLE_RATE;

let loadedModel: ReturnType<typeof loadGraphModel> | undefined;
let backend: 'wasm' | 'cpu' | undefined;
const asset = (path: string) => new URL(path, self.location.href).href;

async function initializeBackend() {
  setWasmPaths({
    'tfjs-backend-wasm.wasm': asset(tfWasm),
    'tfjs-backend-wasm-simd.wasm': asset(tfSimd),
    'tfjs-backend-wasm-threaded-simd.wasm': asset(tfThreaded),
  });
  try {
    if (await setBackend('wasm')) return 'wasm';
  } catch {
    // 部分浏览器无法初始化 WASM，使用同一模型的 CPU 后端。
  }
  await setBackend('cpu');
  return 'cpu';
}

async function basicPitch(samples: Float32Array, onProgress: (value: number) => void) {
  const model = await (loadedModel ??= loadGraphModel(asset(modelUrl), {
    weightUrlConverter: async () => asset(weightsUrl),
  }));
  engine().startScope();
  try {
    const pitch = new BasicPitch(Promise.resolve(model));
    const frames: number[][] = [];
    const onsets: number[][] = [];
    await pitch.evaluateModel(
      samples,
      (frameBatch, onsetBatch) => {
        frames.push(...frameBatch);
        onsets.push(...onsetBatch);
      },
      onProgress,
    );
    const candidates = noteFramesToTime(outputToNotesPoly(frames, onsets, 0.35, 0.28, 7));
    return candidates.map((note) => ({
      midi: note.pitchMidi,
      start: note.startTimeSeconds,
      end: note.startTimeSeconds + note.durationSeconds,
      strength: note.amplitude,
      onset: onsets[Math.round((note.startTimeSeconds * SAMPLE_RATE) / 256)]?.[note.pitchMidi - 21],
    }));
  } finally {
    engine().endScope();
  }
}

async function transcribeBasicPitchSection(samples: Float32Array, onProgress: (value: number) => void) {
  backend ??= await initializeBackend();
  try {
    return await basicPitch(samples, onProgress);
  } catch (error) {
    if (backend !== 'wasm') throw error;
    const model = await loadedModel?.catch(() => null);
    model?.dispose();
    loadedModel = undefined;
    await setBackend('cpu');
    backend = 'cpu';
    return basicPitch(samples, onProgress);
  }
}

export async function transcribeBasicPitch(
  samples: Float32Array,
  report: (stage: string, value: number) => void,
) {
  const notes: MelodyNote[] = [];
  let progress = 0;
  for (let start = 0; start < samples.length; start += SECTION_SAMPLES) {
    const end = Math.min(samples.length, start + SECTION_SAMPLES);
    const from = Math.max(0, start - OVERLAP_SAMPLES);
    const to = Math.min(samples.length, end + OVERLAP_SAMPLES);
    const section = await transcribeBasicPitchSection(samples.subarray(from, to), (value) => {
      progress = Math.max(progress, (start + (end - start) * value) / samples.length);
      report('识别音符', progress);
    });
    appendMelodySection(notes, section, from / SAMPLE_RATE, start / SAMPLE_RATE, end / SAMPLE_RATE);
  }
  return notes;
}
