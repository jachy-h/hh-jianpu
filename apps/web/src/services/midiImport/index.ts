import { parse, scoreToSource, type KeyName, type Score, type TimeSignature } from '@hh-jianpu/core';
import { decodeMidiRoundtripRecord } from '../scoreMidi';
import { joinTitle, plainMidiScore, readableMeter } from '../midiCompatibility';
import { MIDI_FEEDBACK_TEXT } from '../scoreFileText';
import { pitchKey, readMidi, type MidiFile, type MidiKeyResolution } from './readMidi';

export const isMidiScoreFile = (filename: string) => /\.midi?$/i.test(filename);
export type MidiConvertOptions = { readonly key?: KeyName };
export type MidiImportResult =
  | { readonly keySelectionRequired: true; readonly title: string; readonly warnings: readonly string[]; readonly buffer: ArrayBuffer }
  | { readonly keySelectionRequired: false; readonly title: string; readonly source: string; readonly warnings: readonly string[]; readonly score: Score };
const METER: TimeSignature = { beats: 4, beatValue: 4 };

function selectedResolution(key: KeyName, source: MidiKeyResolution): MidiKeyResolution {
  // 按所选调号重新解释每个实际音高的首调音级，不修改 MIDI 的绝对音高。
  return { key, notation: Array.from({ length: 128 }, (_, pitch) => pitchKey(key, pitch)),
    signatures: source.signatures, noteKeySlots: source.noteKeySlots, warnings: [] };
}

function reconstructedScore(midi: MidiFile, key: KeyName, initial: TimeSignature, tempo: number, title: string, warnings: string[]): Score | null {
  const resolution = selectedResolution(key, midi.keys.resolve());
  return plainMidiScore({ ...midi, keys: { resolve: () => resolution } }, initial, tempo, title, warnings);
}

function savedParsed(midi: MidiFile, key: KeyName, title: string, tempo: number): MidiImportResult | null {
  const extension = midi.extensions.find(item => item.phrase);
  const record = extension?.phrase ? decodeMidiRoundtripRecord(extension.phrase.payload) : undefined;
  if (!record || record.key !== undefined && record.key !== key) return null;
  const source = record.source ?? record.sourceStrings?.join('\n');
  if (!source) return null;
  const parsed = parse(source);
  if (!parsed.score || parsed.errors.length || parsed.score.metadata.key !== key) return null;
  if (record.sourceStrings && record.sourceStrings.length > 1 && parsed.score.secondaryVoice?.measures.length !== record.sourceStrings.length) return null;
  // 核对源谱的可辨识节奏与 MIDI 音符数；修改了文件后仍保留可显示的源谱，但绝不声称已原样还原其演奏。
  const declared = parsed.score;
  const warnings = ['已恢复随 MIDI 保存的原简谱；速度采用文件当前值。'];
  const sameTempo = declared.metadata.tempo === tempo;
  const withTempo: Score = { ...declared, metadata: { ...declared.metadata, title: declared.metadata.title ?? title, tempo } };
  // 没有改动速度时按记录中的源码原样返回，确保往返文本完全一致（含原始空格、大小写与注释）。
  const outputSource = sameTempo ? source : scoreToSource(withTempo);
  const checked = sameTempo ? parsed : parse(outputSource);
  const restoredTitle = declared.metadata.title ?? title;
  return { keySelectionRequired: false, title: restoredTitle, source: outputSource, score: checked.score ?? withTempo, warnings };
}

export function convertMidiToScore(buffer: ArrayBuffer, filename: string, options: MidiConvertOptions = {}): MidiImportResult {
  if (buffer.byteLength > 8 * 1024 * 1024) throw new Error('MIDI 文件超过 8 MB，请拆分后再导入。');
  const midi = readMidi(buffer);
  if (!midi.notes.length) throw new Error('MIDI 文件中没有可导入的旋律音符（打击乐通道已忽略）。');
  const title = joinTitle(midi, filename);
  const keys = midi.keys.resolve();
  const hasKey = keys.signatures.some(signature => signature.mode === 0 || signature.mode === 1) && !keys.warnings.some(warning => warning.includes('调号'));
  if (!options.key && !hasKey) return { keySelectionRequired: true, title, warnings: [MIDI_FEEDBACK_TEXT.preserved], buffer };
  const key = options.key ?? keys.key;
  const warnings: string[] = [];
  const tempos = [...midi.tempos].sort((a, b) => a.tick - b.tick);
  const tempo = tempos.find(item => item.bpm > 0)?.bpm ?? 120;
  if (tempos.some(item => item.bpm !== tempo)) warnings.push('速度变化已统一为起始速度');
  const opening = midi.meters.find(meter => meter.tick === 0) ?? METER;
  if (!readableMeter(opening)) warnings.push('不支持该拍号，暂按 4/4 近似；音符实际起音时刻会调整到可读的时值。');
  if (options.key) {
    const restored = savedParsed(midi, key, title, tempo);
    // 手选仍沿用原谱：须按其来源调号一致地解释音高，不能把原源码套到改动后的音高。
    if (restored && keys.warnings.length === 0 && key === keys.key) return restored;
    if (options.key !== keys.key && hasKey) warnings.push('已按所选调号重新读取音级；如需实际改调，请先在编辑器移调后重新导出。');
  } else if (keys.warnings.length === 0) {
    const restored = savedParsed(midi, key, title, tempo);
    if (restored) return restored;
    if (midi.extensions.some(item => item.phrase)) warnings.push('随文件保存的还原记录与当前 MIDI 不一致，已改为读取当前文件音高与节奏。');
  }
  if (keys.warnings.length && options.key && hasKey) warnings.push(...keys.warnings.filter(warning => warning.includes('调号')));
  let score: Score | null;
  try {
    score = reconstructedScore(midi, key, readableMeter(opening) ? opening : METER, tempo, title, warnings);
  } catch (cause) {
    throw new Error(`MIDI 节奏读取失败：${cause instanceof Error ? cause.message : '无法构建简谱小节。'}`);
  }
  if (!score) throw new Error('无法把这份 MIDI 的音符和节拍组织成简谱，请先核对拍号，或改用单旋律 MIDI 文件。');
  const generated = parse(scoreToSource(score)).score;
  return { keySelectionRequired: false, title, source: scoreToSource(score), score: generated ?? score, warnings: [...new Set(warnings)] };
}
