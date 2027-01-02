import fs from 'node:fs';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  detectInstallPlatform,
  initMInstallPrompt,
  isInAppBrowser,
  isStandaloneMode,
  promptMInstall,
  resetMInstallPromptForTest,
} from '../pwa';
import { M_PWA_COPY } from '../pwaConfig';

const webFile = (relativePath: string): string =>
  new URL(`../../../${relativePath}`, import.meta.url).pathname;

afterEach(() => {
  resetMInstallPromptForTest();
  vi.unstubAllGlobals();
});

describe('M 站 manifest 与入口', () => {
  it('M 站独立 manifest 限定 /m/ 作用域并包含可安装图标', () => {
    const manifest = JSON.parse(fs.readFileSync(webFile('public/m/manifest.webmanifest'), 'utf8')) as {
      id: string;
      start_url: string;
      scope: string;
      display: string;
      icons: { src: string; sizes: string; purpose?: string }[];
    };
    expect(manifest.id).toBe('/m/');
    expect(manifest.start_url).toBe('/m/');
    expect(manifest.scope).toBe('/m/');
    expect(manifest.display).toBe('standalone');
    expect(manifest.icons.map(icon => icon.sizes)).toEqual(expect.arrayContaining(['192x192', '512x512']));
    expect(manifest.icons.some(icon => icon.purpose === 'maskable')).toBe(true);
    for (const icon of manifest.icons) {
      expect(fs.existsSync(webFile(`public${icon.src}`)), icon.src).toBe(true);
    }
  });

  it('主站与 M 站 manifest 各有独立 id 与作用域', () => {
    const site = JSON.parse(fs.readFileSync(webFile('public/site.webmanifest'), 'utf8')) as {
      id: string;
      start_url: string;
      scope: string;
    };
    expect(site.id).toBe('/');
    expect(site.start_url).toBe('/');
    expect(site.scope).toBe('/');
  });

  it('M 站入口引用专属 manifest 与 iOS Web App meta', () => {
    const html = fs.readFileSync(webFile('m/index.html'), 'utf8');
    expect(html).toContain('<link rel="manifest" href="/m/manifest.webmanifest" />');
    expect(html).toContain('name="apple-mobile-web-app-capable" content="yes"');
    expect(html).toContain('name="apple-mobile-web-app-title"');
    expect(html).toContain('rel="apple-touch-icon"');
    expect(html).toContain('maximum-scale=1.0');
    expect(html).toContain('user-scalable=no');
  });
});

describe('M 站安装引导', () => {
  it('按平台返回对应的安装步骤', () => {
    expect(M_PWA_COPY.iosSteps.length).toBeGreaterThan(0);
    expect(M_PWA_COPY.androidSteps.length).toBeGreaterThan(0);
    expect(M_PWA_COPY.otherSteps.length).toBeGreaterThan(0);
    expect(M_PWA_COPY.iosSteps.join('')).toContain('三条杠');
    expect(M_PWA_COPY.iosSteps.join('')).toContain('{share}');
    expect(M_PWA_COPY.iosSteps.join('')).toContain('添加到主屏幕');
    expect(M_PWA_COPY.inAppSteps.length).toBeGreaterThan(0);
  });

  it('识别微信、小红书等内置浏览器', () => {
    vi.stubGlobal('navigator', { userAgent: 'Mozilla/5.0 (iPhone) MicroMessenger/8.0' });
    expect(isInAppBrowser()).toBe(true);
    vi.stubGlobal('navigator', { userAgent: 'Mozilla/5.0 (iPhone) XHS/8.0' });
    expect(isInAppBrowser()).toBe(true);
    vi.stubGlobal('navigator', { userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) Version/18.0 Mobile/15E148 Safari/604.1' });
    expect(isInAppBrowser()).toBe(false);
  });

  it('识别 iOS、Android 与其他平台', () => {
    vi.stubGlobal('navigator', { userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X)', maxTouchPoints: 5 });
    expect(detectInstallPlatform()).toBe('ios');
    vi.stubGlobal('navigator', { userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15)', maxTouchPoints: 5 });
    expect(detectInstallPlatform()).toBe('ios');
    vi.stubGlobal('navigator', { userAgent: 'Mozilla/5.0 (Linux; Android 15; Pixel)', maxTouchPoints: 5 });
    expect(detectInstallPlatform()).toBe('android');
    vi.stubGlobal('navigator', { userAgent: 'Mozilla/5.0 (Windows NT 10.0)', maxTouchPoints: 0 });
    expect(detectInstallPlatform()).toBe('other');
  });

  it('识别独立窗口模式', () => {
    vi.stubGlobal('window', {
      matchMedia: (query: string) => ({ matches: query === '(display-mode: standalone)' }),
      navigator: {},
    });
    expect(isStandaloneMode()).toBe(true);
    vi.stubGlobal('window', {
      matchMedia: () => ({ matches: false }),
      navigator: { standalone: true },
    });
    expect(isStandaloneMode()).toBe(true);
    vi.stubGlobal('window', {
      matchMedia: () => ({ matches: false }),
      navigator: {},
    });
    expect(isStandaloneMode()).toBe(false);
  });

  it('捕获 beforeinstallprompt 后可由页面触发安装', async () => {
    const listeners = new Map<string, (event: Event) => void>();
    vi.stubGlobal('window', {
      addEventListener: (type: string, listener: (event: Event) => void) => listeners.set(type, listener),
    });
    initMInstallPrompt();

    expect(await promptMInstall()).toBe('unavailable');
    const event = Object.assign(new Event('beforeinstallprompt'), {
      prompt: vi.fn().mockResolvedValue(undefined),
      userChoice: Promise.resolve({ outcome: 'accepted' }),
    });
    event.preventDefault = vi.fn();
    listeners.get('beforeinstallprompt')?.(event);
    expect(event.preventDefault).toHaveBeenCalled();
    expect(await promptMInstall()).toBe('accepted');
    expect(event.prompt).toHaveBeenCalledTimes(1);
    expect(await promptMInstall()).toBe('unavailable');
  });
});
