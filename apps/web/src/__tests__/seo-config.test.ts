import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { buildSiteJsonLd } from '../geoJsonLd';
import { HOME_FAQ } from '../homeFaqConfig';
import {
  DEFAULT_SEO,
  SITE_DEFINITION,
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
    expect(DEFAULT_SEO.description).toBe(SITE_DEFINITION);
    expect(indexHtml).toContain('<link rel="canonical" href="https://hh-jianpu.jinyu.cool/" />');
    expect(indexHtml).toContain('<meta property="og:title"');
    expect(indexHtml).toContain('<meta property="og:image:alt"');
    expect(indexHtml).toContain('<meta name="twitter:card" content="summary" />');
    expect(indexHtml).toContain('<meta name="twitter:image:alt"');
    expect(indexHtml).toContain('<link rel="manifest" href="/site.webmanifest" />');
    expect(indexHtml).toContain('"@type": "SoftwareApplication"');
    expect(indexHtml).not.toContain('"@type": "FAQPage"');
    expect(indexHtml).toContain('"name": "哈哈简谱"');
  });

  it('首页 JSON-LD 与统一配置一致，包含实体别名与开源许可', () => {
    const match = indexHtml.match(/<script type="application\/ld\+json" data-seo-jsonld>([\s\S]*?)<\/script>/);
    expect(match).not.toBeNull();
    const jsonLd = JSON.parse(match![1]!) as { '@graph': Array<Record<string, unknown>> };
    expect(jsonLd).toEqual(buildSiteJsonLd({ includeFaq: false }));
    const software = jsonLd['@graph'].find(item => item['@type'] === 'SoftwareApplication');
    expect(software).toBeDefined();
    expect(software?.description).toBe(SITE_DEFINITION);
    expect(software?.alternateName).toContain('hh-jianpu');
    expect(software?.isAccessibleForFree).toBe(true);
    expect(String(software?.license)).toContain('agpl-3.0');
  });

  it('FAQPage 结构化数据与帮助页可见 FAQ 配置一致', () => {
    const jsonLd = buildSiteJsonLd({ includeFaq: true }) as { '@graph': Array<Record<string, unknown>> };
    const faq = jsonLd['@graph'].find(item => item['@type'] === 'FAQPage') as {
      mainEntity?: Array<{ name: string; acceptedAnswer?: { text: string } }>;
    };
    expect(faq?.mainEntity).toHaveLength(HOME_FAQ.length);
    HOME_FAQ.forEach((item, index) => {
      expect(faq?.mainEntity?.[index]?.name).toBe(item.question);
      expect(faq?.mainEntity?.[index]?.acceptedAnswer?.text).toBe(item.answer);
    });
    expect(HOME_FAQ.length).toBeGreaterThanOrEqual(4);
    expect(HOME_FAQ.length).toBeLessThanOrEqual(6);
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
    expect(resolveRouteSeo('/me')).toEqual(ROUTE_SEO['/me']);
    expect(resolveRouteSeo('/me').robots).toBe('noindex');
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
