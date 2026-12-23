import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const { chromium, expect } = require('@playwright/test');
const origin = 'https://singing.test';
const dist = new URL('../apps/web/dist/', import.meta.url);
const local = {
  id: 'm_bcd123456789',
  title: '本机唱名测试',
  source: '---\n标题：本机唱名测试\n调号：G\n拍号：4/4\n速度：120\n---\nQ 1 - 0 2 | 3 4 5 1 ||\n',
  createdAt: 1,
  updatedAt: 1,
};
const browser = await chromium.launch({
  executablePath: process.env.JIANPU_BROWSER_EXECUTABLE,
  headless: true,
});
try {
  for (const viewport of [{ width: 375, height: 667 }, { width: 1280, height: 800 }]) {
    const page = await browser.newPage({ viewport });
    page.on('pageerror', error => console.error(error));
    await page.context().route('**/*', async route => {
      const url = new URL(route.request().url());
      if (url.origin !== origin) return route.abort();
      const file = new URL(url.pathname === '/' ? 'index.html' : url.pathname.slice(1), dist);
      try {
        await route.fulfill({ path: fileURLToPath(file) });
      } catch {
        await route.abort();
      }
    });
    await page.addInitScript(({ local }) => {
      localStorage.setItem('hh-jianpu-my-scores', JSON.stringify([local]));
      const sung = new WeakSet();
      const notes = [];
      const originalWave = OscillatorNode.prototype.setPeriodicWave;
      const originalStart = OscillatorNode.prototype.start;
      const connect = AudioNode.prototype.connect;
      let analyser;
      OscillatorNode.prototype.setPeriodicWave = function (wave) {
        sung.add(this);
        return originalWave.call(this, wave);
      };
      OscillatorNode.prototype.start = function (time) {
        if (sung.has(this)) notes.push({ hz: this.frequency.value, time });
        return originalStart.call(this, time);
      };
      AudioNode.prototype.connect = function (target, ...args) {
        const result = connect.call(this, target, ...args);
        // 监听产品自己的峰值保护之后的混音，而不是 Tone 建立的静默占位输出。
        if (!analyser && target instanceof WaveShaperNode && target.curve?.length === 4096) {
          analyser = this.context.createAnalyser();
          analyser.fftSize = 1024;
          const silence = this.context.createGain();
          silence.gain.value = 0;
          connect.call(target, analyser);
          connect.call(analyser, silence);
          connect.call(silence, this.context.destination);
        }
        return result;
      };
      window.singingCheck = {
        notes,
        now: () => analyser?.context.currentTime ?? 0,
        peak: () => {
          if (!analyser) return 0;
          const wave = new Float32Array(analyser.fftSize);
          analyser.getFloatTimeDomainData(wave);
          return wave.reduce((peak, value) => Math.max(peak, Math.abs(value)), 0);
        },
      };
    }, { local });

    await page.goto(origin + '/#/labs');
    await page.getByRole('link', { name: /^MUSIC 唱谱/ }).click();
    await expect(page.getByRole('heading', { name: '唱谱', exact: true })).toBeVisible();
    await expect(page.getByRole('region', { name: '唱谱预览' }).getByText('si', { exact: true }).first()).toBeAttached();
    await page.getByRole('combobox', { name: '练习曲谱' }).click();
    for (const title of ['小星星', '练习(1)']) {
      await page.getByRole('option', { name: title, exact: true }).click();
      await expect(page.getByRole('combobox', { name: '练习曲谱' })).toContainText(title);
      await page.getByRole('combobox', { name: '练习曲谱' }).click();
    }
    await page.getByRole('option', { name: local.title }).click();
    await expect(page.getByRole('combobox', { name: '练习曲谱' })).toContainText(local.title);
    const chooseVoice = async (label) => {
      const voices = page.getByRole('combobox', { name: '人声音色' });
      await voices.click();
      await page.getByRole('option', { name: label }).click();
      await expect(voices).toContainText(label);
    };

    const play = page.getByRole('button', { name: '播放', exact: true });
    const pause = page.getByRole('button', { name: '暂停', exact: true });
    const stop = page.getByRole('button', { name: '停止', exact: true });
    await chooseVoice('清亮人声');
    await play.click();
    await expect(pause).toBeEnabled();
    await expect.poll(() => page.evaluate(() => window.singingCheck.notes.length)).toBeGreaterThan(0);
    await expect.poll(() => page.evaluate(() => window.singingCheck.peak())).toBeGreaterThan(0.015);
    const first = await page.evaluate(() => window.singingCheck.notes[0]);
    assert.ok(Math.abs(first.hz - 391.995) < 0.05, 'G 调的 1 应唱 G4');
    await page.waitForFunction(() => {
      const audio = window.singingCheck;
      const offset = audio.now() - audio.notes[0].time;
      return offset > 1.14 && offset < 1.45 && audio.peak() < 0.002;
    }, undefined, { timeout: 3500 });
    await page.waitForFunction(() => window.singingCheck.notes.some(note => Math.abs(note.hz - 440) < 0.05));
    const second = await page.evaluate(() => window.singingCheck.notes.find(note => Math.abs(note.hz - 440) < 0.05));
    assert.ok(Math.abs(second.time - first.time - 1.5) < 0.05, '延音与休止不应改变下一音起拍');
    await pause.click();
    await expect(page.getByRole('button', { name: '继续', exact: true })).toBeEnabled();
    await page.getByRole('button', { name: '继续', exact: true }).click();
    await expect(pause).toBeEnabled();
    await stop.click();
    await expect(play).toBeEnabled();
    await page.waitForFunction(() => window.singingCheck.peak() < 0.002);
    for (const label of ['柔和人声', '电子人声', 'Jennifer · 真人女声', 'Chengu · 真人男声', 'V13 · 合成男声']) {
      await chooseVoice(label);
      await play.click();
      await expect(pause).toBeEnabled();
      await expect.poll(() => page.evaluate(() => window.singingCheck.peak())).toBeGreaterThan(0.015);
      if (label === '柔和人声') {
        await chooseVoice('清亮人声');
        await expect(play).toBeEnabled();
      } else {
        await stop.click();
      }
      await page.waitForFunction(() => window.singingCheck.peak() < 0.002);
    }
    assert.equal(await page.evaluate(() => {
      const rows = JSON.parse(localStorage.getItem('hh-jianpu-my-scores') ?? '[]');
      return rows[0].source;
    }), local.source, '预览不应改写本机谱文');
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
    console.log(`PASS ${viewport.width}×${viewport.height}: 唱谱入口、本机谱、六音色切换、实际 G4/A4、延音/休止、暂停与停止`);
    await page.close();
  }
} finally {
  await browser.close();
}
