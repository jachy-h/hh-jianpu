import { fileURLToPath } from 'node:url';
import fs from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  APP_MODULE_ROUTES,
  APP_SHELL_ROUTES,
  LAB_MODULE_ROUTES,
  M_MODULE_ROUTES,
  appShellCanonicalPath,
  isPrivateAppRoute,
  moduleForPathname,
  moduleForShellRoute,
} from '../appRoutes';
import {
  applyStaticShellContent,
  createModuleFallbackHtml,
  createRouteStaticContent,
  renderLabsGalleryShell,
} from '../moduleShells';
import { renderSiteSitemapXml } from '../scores/render';
import { SITE_URL } from '../seoConfig';

const webFile = (relativePath: string): string => fileURLToPath(new URL(`../../${relativePath}`, import.meta.url));

describe('Web 模块路由清单', () => {
  it('主应用、实验室与 M 站入口各自归属唯一模块', () => {
    expect(APP_MODULE_ROUTES).toEqual(expect.arrayContaining(['/score', '/help', '/changelog', '/me']));
    expect(isPrivateAppRoute('/me')).toBe(true);
    expect(isPrivateAppRoute('/me/')).toBe(true);
    expect(isPrivateAppRoute('/help')).toBe(false);
    expect(APP_MODULE_ROUTES.some(route => route.startsWith('/labs') || route.startsWith('/lab/'))).toBe(false);
    expect(LAB_MODULE_ROUTES).toContain('/labs');
    expect(LAB_MODULE_ROUTES).toContain('/labs/instruments');
    for (const route of LAB_MODULE_ROUTES) {
      expect(moduleForPathname(route), route).toBe('labs');
      expect(moduleForShellRoute(route), route).toBe('labs');
    }
    for (const route of ['/', ...APP_MODULE_ROUTES]) {
      expect(moduleForPathname(route), route).toBe('app');
    }
    expect(M_MODULE_ROUTES).toEqual(expect.arrayContaining(['/m', '/m/practice', '/m/library', '/m/editor', '/m/profile']));
    for (const route of M_MODULE_ROUTES) {
      expect(moduleForPathname(route), route).toBe('m');
      expect(moduleForShellRoute(route), route).toBe('m');
      expect(moduleForPathname(`${route}/detail`), `${route}/detail`).toBe('m');
    }
    expect(moduleForPathname('/merry')).toBe('app');
    expect(new Set(APP_SHELL_ROUTES).size).toBe(APP_SHELL_ROUTES.length);
    expect(moduleForShellRoute('/unknown')).toBeNull();
  });

  it('三个独立 HTML 入口引用各自的客户端入口', () => {
    const appHtml = fs.readFileSync(webFile('index.html'), 'utf8');
    const labsHtml = fs.readFileSync(webFile('labs/index.html'), 'utf8');
    const mHtml = fs.readFileSync(webFile('m/index.html'), 'utf8');
    expect(appHtml).toContain('/src/entries/app/client.tsx');
    expect(appHtml).not.toContain('/src/entries/labs/');
    expect(labsHtml).toContain('/src/entries/labs/client.tsx');
    expect(labsHtml).not.toContain('/src/entries/app/');
    expect(mHtml).toContain('/src/m/main.tsx');
    expect(mHtml).not.toContain('/src/entries/app/');
    expect(mHtml).not.toContain('/src/entries/labs/');
  });
});

describe('模块静态壳内容', () => {
  it('实验室画廊静态内容覆盖全部实验与入口链接', () => {
    const html = renderLabsGalleryShell();
    expect(html).toContain('<h1>实验室</h1>');
    expect((html.match(/class="labs-item"/g) ?? [])).toHaveLength(18);
    expect(html).toContain('href="/labs/reading"');
    expect(html).toContain('href="/labs/melody"');
    expect(html).toContain('href="/classroom/"');
    expect(html).not.toContain('target="_blank"');
    expect(html).not.toContain('打开外部实验');
    expect(html).toContain('href="/labs/instruments"');
    expect(html).toContain('BETA');
  });

  it('按模块生成静态内容并只注入 #root 占位容器', () => {
    expect(createRouteStaticContent('/labs', 'labs')).toContain('labs-gallery-page');
    expect(createRouteStaticContent('/labs/staff', 'labs')).toContain('static-boot-shell');
    const help = createRouteStaticContent('/help', 'app');
    expect(help).toContain('product-intro-title');
    expect(help).toContain('哈哈简谱（hh-jianpu）');
    expect(help).toContain('product-faq-heading');
    expect(help).toContain('<h3 class="text-sm font-medium text-ink">什么是哈哈简谱？</h3>');
    const boot = createRouteStaticContent('/', 'app');
    expect(boot).toContain('static-boot-shell');
    expect(createRouteStaticContent('/m', 'm')).toContain('static-boot-shell');
    expect(boot).toContain('boot-ring');
    expect(boot).toContain('♪');
    expect(boot).toContain('>加载中<');
    const html = applyStaticShellContent('<div id="root"></div>', '<p>内容</p>');
    expect(html).toBe('<div id="root"><p>内容</p></div>');
  });

  it('404 回退页按前缀还原动态深链且带 noindex', () => {
    const html = createModuleFallbackHtml();
    expect(html).toContain('content="noindex"');
    expect(html).toContain('__hh_fallback');
    expect(html).toContain('/score');
    expect(html).toContain('/labs/');
    expect(html).toContain('/m/');
    expect(html).toContain("target = '/'");
  });
});

describe('站点地图覆盖多模块路由', () => {
  it('包含主应用与实验室公开路由，排除兼容跳转路径', () => {
    const sitemap = renderSiteSitemapXml();
    for (const route of [...APP_MODULE_ROUTES, ...LAB_MODULE_ROUTES]) {
      if (appShellCanonicalPath(route) !== route || isPrivateAppRoute(route)) continue;
      expect(sitemap).toContain(`<loc>${SITE_URL}${route.replace(/^\//, '')}</loc>`);
    }
    expect(sitemap).not.toContain(`${SITE_URL}me</loc>`);
    expect(sitemap).not.toContain(`${SITE_URL}edit</loc>`);
    expect(sitemap).not.toContain(`${SITE_URL}labs/harmonica</loc>`);
    expect(sitemap).not.toContain(`${SITE_URL}lab/beat-visualizer</loc>`);
  });
});
