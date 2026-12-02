// 将已有渲染图加入开发回归，校对答案沿用已有回归脚本使用的模板。
import { readFile, mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { sha256 } from './dataset.mjs';

const out = process.argv[2];
if (!out) throw new Error('Specify a directory for regression samples');
const file = new URL('../因为爱情-简谱.png', import.meta.url);
const bytes = await readFile(file);
const fixture = new URL('../../../packages/score-library/resources/scores/examples/因为爱情-20261109-210150.jsonc', import.meta.url);
const { source } = JSON.parse((await readFile(fixture, 'utf8')).replace(/^\/\/[^\n]*\n/, ''));
const hash = sha256(bytes);
const base64 = bytes.toString('base64');
const sample = {
  version: 1, hash, inputHash: hash, song: '因为爱情', origin: 'historical-regression', kind: 'synthetic',
  image: { name: '因为爱情-简谱.png', type: 'image/png', original: base64, input: base64 },
  draft: null, reference: { scope: 'page', source: source.join('\n'), lyrics: true, unsupported: [] },
};
await mkdir(out, { recursive: true });
await writeFile(join(out, 'love.omr.json'), JSON.stringify(sample), { flag: 'wx' });
