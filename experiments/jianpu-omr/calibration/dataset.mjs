import { createHash } from 'node:crypto';
import { mkdir, readdir, readFile, writeFile, link, unlink, stat, rename, rmdir } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

export const DEFAULT_DATASET = fileURLToPath(new URL('../../../local-data/omr', import.meta.url));
export const sha256 = data => createHash('sha256').update(data).digest('hex');

export function inputImage(sample) {
  const image = Buffer.from(sample.image.input, 'base64');
  if (image.length < 33 || image.subarray(0, 8).toString('hex') !== '89504e470d0a1a0a' ||
      image.toString('ascii', 12, 16) !== 'IHDR') throw new Error('Expected a normalized PNG');
  const width = image.readUInt32BE(16);
  const height = image.readUInt32BE(20);
  if (!width || !height || width > 2200 || height > 3600 || width * height > 6000000) {
    throw new Error('PNG exceeds the recognition image limits');
  }
  return { image, height };
}

const validText = value => typeof value === 'string' && value.trim().length > 0;
const positive = value => Number.isSafeInteger(value) && value > 0;

export function validate(sample) {
  const { version, image, hash, inputHash, song, origin, kind, draft, reference: ref } = sample;
  if (version !== 1 || !validText(song) || !validText(origin) ||
      !['screenshot', 'scan', 'photo', 'other', 'synthetic'].includes(kind) ||
      !validText(image?.name) || !validText(image?.original) || !validText(image?.input) ||
      !['draft', 'row', 'page'].includes(ref?.scope) || typeof ref.source !== 'string' ||
      typeof ref.lyrics !== 'boolean' || !Array.isArray(ref.unsupported) || !ref.unsupported.every(positive) ||
      (ref.minutes !== undefined && (ref.scope !== 'page' || !Number.isFinite(ref.minutes) || ref.minutes < 0)) ||
      (draft !== null && (typeof draft?.source !== 'string' || !Array.isArray(draft.rows)))) {
    throw new Error('Invalid calibration sample');
  }
  if (ref.scope === 'row' && (!positive(ref.row?.line) || !Number.isSafeInteger(ref.row.index) ||
      ref.row.index < 0 || !Number.isFinite(ref.row.top) || !Number.isFinite(ref.row.bottom) ||
      ref.row.top < 0 || ref.row.bottom > 1 || ref.row.top >= ref.row.bottom)) {
    throw new Error('Row samples require a valid source line and image coordinates');
  }
  if (sha256(Buffer.from(image.original, 'base64')) !== hash || sha256(inputImage(sample).image) !== inputHash) {
    throw new Error('Image hashes do not match sample contents');
  }
}

const name = label => label.normalize('NFKC').trim().toLowerCase();

export async function importSample(dataset, file) {
  return saveSample(dataset, JSON.parse(await readFile(file, 'utf8')));
}

export async function saveSample(dataset, sample) {
  validate(sample);
  const content = JSON.stringify(sample);
  const revision = sha256(content);
  const dir = join(dataset, 'samples', sample.hash);
  await mkdir(dir, { recursive: true });
  const temporary = join(dir, `.part-${process.pid}-${crypto.randomUUID()}`);
  await writeFile(temporary, content, { flag: 'wx' });
  try {
    await link(temporary, join(dir, revision + '.json'));
    return 'imported';
  } catch (error) {
    if (error.code !== 'EEXIST') throw error;
    return 'duplicate';
  } finally {
    await unlink(temporary);
  }
}

async function revisions(dir) {
  const entries = await readdir(dir);
  const data = await Promise.all(entries.filter(entry => /^[0-9a-f]{64}\.json$/.test(entry)).map(async file => {
    const path = join(dir, file);
    const [text, info] = await Promise.all([readFile(path, 'utf8'), stat(path)]);
    const sample = JSON.parse(text);
    validate(sample);
    return { sample, revision: file.slice(0, -5), time: info.mtimeMs };
  }));
  data.sort((a, b) => a.time - b.time || a.revision.localeCompare(b.revision));
  return data;
}

async function optionalJson(path) {
  return JSON.parse(await readFile(path, 'utf8').catch(error => {
    if (error.code !== 'ENOENT') throw error;
    return '{}';
  }));
}

export async function snapshot(dataset) {
  const lock = join(dataset, '.split-lock');
  await mkdir(lock).catch(error => {
    if (error.code === 'EEXIST') throw new Error('Another process is assigning dataset splits.');
    throw error;
  });
  try {
    return await assignSplits(dataset, lock);
  } finally {
    await rmdir(lock);
  }
}

async function assignSplits(dataset, lock) {
  const root = join(dataset, 'samples');
  const images = [];
  for (const hash of (await readdir(root)).filter(entry => /^[a-f0-9]{64}$/.test(entry)).sort()) {
    const history = await revisions(join(root, hash));
    if (!history.length) continue;
    const page = history.findLast(item => item.sample.reference.scope === 'page');
    const rows = new Map();
    for (const item of history) {
      const { scope, row } = item.sample.reference;
      if (scope === 'row') rows.set(`${item.sample.inputHash}:${row.index}`, item);
    }
    const latest = history.at(-1);
    const currentRows = [...rows.values()].filter(item => item.sample.inputHash === latest.sample.inputHash);
    const selected = page ? [page] : currentRows.length ? currentRows : [latest];
    images.push({ history, selected });
  }
  // A song and a source each define a grouping constraint. Link transitive overlaps.
  const groups = new Map();
  function rootOf(key) {
    if (!groups.has(key)) groups.set(key, key);
    let root = key;
    while (groups.get(root) !== root) root = groups.get(root);
    return root;
  }
  for (const { history } of images) {
    const keys = history.flatMap(({ sample }) => ['song:' + name(sample.song), 'origin:' + name(sample.origin)]);
    const roots = [...new Set(keys.map(rootOf))].sort();
    for (const key of roots.slice(1)) groups.set(key, roots[0]);
  }

  const overrides = await optionalJson(join(dataset, 'splits.json'));
  const existing = await optionalJson(join(dataset, 'assigned-splits.json'));
  const assignments = new Map();
  const choices = [...Object.entries(existing), ...Object.entries(overrides), ['origin:historical-regression', 'regression']];
  for (const [key, split] of choices) {
    if (!['train', 'validation', 'test', 'regression'].includes(split)) throw new Error(`Invalid split for ${key}`);
    const group = rootOf(key);
    if (assignments.has(group) && assignments.get(group) !== split) {
      throw new Error(`Conflicting splits within linked song/source group ${group}`);
    }
    assignments.set(group, split);
  }
  function splitFor(key) {
    const group = rootOf(key);
    const bucket = parseInt(sha256(group).slice(0, 4), 16) % 10;
    return assignments.get(group) ?? (bucket < 6 ? 'train' : bucket < 8 ? 'validation' : 'test');
  }
  const assigned = Object.fromEntries([...groups.keys()].sort().map(key => [key, splitFor(key)]));
  const temporary = join(lock, 'assigned-splits.json');
  try {
    await writeFile(temporary, JSON.stringify(assigned, null, 2));
    await rename(temporary, join(dataset, 'assigned-splits.json'));
  } finally {
    await unlink(temporary).catch(error => { if (error.code !== 'ENOENT') throw error; });
  }
  return images.flatMap(({ selected }) => selected.map(({ sample, revision }) =>
    ({ sample, revision, split: splitFor('song:' + name(sample.song)) })));
}
