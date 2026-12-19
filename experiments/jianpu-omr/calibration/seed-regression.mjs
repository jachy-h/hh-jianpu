// 将已有渲染图加入开发回归，校对答案沿用已有回归脚本使用的模板。
import { readFile, mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { execFileSync } from 'node:child_process';
import { sha256 } from './dataset.mjs';

const out = process.argv[2];
if (!out) throw new Error('Specify a directory for regression samples');
const file = new URL('../因为爱情-简谱.png', import.meta.url);
const bytes = await readFile(file);
const fixture = new URL('../fixtures/regression/love-score.jsonc', import.meta.url);
const { source } = JSON.parse((await readFile(fixture, 'utf8')).replace(/^\/\/[^\n]*\n/, ''));
await mkdir(out, { recursive: true });

async function writeSample(name, origin, image) {
  const hash = sha256(image);
  const base64 = image.toString('base64');
  const sample = {
    version: 1, hash, inputHash: hash, song: '因为爱情', origin, kind: 'synthetic',
    image: { name: name + '.png', type: 'image/png', original: base64, input: base64 },
    draft: null, reference: { scope: 'page', source: source.join('\n'), lyrics: true, unsupported: [] },
  };
  await writeFile(join(out, name + '.omr.json'), JSON.stringify(sample), { flag: 'wx' });
}

await writeSample('love', 'historical-regression', bytes);
if (process.argv.includes('--variants')) {
  const variants = [
    ['love-small', 'synthetic-low-resolution', 'image.resize((round(image.width * .72), round(image.height * .72)), Image.Resampling.LANCZOS)'],
    ['love-rotated', 'synthetic-tilted', 'image.rotate(1.5, resample=Image.Resampling.BICUBIC, expand=True, fillcolor="white")'],
    ['love-scan', 'synthetic-scan', 'ImageEnhance.Contrast(image).enhance(.78)'],
  ];
  for (const [name, origin, transform] of variants) {
    const image = execFileSync(process.env.JIANPU_OMR_PYTHON ?? 'python3', [
      '-B', '-c', 'import io,sys; from PIL import Image,ImageEnhance; '
      + 'image=Image.open(io.BytesIO(sys.stdin.buffer.read())).convert("RGB"); '
      + transform + '.save(sys.stdout.buffer, "PNG")',
    ], { input: bytes, maxBuffer: 16 * 1024 * 1024 });
    await writeSample(name, origin, image);
  }
}
