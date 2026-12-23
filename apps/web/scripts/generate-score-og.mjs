/**
 * 生成公共曲谱单曲页的 1200×630 分享预览图。
 * 需要本机 Chrome / Chromium；生成结果写入 apps/web/public/scores/og/ 并随构建发布。
 * 用法：node --import tsx scripts/generate-score-og.mjs [--chrome=/path/to/chrome]
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = path.dirname(fileURLToPath(import.meta.url));
const webRoot = path.resolve(root, '..');
const outputDirectory = path.join(webRoot, 'public/scores/og');
const { renderScoreOgPages } = await import('../src/scores/render.tsx');

const chromeArg = process.argv.find(arg => arg.startsWith('--chrome='));
const candidates = [
  chromeArg?.slice('--chrome='.length),
  process.env.CHROME_PATH,
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  'google-chrome',
  'chromium',
  'chromium-browser',
].filter(Boolean);

function resolveChrome() {
  for (const candidate of candidates) {
    if (candidate.includes('/') && fs.existsSync(candidate)) return candidate;
    try {
      execFileSync('which', [candidate], { stdio: 'ignore' });
      return candidate;
    } catch {
      // try next
    }
  }
  throw new Error('未找到 Chrome / Chromium；可通过 CHROME_PATH 或 --chrome=/path/to/chrome 指定。');
}

const chrome = resolveChrome();
const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'hh-score-og-'));
const profile = path.join(tempRoot, 'profile');
fs.mkdirSync(outputDirectory, { recursive: true });

try {
  for (const page of renderScoreOgPages()) {
    const htmlPath = path.join(tempRoot, `${page.slug}.html`);
    const pngPath = path.join(outputDirectory, `${page.slug}.png`);
    fs.writeFileSync(htmlPath, page.html);
    fs.rmSync(pngPath, { force: true });
    execFileSync(chrome, [
      '--headless=new',
      '--disable-gpu',
      '--hide-scrollbars',
      '--no-sandbox',
      '--force-device-scale-factor=1',
      `--user-data-dir=${profile}`,
      '--window-size=1200,630',
      '--virtual-time-budget=1200',
      `--screenshot=${pngPath}`,
      pathToFileURL(htmlPath).href,
    ], { stdio: 'ignore' });
    if (!fs.existsSync(pngPath)) throw new Error(`未生成预览图：${pngPath}`);
    console.log(`Generated public/scores/og/${page.slug}.png`);
  }
} finally {
  fs.rmSync(tempRoot, { recursive: true, force: true });
}
