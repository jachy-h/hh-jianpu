import { describe, expect, it, vi } from 'vitest';
import { APP_SHELL_ROUTES, appShellCanonicalPath, appShellOutputPath } from '../appRoutes';
import { applyAppShellMetadata, buildAppShellMetadata, createAppFallbackHtml } from '../routeShells';
import { prepareEntryLocation } from '../entries/boot';
import { legacyHashRouteTarget } from '../services/legacyHashRoute';
import { ROUTE_SEO } from '../seoConfig';

const location = (hash: string, pathname = '/', search = '') => ({ pathname, search, hash });

const SAMPLE_INDEX = `<!DOCTYPE html>
<html lang="zh-CN">
  <head>
    <title>旧标题</title>
    <meta name="description" content="旧描述" />
    <meta name="keywords" content="旧关键词" />
    <meta name="app-build-id" content="build-1" />
    <link rel="canonical" href="https://hh-jianpu.jinyu.cool/" />
    <meta property="og:title" content="旧标题" />
    <meta property="og:description" content="旧描述" />
    <meta property="og:url" content="https://hh-jianpu.jinyu.cool/" />
    <meta name="twitter:title" content="旧标题" />
    <meta name="twitter:description" content="旧描述" />
    <script type="module" src="/assets/index.js"></script>
  </head>
  <body><div id="root"></div></body>
</html>`;

describe('旧 HashRouter 地址迁移', () => {
  it('把根路径上的旧路由改写为真实路径并保留查询参数', () => {
    expect(legacyHashRouteTarget(location('#/score'))).toBe('/score');
    expect(legacyHashRouteTarget(location('#/score/library/examples/l_mxpsrp0s4c7f')))
      .toBe('/score/library/examples/l_mxpsrp0s4c7f');
    expect(legacyHashRouteTarget(location('#/edit/m_00lq9z5k4f2a'))).toBe('/edit/m_00lq9z5k4f2a');
    expect(legacyHashRouteTarget(location('#/help?tab=faq'))).toBe('/help?tab=faq');
    expect(legacyHashRouteTarget(location('#/labs/instruments'))).toBe('/labs/instruments');
    expect(legacyHashRouteTarget(location('#/'))).toBe('/');
    expect(legacyHashRouteTarget(location('#/score', '/', '?__v=old&foo=1')))
      .toBe('/score?__v=old&foo=1');
    expect(legacyHashRouteTarget(location('#/help?tab=faq', '/', '?__v=old')))
      .toBe('/help?__v=old&tab=faq');
  });

  it('从首页打开旧实验室书签时重新加载实验室模块', () => {
    const replace = vi.fn();
    const replaceState = vi.fn();
    vi.stubGlobal('window', {
      location: {
        href: 'http://localhost/#/labs/melody',
        origin: 'http://localhost',
        ...location('#/labs/melody'),
        replace,
      },
      history: { replaceState },
    });
    try {
      expect(prepareEntryLocation('app')).toBe(false);
      expect(replace).toHaveBeenCalledWith('/labs/melody');
      expect(replaceState).not.toHaveBeenCalled();
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('不拦截静态页页内锚点、普通片段或非根路径', () => {
    expect(legacyHashRouteTarget(location('#classroom-game-board', '/classroom/'))).toBeNull();
    expect(legacyHashRouteTarget(location('#symbols', '/help'))).toBeNull();
    expect(legacyHashRouteTarget(location('#/score', '/score'))).toBeNull();
    expect(legacyHashRouteTarget(location(''))).toBeNull();
  });
});

describe('主应用静态壳', () => {
  it('覆盖已知顶层路由、已公开曲库路径与回退页', () => {
    expect(APP_SHELL_ROUTES).toEqual(expect.arrayContaining([
      '/score', '/edit', '/labs', '/labs/recognition', '/labs/melody', '/labs/instruments', '/labs/conflicts',
      '/help', '/changelog', '/me',
    ]));
    expect(new Set(APP_SHELL_ROUTES).size).toBe(APP_SHELL_ROUTES.length);
    expect(APP_SHELL_ROUTES.some(route => route.startsWith('/scores') || route.startsWith('/classroom'))).toBe(false);
    expect(appShellOutputPath('/score')).toBe('score/index.html');
    expect(appShellOutputPath('/labs/instruments')).toBe('labs/instruments/index.html');
    expect(appShellCanonicalPath('/edit/m_1')).toBe('/score');
    expect(appShellCanonicalPath('/lab/beat-visualizer')).toBe('/labs/beat-visualizer');
    expect(appShellCanonicalPath('/labs/harmonica')).toBe('/labs/instruments');
    expect(appShellCanonicalPath('/help')).toBe('/help');
  });

  it('生成路由级 title、描述、canonical 与 Open Graph 元信息', () => {
    const scoreMeta = buildAppShellMetadata('/score/library/examples/l_mxpsrp0s4c7f');
    expect(scoreMeta.title).toBe(ROUTE_SEO['/score'].title);
    expect(scoreMeta.description).toBe(ROUTE_SEO['/score'].description);
    expect(scoreMeta.canonical).toBe('https://hh-jianpu.jinyu.cool/score/library/examples/l_mxpsrp0s4c7f');
    const editMeta = buildAppShellMetadata('/edit');
    expect(editMeta.canonical).toBe('https://hh-jianpu.jinyu.cool/score');
    const labMeta = buildAppShellMetadata('/labs/staff');
    expect(labMeta.title).toBe(ROUTE_SEO['/labs'].title);
    const meMeta = buildAppShellMetadata('/me');
    expect(meMeta.title).toBe(ROUTE_SEO['/me'].title);
    expect(meMeta.robots).toBe('noindex');
  });

  it('改写静态壳 head 时保留脚本、构建 meta 和原有标签结构', () => {
    const html = applyAppShellMetadata(SAMPLE_INDEX, buildAppShellMetadata('/help'));
    expect(html).toContain(`<title>${ROUTE_SEO['/help'].title}</title>`);
    expect(html).toContain(`<meta name="description" content="${ROUTE_SEO['/help'].description}" />`);
    expect(html).toContain('<link rel="canonical" href="https://hh-jianpu.jinyu.cool/help" />');
    expect(html).toContain(`<meta property="og:title" content="${ROUTE_SEO['/help'].title}" />`);
    expect(html).toContain('<meta property="og:url" content="https://hh-jianpu.jinyu.cool/help" />');
    expect(html).toContain('<meta name="app-build-id" content="build-1" />');
    expect(html).toContain('<script type="module" src="/assets/index.js"></script>');
    expect(html).not.toContain('旧标题');
    expect(html).not.toContain('旧描述');
    expect(html).not.toContain('旧关键词');

    const meHtml = applyAppShellMetadata(SAMPLE_INDEX, buildAppShellMetadata('/me'));
    expect(meHtml).toContain('<meta name="robots" content="noindex" />');
  });

  it('改写静态壳时按路由注入 JSON-LD：帮助页保留 FAQPage，其他页面只保留软件实体', () => {
    const homeHtml = applyAppShellMetadata(SAMPLE_INDEX, buildAppShellMetadata('/'));
    const homeJsonLd = JSON.parse(
      homeHtml.match(/<script type="application\/ld\+json" data-seo-jsonld>([\s\S]*?)<\/script>/)![1]!,
    ) as { '@graph': Array<{ '@type': string }> };
    expect(homeJsonLd['@graph'].map(item => item['@type'])).toEqual(['SoftwareApplication']);
    const helpHtml = applyAppShellMetadata(SAMPLE_INDEX, buildAppShellMetadata('/help'));
    const helpJsonLd = JSON.parse(
      helpHtml.match(/<script type="application\/ld\+json" data-seo-jsonld>([\s\S]*?)<\/script>/)![1]!,
    ) as { '@graph': Array<{ '@type': string }> };
    expect(helpJsonLd['@graph'].map(item => item['@type'])).toEqual(['SoftwareApplication', 'FAQPage']);
    expect(helpHtml.match(/application\/ld\+json/g)).toHaveLength(1);
  });

  it('404 回退页加载主应用并标记 noindex', () => {
    const html = createAppFallbackHtml(SAMPLE_INDEX);
    expect(html).toContain('<meta name="robots" content="noindex" />');
    expect(html).toContain('<script type="module" src="/assets/index.js"></script>');
  });
});
