import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  DEFAULT_SEO,
  ROUTE_SEO,
  canonicalUrlForPath,
  normalizeAppPath,
  resolveRouteSeo,
} from '../seoConfig';

const indexHtml = readFileSync(new URL('../../index.html', import.meta.url), 'utf8');

describe('站点关键词与页面元信息', () => {
  it('首页 HTML 包含 title、description、canonical、Open Graph 与 JSON-LD', () => {
    expect(indexHtml).toContain(`<title>${DEFAULT_SEO.title}</title>`);
    expect(indexHtml).toContain(`<meta name="description" content="${DEFAULT_SEO.description}" />`);
    expect(indexHtml).toContain('<link rel="canonical" href="https://hh-jianpu.jinyu.cool/" />');
    expect(indexHtml).toContain('<meta property="og:title"');
    expect(indexHtml).toContain('<meta name="twitter:card" content="summary" />');
    expect(indexHtml).toContain('"@type": "WebApplication"');
    expect(indexHtml).toContain('"name": "哈哈简谱"');
  });

  it('按主要路由返回对应关键词元信息，未知路径回退默认', () => {
    expect(resolveRouteSeo('/')).toEqual(DEFAULT_SEO);
    expect(resolveRouteSeo('/score')).toEqual(ROUTE_SEO['/score']);
    expect(resolveRouteSeo('/score/community/abc')).toEqual(ROUTE_SEO['/score']);
    expect(resolveRouteSeo('/edit/123')).toEqual(ROUTE_SEO['/score']);
    expect(resolveRouteSeo('/help')).toEqual(ROUTE_SEO['/help']);
    expect(resolveRouteSeo('/labs/recognition')).toEqual(ROUTE_SEO['/labs/recognition']);
    expect(resolveRouteSeo('/labs/instruments')).toEqual(ROUTE_SEO['/labs/instruments']);
    expect(resolveRouteSeo('/labs/solfege')).toEqual(ROUTE_SEO['/labs/solfege']);
    expect(resolveRouteSeo('/unknown')).toEqual(DEFAULT_SEO);
    expect(ROUTE_SEO['/labs/instruments'].title).toContain('口琴');
    expect(ROUTE_SEO['/labs/recognition'].title).toContain('图片识谱');
    expect(ROUTE_SEO['/help'].title).toContain('简谱符号');
  });

  it('真实路径去除尾斜杠并生成一致 canonical，未知实验室页回退实验室元信息', () => {
    expect(normalizeAppPath('/score/')).toBe('/score');
    expect(normalizeAppPath('/')).toBe('/');
    expect(canonicalUrlForPath('/score/library/examples/l_mxpsrp0s4c7f'))
      .toBe('https://hh-jianpu.jinyu.cool/score/library/examples/l_mxpsrp0s4c7f');
    expect(canonicalUrlForPath('/')).toBe('https://hh-jianpu.jinyu.cool/');
    expect(resolveRouteSeo('/score/')).toEqual(ROUTE_SEO['/score']);
    expect(resolveRouteSeo('/labs/staff')).toEqual(ROUTE_SEO['/labs']);
    expect(resolveRouteSeo('/changelog')).toEqual(ROUTE_SEO['/changelog']);
  });

  it('robots.txt 与 sitemap.xml 可被搜索引擎读取并包含独立教室页面', () => {
    const robots = readFileSync(new URL('../../public/robots.txt', import.meta.url), 'utf8');
    const sitemap = readFileSync(new URL('../../public/sitemap.xml', import.meta.url), 'utf8');
    expect(robots).toContain('User-agent: *');
    expect(robots).toContain('Allow: /');
    expect(robots).toContain('Sitemap: https://hh-jianpu.jinyu.cool/sitemap.xml');
    for (const path of ['/', '/classroom/', '/classroom/basics/', '/classroom/symbols/', '/classroom/rhythm/', '/classroom/staff/', '/classroom/harmonica/', '/classroom/xiao/']) {
      expect(sitemap).toContain(`https://hh-jianpu.jinyu.cool${path}`);
    }
  });
});
