import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { Readable } from 'node:stream';
import { evaluateScore } from './score.mjs';
import { importSample, sha256, snapshot } from './dataset.mjs';
import { createRecognitionMiddleware } from '../../../apps/web/server/recognition/api.mjs';

const regions = [{ top: .1, bottom: .2 }, { top: .4, bottom: .55 }, { top: .7, bottom: .8 }];
const source = 'Q 1 2 3 4 |\nQ 5 6 7 1 |\nQ 4 3 2 1 ||';
const sample = { draft: { rows: regions }, reference: { scope: 'page', source, lyrics: false, unsupported: [] } };

test('an octave error counts even while parser has no diagnostics', () => {
  const score = evaluateScore(sample, { source: source.replace('5 6', "5' 6"), rows: regions });
  assert.equal(score.totals.correct, 2);
  assert.equal(score.diagnostics.length, 0);
  assert.equal(score.errors.find(e => e.category === 'octave').measure, 2);
});

test('a missing row does not shift the remaining rows', () => {
  const score = evaluateScore(sample, { source: source.replace('Q 5 6 7 1 |\n', ''), rows: [regions[0], regions[2]] });
  assert.equal(score.totals.missingRows, 1);
  assert.deepEqual(score.measureResults, { 1: true, 2: false, 3: true });
});

test('partial confirmation scores only the selected line, also when an earlier row disappeared', () => {
  const partial = { ...sample, reference: { ...sample.reference, scope: 'row', row: { ...regions[1], line: 2, index: 1 } } };
  const score = evaluateScore(partial, { source: source.slice(source.indexOf('\n') + 1), rows: regions.slice(1) });
  assert.equal(score.totals.measures, 1);
  assert.deepEqual(score.measureResults, { 2: true });
});

test('unreadable pages count as missed confirmed measures and exclusions stay visible', () => {
  const excluded = { ...sample, reference: { ...sample.reference, unsupported: [2] } };
  const score = evaluateScore(excluded, null, 'cannot read');
  assert.equal(score.totals.excluded, 1);
  assert.equal(score.totals.measures, 2);
  assert.deepEqual(score.measureResults, { 1: false, 3: false });
});

test('a missing numeral inside a measure does not turn later lyrics into wrong lyrics', () => {
  const score = evaluateScore({ ...sample, draft: null, reference: {
    scope: 'page', source: 'Q 1 2 3 4 ||\nC 甲 乙 丙 丁', lyrics: true, unsupported: [],
  } }, { source: 'Q 1 3 4 ||\nC 甲 丙 丁', rows: [regions[0]] });
  assert.equal(score.totals.correctLyrics, 3);
  assert.equal(score.totals.lyrics, 4);
});

test('import deduplicates exact revisions and preserves a split when a new source joins a song', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'jianpu-calibration-'));
  try {
    const bytes = await readFile(new URL('../因为爱情-简谱.png', import.meta.url));
    const hash = sha256(bytes);
    const sourceFile = join(directory, 'in.omr.json');
    const img = bytes.toString('base64');
    const fixture = {
      version: 1, hash, inputHash: hash, song: 'Example', origin: 'First book', kind: 'screenshot',
      image: { name: 'example.png', original: img, input: img }, draft: null,
      reference: sample.reference,
    };
    await writeFile(sourceFile, JSON.stringify(fixture));
    assert.equal(await importSample(directory, sourceFile), 'imported');
    assert.equal(await importSample(directory, sourceFile), 'duplicate');
    const [initial] = await snapshot(directory);
    await writeFile(sourceFile, JSON.stringify({ ...fixture, origin: 'Earlier book', reference: { ...sample.reference, lyrics: true } }));
    assert.equal(await importSample(directory, sourceFile), 'imported');
    const [current] = await snapshot(directory);
    assert.notEqual(current.revision, initial.revision);
    assert.equal(current.split, initial.split);
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});

test('whole-page saves write once into the evaluation dataset and reject a different origin', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'jianpu-calibration-save-'));
  try {
    const image = (await readFile(new URL('../因为爱情-简谱.png', import.meta.url))).toString('base64');
    const handle = createRecognitionMiddleware({ sampleDataset: directory });
    const body = {
      image: { name: 'example.png', original: image, input: image }, kind: 'other',
      draft: null, reference: sample.reference,
    };
    async function send(origin) {
      const request = Object.assign(Readable.from([Buffer.from(JSON.stringify(body))]), {
        method: 'POST', url: '/api/recognition-lab/save-sample',
        headers: { host: '127.0.0.1:4000', origin, 'content-type': 'application/json' },
        socket: { remoteAddress: '127.0.0.1' },
      });
      const output = {};
      await handle(request, {
        writeHead(status) { output.status = status; },
        end(content) { output.body = JSON.parse(content); },
      }, () => assert.fail('Save route skipped'));
      return output;
    }
    assert.equal((await send('https://example.com')).status, 403);
    assert.deepEqual(await send('http://127.0.0.1:4000'), { status: 200, body: { duplicate: false } });
    assert.deepEqual(await send('http://127.0.0.1:4000'), { status: 200, body: { duplicate: true } });
    const entries = await snapshot(directory);
    assert.equal(entries.length, 1);
    assert.deepEqual(entries[0].sample.reference, sample.reference);
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});
