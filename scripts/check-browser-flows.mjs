import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { extname } from 'node:path';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const { chromium, expect } = require('@playwright/test');
const origin = 'https://jianpu.test';
const dist = new URL('../apps/web/dist/', import.meta.url);
const image = fileURLToPath(new URL('../experiments/jianpu-omr/因为爱情-简谱.png', import.meta.url));
const score = (name, notes) => `---\n标题：${name}\n调号：C\n拍号：4/4\n---\nQ | ${notes} |\n`;
const first = { id: 'm_abcd12345678', title: '浏览器验收 A', source: score('浏览器验收 A', '1 2 3 4') };
const second = { id: 'm_abcd12345679', title: '浏览器验收 B', source: score('浏览器验收 B', '5 6 7 1') };
const melody = score('识谱草稿', '3 2 1 2');
const lyrics = melody + 'C 春 夏 秋 冬\n';
const paths = {
  '.js': 'text/javascript', '.mjs': 'text/javascript', '.wasm': 'application/wasm',
  '.css': 'text/css', '.html': 'text/html', '.json': 'application/json',
};
const nativeRecognition = process.argv.includes('--native-omr');
const editorMotionOnly = process.argv.includes('--editor-motion');

async function verifyEditorViewMotion(page, isMobile) {
  const open = page.getByRole('button', { name: isMobile ? '编辑谱文' : '展开编辑区', exact: true });
  const close = page.getByRole('button', { name: isMobile ? '完成' : '折叠编辑区', exact: true });
  const activePanel = page.locator('.hh-score-view-enter');
  await expect(open).toBeVisible();
  await expect(activePanel).toHaveCount(0);
  await page.evaluate(() => {
    document.body.dataset.scoreViewAnimationCount = '0';
    document.addEventListener('animationstart', (event) => {
      if (event.animationName === 'hh-score-view-enter') {
        const count = Number(document.body.dataset.scoreViewAnimationCount);
        document.body.dataset.scoreViewAnimationCount = String(count + 1);
      }
    });
  });
  const body = page.locator('body');
  const editor = page.locator('.cm-content');
  await open.click();
  await expect(editor).toBeVisible();
  await expect(activePanel).toHaveCSS('animation-duration', '0.18s');
  await expect(body).toHaveAttribute('data-score-view-animation-count', '1');

  await close.click();
  await expect(editor).toBeHidden();
  await expect(page.locator('.editor-score-paper')).toBeVisible();
  await expect(body).toHaveAttribute('data-score-view-animation-count', '2');

  await page.emulateMedia({ reducedMotion: 'reduce' });
  await open.click();
  await expect(editor).toBeVisible();
  await expect(activePanel).toHaveCSS('animation-name', 'none');
  await close.click();
  await expect(editor).toBeHidden();
  await expect(activePanel).toHaveCSS('animation-name', 'none');
  await page.emulateMedia({ reducedMotion: 'no-preference' });
}

const viewports = nativeRecognition ? [{ width: 375, height: 667 }]
  : [{ width: 375, height: 667 }, { width: 1280, height: 800 }];
for (const viewport of viewports) {
  const browser = await chromium.launch({
    executablePath: process.env.JIANPU_BROWSER_EXECUTABLE ?? chromium.executablePath(),
    headless: true,
  });
  try {
    const page = await browser.newPage({ viewport });
    const modelRequests = [];
    await page.context().route('**/*', async route => {
      const url = new URL(route.request().url());
      if (url.origin !== origin) return route.abort();
      if (url.pathname.endsWith('.onnx')) modelRequests.push(url.pathname);
      const file = new URL(url.pathname === '/' ? 'index.html' : url.pathname.slice(1), dist);
      try {
        await route.fulfill({ path: fileURLToPath(file), contentType: paths[extname(file.pathname)] });
      } catch {
        await route.abort();
      }
    });
    await page.addInitScript(({ first, second, nativeRecognition }) => {
      if (!localStorage.getItem('hh-jianpu-my-scores')) {
        localStorage.setItem('hh-jianpu-my-scores', JSON.stringify([first, second].map(entry =>
          ({ ...entry, createdAt: 1, updatedAt: 1 }))));
      }
      if (nativeRecognition) return;
      // 保留真实的文件读取、图片解码、弹窗和保存。让 Worker 完成时机可控。
      window.__recognitionJobs = [];
      const NativeWorker = window.Worker;
      window.Worker = class {
        constructor(url, options) {
          if (!String(url).includes('/browser-engine.worker')) return new NativeWorker(url, options);
        }
        postMessage() { window.__recognitionJobs.push(this); }
        terminate() { this.canceled = true; }
      };
    }, { first, second, nativeRecognition });
    const open = async (id) => {
      await page.evaluate(id => { location.hash = `/score/${id}`; }, id);
      await expect(page.getByRole('button', { name: '从图片识别简谱' })).toBeVisible();
    };
    const start = async (attempt) => {
      await page.getByRole('button', { name: '从图片识别简谱' }).click();
      await page.locator('input[type=file]').setInputFiles(image);
      await page.getByRole('button', { name: '开始识别' }).click();
      if (!nativeRecognition) await page.waitForFunction(count => window.__recognitionJobs.length === count, attempt);
    };
    const finish = (attempt, type, source) => page.evaluate(({ attempt, type, source }) => {
      window.__recognitionJobs[attempt].onmessage?.({ data: {
        type, result: { source, rows: [], issues: [] },
      } });
    }, { attempt, type, source });

    await page.goto(origin + `/#/score/${first.id}`);
    if (nativeRecognition) {
      for (const phase of ['cold', 'worker-reuse', 'reload-cache']) {
        if (phase === 'reload-cache') await page.reload();
        modelRequests.length = 0;
        const started = performance.now();
        await start(0);
        await expect(page.getByRole('heading', { name: '旋律草稿' })).toBeVisible({ timeout: 60_000 });
        const melodyMs = Math.round(performance.now() - started);
        await expect(page.getByRole('heading', { name: '识别完成' })).toBeVisible({ timeout: 60_000 });
        const totalMs = Math.round(performance.now() - started);
        assert.equal(modelRequests.length, phase === 'cold' ? 2 : 0);
        console.log(JSON.stringify({ phase, melodyMs, totalMs, modelRequests: modelRequests.length }));
        await page.getByRole('dialog').getByRole('button', { name: '关闭', exact: true }).click();
      }
      continue;
    }
    await verifyEditorViewMotion(page, viewport.width < 768);
    console.log(`PASS Chromium ${viewport.width}×${viewport.height}: editor/preview motion in both directions, reduced-motion fallback`);
    if (editorMotionOnly) continue;
    await start(1);
    await page.getByRole('dialog').getByRole('button', { name: '关闭', exact: true }).click();
    await page.waitForFunction(() => window.__recognitionJobs[0].canceled === true);
    assert.equal(await page.evaluate(() => window.__recognitionJobs[0].canceled), true);
    await start(2);
    await finish(0, 'result', score('取消的结果', '3 3 3 3'));
    await finish(1, 'melody', melody);
    const editor = page.getByRole('textbox', { name: '识别结果', exact: true });
    await expect(editor).toHaveValue(melody);
    const edited = melody.replace('识谱草稿', '手工改过标题');
    await editor.fill(edited);
    await finish(1, 'result', lyrics);
    await expect(editor).toHaveValue(edited);
    await page.getByText('预览歌词合并', { exact: true }).click();
    await page.getByRole('button', { name: '将歌词合并到草稿' }).click();
    await expect(editor).toHaveValue(edited + 'C 春 夏 秋 冬\n');
    await page.getByRole('button', { name: '替换内容' }).click();
    await open(second.id);
    await expect(page.getByText('— 浏览器验收 B', { exact: true }).first()).toBeAttached();
    await page.waitForFunction(({ id, expected }) =>
      JSON.parse(localStorage.getItem('hh-jianpu-my-scores') ?? '[]').some(item =>
        item.id === id && item.source === expected),
    { id: first.id, expected: edited + 'C 春 夏 秋 冬\n' });
    await open(first.id);
    const restoredTitle = page.getByText('— 手工改过标题', { exact: true }).first();
    await expect(restoredTitle).toBeAttached();
    await page.reload();
    await expect(restoredTitle).toBeAttached();

    await page.evaluate(() => {
      const write = Storage.prototype.setItem;
      window.__rejectScoreWrite = true;
      Storage.prototype.setItem = function (key, value) {
        if (window.__rejectScoreWrite && key === 'hh-jianpu-my-scores') {
          throw new DOMException('Mocked storage quota', 'QuotaExceededError');
        }
        return write.call(this, key, value);
      };
    });
    await start(1);
    const recovered = score('重试后保留识谱结果', '1 3 5 3');
    await finish(0, 'result', recovered);
    await page.getByRole('button', { name: '替换内容' }).click();
    await expect(page.getByText('本地保存失败，请重试或下载备份。', { exact: true }).first()).toBeAttached();
    await page.evaluate(() => { window.__rejectScoreWrite = false; });
    await page.getByRole('button', { name: '重试', exact: true }).first().click();
    await page.waitForFunction(({ id, expected }) =>
      JSON.parse(localStorage.getItem('hh-jianpu-my-scores') ?? '[]').some(item =>
        item.id === id && item.source === expected),
    { id: first.id, expected: recovered });
    console.log(`PASS Chromium ${viewport.width}×${viewport.height}: cancel, draft edits, lyrics preview, save, switch, reload, failed save recovery`);
  } finally {
    await browser.close();
  }
}
