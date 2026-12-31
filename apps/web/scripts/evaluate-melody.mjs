// node --import tsx scripts/evaluate-melody.mjs /path/to/manifest.json
// 仅输出分类统计，禁止记录文件名、波形或音符。
import { readFileSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { trackMono } from '../src/features/melody-lab/monophonic.ts';
import { selectMelody, estimateGrid, SAMPLE_RATE } from '../src/features/melody-lab/transcription.ts';
import { quantize } from '../src/features/melody-lab/rhythm.ts';

function decode(bytes) {
  if (bytes.toString('ascii', 0, 4) !== 'RIFF' || bytes.toString('ascii', 8, 12) !== 'WAVE')
    throw Error('需要 WAV');
  let valid = false;
  for (let at = 12; at + 8 <= bytes.length;) {
    const id = bytes.toString('ascii', at, at + 4);
    const size = bytes.readUInt32LE(at + 4);
    at += 8;
    if (id === 'fmt ')
      valid =
        bytes.readUInt16LE(at) === 1 &&
        bytes.readUInt16LE(at + 2) === 1 &&
        bytes.readUInt32LE(at + 4) === SAMPLE_RATE &&
        bytes.readUInt16LE(at + 14) === 16;
    if (id === 'data' && valid && at + size <= bytes.length)
      return Float32Array.from({ length: size / 2 }, (_, i) => bytes.readInt16LE(at + i * 2) / 32768);
    at += size + (size % 2);
  }
  throw Error('只接受 22050 Hz 单声道 PCM16 WAV');
}

function evaluate({ group, file, bpm, firstBeat, notes }) {
  const pcm = decode(readFileSync(resolve(dirname(process.argv[2]), file)));
  const mode = { sing: 'voice', hum: 'voice', harp: 'harp', xiao: 'xiao' }[group];
  if (!mode || !notes.length || !(bpm > 0) || !Number.isFinite(firstBeat)) throw Error('缺少有效标注');
  const result = selectMelody(trackMono(pcm), pcm.length / SAMPLE_RATE, mode);
  const { events } = quantize(result, { tempo: bpm, firstBeat });
  const used = new Set();
  let aligned = 0;
  for (const ref of [...notes].sort((a, b) => a.start - b.start)) {
    const index = result.findIndex(
      (n, i) => !used.has(i) && ref.midi === n.midi && Math.abs(ref.start - n.start) <= 0.100001,
    );
    if (index < 0) continue;
    used.add(index);
    const spans = events.filter((e) => e.index === index);
    if (!spans.length) continue;
    const first = spans[0],
      last = spans.at(-1);
    const near = (tick, time) => Math.abs(tick - (time - firstBeat) * 8 * bpm) <= 120.0001;
    if (near(first.startTick, ref.start) && near(last.startTick + last.durationTicks, ref.end)) aligned++;
  }
  const ratio = estimateGrid(pcm).tempo / bpm;
  return {
    precision: used.size / (result.length || 1),
    recall: used.size / notes.length,
    f1: (2 * used.size) / (notes.length + result.length),
    matched: used.size,
    aligned,
    half: Number(Math.abs(ratio - 0.5) < 0.025),
    double: Number(Math.abs(ratio - 2) < 0.1),
  };
}

try {
  const groups = new Map();
  for (const sample of JSON.parse(readFileSync(process.argv[2], 'utf8'))) {
    if (!['tune', 'holdout'].includes(sample.split)) throw Error('缺少样本分组');
    const key = sample.group + '-' + sample.split;
    const row = evaluate(sample);
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(row);
  }
  for (const [group, rows] of groups) {
    const sum = (key) => rows.reduce((a, b) => a + b[key], 0);
    const mean = (key) => +(sum(key) / rows.length).toFixed(4);
    console.log({
      group,
      count: rows.length,
      precision: mean('precision'),
      recall: mean('recall'),
      f1: mean('f1'),
      rhythm: sum('matched') ? sum('aligned') / sum('matched') : null,
      half: sum('half'),
      double: sum('double'),
    });
  }
} catch {
  console.error('无法评测，请检查清单、标注和 22050 Hz 单声道 PCM16 WAV。');
  process.exitCode = 1;
}
