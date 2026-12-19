import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFile } from 'node:fs/promises';
import { recognize } from './eval/recognize.mjs';
import { parse } from '../../packages/core/dist/parser/index.js';

const expectedPath = new URL('./fixtures/regression/love-score.jsonc', import.meta.url);
const imagePath = new URL('./因为爱情-简谱.png', import.meta.url);
const resource = JSON.parse((await readFile(expectedPath, 'utf8')).replace(/^\/\/[^\n]*\n/, ''));
const expected = parse(resource.source.join('\n'));
const printedPath = process.argv[2];
const image = printedPath
  ? execFileSync(process.env.JIANPU_OMR_PYTHON ?? 'python3', [
    '-B', '-c',
    'import sys; from PIL import Image, ImageOps; ImageOps.exif_transpose(Image.open(sys.argv[1])).convert("RGB").save(sys.stdout.buffer, "PNG")',
    printedPath,
  ], { maxBuffer: 16 * 1024 * 1024 })
  : await readFile(imagePath);
const recognized = await recognize(image, image.readUInt32BE(20));
const actual = parse(recognized.source);
assert.ok(expected.score && actual.score, 'Both template and recognized source must parse to a score');

function tones(score) {
  return score.measures.map(({ notes }) => notes.map(note => ({
    type: note.type, pitch: note.pitch, octave: note.octave,
    duration: note.duration, dots: note.dots, accidental: note.accidental,
    isGrace: note.isGrace, slurGroup: note.slurGroup,
  })));
}

function syllables(score) {
  return score.measures.map(measure => measure.lyrics?.syllables ?? []);
}

function matchingLyrics(actualScore, expectedScore) {
  const actualLines = syllables(actualScore);
  let total = 0;
  let matched = 0;
  let matchedIgnoringPunctuation = 0;
  for (const [i, line] of syllables(expectedScore).entries()) {
    for (const [j, token] of line.entries()) {
      total += 1;
      const found = actualLines[i]?.[j];
      if (JSON.stringify(found) === JSON.stringify(token)) matched += 1;
      const withoutPunctuation = value => value?.text.replace(/\p{P}/gu, '');
      if (found && withoutPunctuation(found) === withoutPunctuation(token)) matchedIgnoringPunctuation += 1;
    }
  }
  return { matched, matchedIgnoringPunctuation, total };
}

const expectedRows = resource.source.filter(line => /^Q /.test(line)).length;
const actualTones = tones(actual.score);
const expectedTones = tones(expected.score);
assert.deepEqual(expected.errors, []);
if (printedPath) {
  const common = actualTones.slice(0, expectedTones.length);
  const withoutArches = values => values.map(measure => measure.map(({ slurGroup, ...tone }) => tone));
  assert.deepEqual(withoutArches(common), withoutArches(expectedTones),
    'The melody and timing of the template section must agree');
} else {
  assert.deepEqual(actual.errors, []);
  assert.equal(recognized.rows.length, expectedRows);
  assert.deepEqual(actualTones, expectedTones, 'Measure boundaries, pitch, timing and slur membership must agree');
}
assert.equal(actual.score.metadata.key, expected.score.metadata.key);
assert.equal(actual.score.metadata.tempo, expected.score.metadata.tempo);
assert.deepEqual(actual.score.metadata.timeSignature, expected.score.metadata.timeSignature);

function arcSpans(measures) {
  const spans = new Map();
  for (const [index, tone] of measures.flat().entries()) {
    if (tone.slurGroup === undefined) continue;
    const pair = spans.get(tone.slurGroup) ?? [index, index];
    pair[1] = index;
    spans.set(tone.slurGroup, pair);
  }
  return new Set(Array.from(spans.values(), pair => pair.join(':')));
}

const comparable = actualTones.flat();
const arches = new Set(comparable.map(note => note.slurGroup).filter(group => group !== undefined));
const lyrics = matchingLyrics(actual.score, expected.score);
if (!printedPath) {
  assert.equal(lyrics.total, 161, 'The reference must include all lyric syllables');
  assert.ok(lyrics.matched >= 145, 'Exact lyric accuracy must meet the baseline');
  assert.ok(lyrics.matchedIgnoringPunctuation >= 158, 'Lyric accuracy without punctuation must meet the baseline');
}
const result = {
  rows: recognized.rows.length, measures: actualTones.length, elements: comparable.length,
  arches: arches.size, diagnostics: actual.errors.length, lyrics,
};
if (printedPath) {
  assert.deepEqual(actual.errors.map(error => Number(/小节 (\d+)/.exec(error.message)?.[1])), [38]);
  assert.deepEqual(recognized.rows.at(-1).protectedMeasures, { count: 4, indexes: [1] });
  assert.match(recognized.source, /\| \[0 0\/7,\/ 7,\/ 1 2\/ \|/);
  assert.match(recognized.source, /\| \^5\/\/6 5 - -\] \|$/);
  for (const measure of actual.score.measures) {
    for (const note of measure.notes.filter(note => note.type === 'note')) {
      assert.equal(note.introGroup, measure.number >= 34 ? 1 : undefined);
    }
  }
  const expectedArches = arcSpans(expectedTones);
  const printedArches = arcSpans(actualTones.slice(0, expectedTones.length));
  Object.assign(result, {
    sharedMeasures: expectedTones.length,
    extraMeasures: actualTones.length - expectedTones.length,
    sharedArches: { matched: [...expectedArches].filter(span => printedArches.has(span)).length, total: expectedArches.size },
    tempo: actual.score.metadata.tempo,
    outroMeasures: [34, 40],
    remainingDiagnostics: actual.errors.map(error => error.message),
  });
}
console.log(JSON.stringify(result));
