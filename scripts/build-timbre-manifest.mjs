#!/usr/bin/env node
/**
 * 生成 Web 端音色清单：记录每个采样的 URL、字节数、SHA-256 和循环点。
 * 清单版本由文件内容自动计算；素材变化但未重新生成时，--check 会失败。
 */
import { createHash } from 'node:crypto';
import { readFile, readdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const WEB = path.join(ROOT, 'apps', 'web');
const PUBLIC_DIR = path.join(WEB, 'public');
const SOURCE = path.join(WEB, 'src', 'services', 'timbre-samples.json');
const OUTPUT = path.join(WEB, 'src', 'services', 'timbre-manifest.json');
const PIANO_DIR = path.join(PUBLIC_DIR, 'audio', 'piano');
const PIANO_INSTRUMENT_ID = 'natural-piano';
const PIANO_BASE_URL = 'audio/piano/';

function sha256(value) {
  return createHash('sha256').update(value).digest('hex');
}

async function fileRecord(relativePath, url) {
  const bytes = await readFile(path.join(PUBLIC_DIR, relativePath));
  return { url, bytes: bytes.byteLength, sha256: sha256(bytes) };
}

function pianoNote(filename) {
  const match = /^([A-G])(s?)([0-9])\.mp3$/.exec(filename);
  if (!match) throw new Error(`无法从钢琴文件名还原音名：${filename}`);
  return `${match[1]}${match[2] ? '#' : ''}${match[3]}`;
}

async function buildManifest() {
  const source = JSON.parse(await readFile(SOURCE, 'utf8'));
  const instruments = {};

  const pianoFiles = (await readdir(PIANO_DIR))
    .filter(filename => filename.endsWith('.mp3'))
    .sort((a, b) => a.localeCompare(b, 'en'));
  if (pianoFiles.length !== 30) throw new Error(`钢琴采样应为 30 个，实际 ${pianoFiles.length} 个`);
  const pianoSamples = {};
  for (const filename of pianoFiles) {
    const note = pianoNote(filename);
    pianoSamples[note] = await fileRecord(path.join('audio', 'piano', filename), filename);
  }
  instruments[PIANO_INSTRUMENT_ID] = { baseUrl: PIANO_BASE_URL, samples: pianoSamples };

  for (const [instrumentId, notes] of Object.entries(source)) {
    const samples = {};
    for (const note of Object.keys(notes).sort((a, b) => a.localeCompare(b, 'en'))) {
      const definition = notes[note];
      if (typeof definition?.url !== 'string') throw new Error(`${instrumentId}/${note} 缺少 URL`);
      const record = await fileRecord(
        path.join('labs', 'timbres', ...definition.url.split('/')),
        definition.url,
      );
      if ((definition.loopStart === undefined) !== (definition.loopEnd === undefined)) {
        throw new Error(`${instrumentId}/${note} 的循环点必须同时提供起点和终点`);
      }
      if (definition.loopStart !== undefined) {
        record.loopStart = definition.loopStart;
        record.loopEnd = definition.loopEnd;
      }
      samples[note] = record;
    }
    instruments[instrumentId] = { baseUrl: 'labs/timbres/', samples };
  }

  const fingerprint = Object.entries(instruments).flatMap(([instrumentId, instrument]) =>
    Object.entries(instrument.samples).map(([note, sample]) => [
      instrumentId, note, sample.url, sample.bytes, sample.sha256,
      sample.loopStart ?? null, sample.loopEnd ?? null,
    ]),
  );
  const version = sha256(JSON.stringify(fingerprint)).slice(0, 16);
  return { version, instruments };
}

const manifest = await buildManifest();
const serialized = `${JSON.stringify(manifest, null, 2)}\n`;

if (process.argv.includes('--check')) {
  const existing = await readFile(OUTPUT, 'utf8').catch(() => '');
  if (existing.replace(/\r\n/g, '\n') !== serialized) {
    console.error('音色清单已过期，请运行 pnpm manifest:timbres 重新生成。');
    process.exit(1);
  }
  console.log(`音色清单一致：${manifest.version}`);
} else {
  await writeFile(OUTPUT, serialized);
  const sampleCount = Object.values(manifest.instruments)
    .reduce((total, instrument) => total + Object.keys(instrument.samples).length, 0);
  console.log(`已生成 ${path.relative(ROOT, OUTPUT)}：${Object.keys(manifest.instruments).length} 个音色，${sampleCount} 个采样，版本 ${manifest.version}`);
}
