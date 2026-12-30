import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { SITE_URL } from '../seoConfig';
import {
  PUBLIC_SCORE_CATALOG,
  SCORE_CATALOG,
  SCORE_TOPICS,
  resolvePublicCatalog,
} from '../scores/catalog';
import {
  SCORE_PAGES,
  createScorePageModels,
  normalizeScorePath,
  renderScoreDocument,
  renderScoreOgDocument,
  renderSiteSitemapXml,
} from '../scores/render';

const publicFile = (relativePath: string): string => fileURLToPath(new URL(`../../public/${relativePath}`, import.meta.url));

const renderPage = (path: string): string => renderScoreDocument(path, {
  styleHrefs: ['/score-assets/scores.css'],
});

const escapeHtml = (text: string): string => text.replace(/[&<>"']/g, character => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
}[character]!));

function jsonLdGraphs(html: string): Array<Record<string, unknown>> {
  return [...html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)]
    .flatMap(match => {
      const data = JSON.parse(match[1]) as { '@graph'?: Array<Record<string, unknown>> };
      return data['@graph'] ?? [data as Record<string, unknown>];
    });
}

describe('公共曲谱收录清单', () => {
  it('只收录可核对的曲目，稳定 slug 与路径唯一，且所有谱源解析无诊断', () => {
    expect(PUBLIC_SCORE_CATALOG.entries.length).toBeGreaterThanOrEqual(10);
    expect(new Set(PUBLIC_SCORE_CATALOG.entries.map(entry => entry.slug)).size).toBe(PUBLIC_SCORE_CATALOG.entries.length);
    expect(new Set(PUBLIC_SCORE_CATALOG.entries.map(entry => entry.path)).size).toBe(PUBLIC_SCORE_CATALOG.entries.length);
    for (const entry of PUBLIC_SCORE_CATALOG.entries) {
      expect(entry.path, entry.slug).toBe(`/scores/${entry.slug}/`);
      expect(entry.editorPath, entry.slug).toBe(`/score/library/${entry.categoryId}/${entry.scoreId}`);
      expect(entry.score.measures.length, entry.slug).toBeGreaterThan(0);
      expect(entry.summary.length, entry.slug).toBeGreaterThan(10);
      expect(entry.difficultyReason.length, entry.slug).toBeGreaterThan(5);
      expect(entry.instruments.length, entry.slug).toBeGreaterThan(0);
      expect(entry.practiceTips.length, entry.slug).toBeGreaterThan(0);
      expect(entry.credit.verification, entry.slug).toContain('核对日期');
      for (const topic of entry.resolvedTopics) expect(topic.entries, entry.slug).toContain(entry);
      for (const related of entry.related) expect(related.slug).not.toBe(entry.slug);
    }
    expect(PUBLIC_SCORE_CATALOG.categories.every(category => category.entries.length > 0)).toBe(true);
    expect(PUBLIC_SCORE_CATALOG.topics.every(topic => topic.entries.length > 0)).toBe(true);
    expect(PUBLIC_SCORE_CATALOG.topics.map(topic => topic.slug)).toEqual(['children', 'harmonica', 'bamboo-flute', 'syntax']);
  });

  it('未核实版权或来源的曲目不会进入公开清单与页面', () => {
    const publicTitles = new Set(PUBLIC_SCORE_CATALOG.entries.map(entry => entry.title));
    for (const title of ['圣诞快乐劳伦斯先生', '沧海一声笑', '爱尔兰画眉', '练习(1)', '练习(2)', '练习(3)', '练习(4)', '练习(5)']) {
      expect(publicTitles.has(title), title).toBe(false);
    }
    const allHtml = SCORE_PAGES.map(page => renderPage(page.path)).join('\n');
    for (const title of ['圣诞快乐劳伦斯先生', '沧海一声笑', '爱尔兰画眉', '练习(1)']) {
      expect(allHtml, title).not.toContain(title);
    }
  });

  it('小星星署名与曲库文档一致，不再标注莫扎特作曲', () => {
    const twinkle = PUBLIC_SCORE_CATALOG.entries.find(entry => entry.slug === 'twinkle')!;
    expect(twinkle.template.source).not.toContain('莫扎特');
    expect(twinkle.template.source).toContain('作曲：法国民歌');
    expect(twinkle.template.source).toContain('作词：Jane Taylor');
    expect(twinkle.credit.verification).toContain('法国民歌');
    const html = renderPage(twinkle.path);
    expect(html).toContain('法国民歌');
    expect(html).toContain('Jane Taylor');
    expect(html).not.toContain('莫扎特');
  });

  it('重复路径、失效引用、未知主题和空主题会分别报错或跳过', () => {
    const first = SCORE_CATALOG[0];
    expect(() => resolvePublicCatalog([first, { ...first }])).toThrow('重复的单曲 slug');
    expect(() => resolvePublicCatalog([{ ...first, scoreId: 'missing-score' }])).toThrow('曲谱不存在');
    expect(() => resolvePublicCatalog([{ ...first, topics: ['missing-topic'] }])).toThrow('未知主题');
    expect(() => resolvePublicCatalog([{ ...SCORE_CATALOG[0], slug: 'category' }])).toThrow('保留路径');

    const withEmptyTopic = resolvePublicCatalog(SCORE_CATALOG, [
      ...SCORE_TOPICS,
      { slug: 'empty-topic', name: '空主题', description: '没有曲目时不应生成页面。' },
    ]);
    expect(withEmptyTopic.topics.some(topic => topic.slug === 'empty-topic')).toBe(false);
    expect(withEmptyTopic.topics.length).toBe(4);
  });
});

describe('公共曲谱静态页面', () => {
  it('页面清单包含目录、非空分类、非空主题和全部单曲，且规范地址唯一', () => {
    const models = createScorePageModels();
    expect(models.length).toBe(1 + PUBLIC_SCORE_CATALOG.categories.length + PUBLIC_SCORE_CATALOG.topics.length + PUBLIC_SCORE_CATALOG.entries.length);
    expect(new Set(SCORE_PAGES.map(page => page.path)).size).toBe(SCORE_PAGES.length);
    expect(SCORE_PAGES[0].path).toBe('/scores/');
    expect(normalizeScorePath('/scores')).toBe('/scores/');
    expect(normalizeScorePath('/scores/twinkle')).toBe('/scores/twinkle/');
    expect(() => renderPage('/scores/not-found/')).toThrow('未知公共曲谱页面');
  });

  it('每页输出独立 title、摘要、自指 canonical、分享元信息和 JSON-LD', () => {
    const titles = new Set<string>();
    const canonicals = new Set<string>();
    for (const page of SCORE_PAGES) {
      const html = renderPage(page.path);
      const canonical = `${SITE_URL}${page.path.replace(/^\//, '')}`;
      expect(html, page.path).toContain('<!DOCTYPE html>');
      expect(html, page.path).toContain(`<title>${escapeHtml(page.title)}</title>`);
      expect(html, page.path).toContain(`<meta name="description" content="${escapeHtml(page.description)}" />`);
      expect(html, page.path).toContain(`<link rel="canonical" href="${canonical}" />`);
      expect(html, page.path).toContain(`<meta property="og:title" content="${escapeHtml(page.title)}" />`);
      expect(html, page.path).toContain(`<meta property="og:url" content="${canonical}" />`);
      expect(html, page.path).toContain(`<meta property="og:image" content="${SITE_URL}${page.imagePath.replace(/^\//, '')}" />`);
      expect(html, page.path).toContain('<meta name="twitter:card" content="');
      expect(html, page.path).toContain('href="/score-assets/scores.css"');
      expect(html, page.path).toContain('<h1>');
      // 静态页不加载工作区脚本，只保留 JSON-LD 数据块。
      expect(html, page.path).not.toMatch(/<script(?![^>]*type="application\/ld\+json")/);
      expect(html, page.path).toContain('score-site');
      expect(html, page.path).not.toContain('href="/#/');
      expect(titles.has(page.title), page.title).toBe(false);
      expect(canonicals.has(canonical), canonical).toBe(false);
      titles.add(page.title);
      canonicals.add(canonical);
    }
  });

  it('单曲页包含静态 SVG 谱面、可选数字文本、谱面信息、练习建议与编辑器直达链接', () => {
    const entry = PUBLIC_SCORE_CATALOG.entries.find(item => item.slug === 'two-tigers')!;
    const html = renderPage(entry.path);
    expect(html).toContain('<svg');
    expect(html).toContain('role="img"');
    expect(html).toContain('aria-label="两只老虎简谱完整谱面"');
    expect(html).toContain('data-total-lines');
    expect(html).toContain('<pre class="score-source"');
    expect(html).toContain('Q 1 2 3 1 | 1 2 3 1 | 3 4 5 - | 3 4 5 - |');
    expect(html).toContain('C 两 只 老 虎 两 只 老 虎 跑 得 快 跑 得 快');
    expect(html).toContain('1=C');
    expect(html).toContain('4/4');
    expect(html).toContain('♩=100');
    expect(html).toContain('难度：入门');
    expect(html).toContain('练习建议');
    expect(html).toContain('第 7–8 小节');
    expect(html).toContain('相关曲目');
    expect(html).toContain('href="/score/library/examples/l_nrsry0000002"');
    expect(html).toContain('在编辑器中打开《两只老虎》播放或编辑');
    expect(html).toContain('href="/classroom/"');
    expect(html).toContain('href="/classroom/basics/"');
  });

  it('目录、分类和主题页互相链接，所有 /scores/ 内部链接都指向已生成页面', () => {
    const paths = new Set(SCORE_PAGES.map(page => page.path));
    for (const page of SCORE_PAGES) {
      const html = renderPage(page.path);
      for (const match of html.matchAll(/href="(\/scores\/[^"]*)"/g)) {
        const href = match[1];
        expect(href, `${page.path} -> ${href}`).not.toContain('#');
        expect(paths.has(href), `${page.path} -> ${href}`).toBe(true);
      }
    }
    const directory = renderPage('/scores/');
    for (const category of PUBLIC_SCORE_CATALOG.categories) expect(directory).toContain(`href="${category.path}"`);
    for (const topic of PUBLIC_SCORE_CATALOG.topics) expect(directory).toContain(`href="${topic.path}"`);
    for (const entry of PUBLIC_SCORE_CATALOG.entries) {
      expect(directory, entry.slug).toContain(`href="${entry.path}"`);
      const category = PUBLIC_SCORE_CATALOG.categories.find(item => item.path === entry.categoryPath)!;
      expect(renderPage(category.path)).toContain(`href="${entry.path}"`);
    }
    expect(directory).toContain('href="/classroom/"');
    expect(directory).toContain('href="/score"');
  });

  it('结构化数据包含 CollectionPage、ItemList、MusicComposition 和可见面包屑', () => {
    const directoryPages = SCORE_PAGES.filter(page => page.kind !== 'score');
    for (const page of directoryPages) {
      const graph = jsonLdGraphs(renderPage(page.path));
      const types = graph.map(item => item['@type']);
      expect(types, page.path).toContain('CollectionPage');
      expect(types, page.path).toContain('BreadcrumbList');
      const collection = graph.find(item => item['@type'] === 'CollectionPage')!;
      const mainEntity = collection.mainEntity as Record<string, unknown>;
      expect(mainEntity['@type'], page.path).toBe('ItemList');
      expect(mainEntity.numberOfItems, page.path).toBeGreaterThan(0);
    }

    for (const entry of PUBLIC_SCORE_CATALOG.entries) {
      const html = renderPage(entry.path);
      const graph = jsonLdGraphs(html);
      const composition = graph.find(item => item['@type'] === 'MusicComposition');
      const breadcrumb = graph.find(item => item['@type'] === 'BreadcrumbList');
      expect(composition, entry.slug).toBeTruthy();
      expect(breadcrumb, entry.slug).toBeTruthy();
      expect(composition!.name, entry.slug).toBe(`${entry.title}简谱`);
      expect(composition!.url, entry.slug).toBe(`${SITE_URL}${entry.path.replace(/^\//, '')}`);
      expect(JSON.stringify(composition), entry.slug).toContain(entry.summary);
      expect(composition!.additionalProperty, entry.slug).toEqual(expect.arrayContaining([
        expect.objectContaining({ name: '调号', value: `1=${entry.score.metadata.key}` }),
        expect.objectContaining({ name: '拍号', value: `${entry.score.metadata.timeSignature.beats}/${entry.score.metadata.timeSignature.beatValue}` }),
        expect.objectContaining({ name: '速度', value: `♩=${entry.score.metadata.tempo}` }),
      ]));
      const items = (breadcrumb as { itemListElement: Array<{ name: string; item: string }> }).itemListElement;
      expect(items.map(item => item.name)).toEqual([
        '首页', '公共曲谱', entry.categoryName, `${entry.title}简谱`,
      ]);
      expect(items[items.length - 1].item).toBe(`${SITE_URL}${entry.path.replace(/^\//, '')}`);
    }
  });

  it('结构化数据不包含 Hash 地址、未收录曲目或无效链接', () => {
    const publicPaths = new Set([SITE_URL, ...SCORE_PAGES.map(page => `${SITE_URL}${page.path.replace(/^\//, '')}`)]);
    for (const page of SCORE_PAGES) {
      const jsonLd = JSON.stringify(jsonLdGraphs(renderPage(page.path)));
      expect(jsonLd, page.path).not.toContain('#/');
      for (const match of jsonLd.matchAll(/"url":"([^"]+)"/g)) {
        expect(publicPaths.has(match[1]), `${page.path}: ${match[1]}`).toBe(true);
      }
      for (const match of jsonLd.matchAll(/"item":"([^"]+)"/g)) {
        expect(publicPaths.has(match[1]), `${page.path}: ${match[1]}`).toBe(true);
      }
    }
  });

  it('单曲分享预览图存在、尺寸为 1200×630，并与 Open Graph / Twitter 配置一致', () => {
    const ogDirectory = publicFile('scores/og/');
    for (const entry of PUBLIC_SCORE_CATALOG.entries) {
      const imageUrl = `${SITE_URL}scores/og/${entry.slug}.png`;
      const html = renderPage(entry.path);
      expect(html, entry.slug).toContain(`<meta property="og:image" content="${imageUrl}" />`);
      expect(html, entry.slug).toContain('<meta property="og:image:width" content="1200" />');
      expect(html, entry.slug).toContain('<meta property="og:image:height" content="630" />');
      expect(html, entry.slug).toContain(`<meta name="twitter:image" content="${imageUrl}" />`);
      expect(html, entry.slug).toContain('<meta name="twitter:card" content="summary_large_image" />');
      const file = fs.readFileSync(`${ogDirectory}${entry.slug}.png`);
      expect(file.subarray(0, 8).toString('hex'), entry.slug).toBe('89504e470d0a1a0a');
      expect(file.readUInt32BE(16), entry.slug).toBe(1200);
      expect(file.readUInt32BE(20), entry.slug).toBe(630);
      const ogHtml = renderScoreOgDocument(entry.slug);
      expect(ogHtml, entry.slug).toContain(`${entry.title}简谱`);
      expect(ogHtml, entry.slug).toContain('<svg');
      expect(ogHtml, entry.slug).toContain('谱面节选');
    }
    const files = fs.readdirSync(ogDirectory).filter(name => name.endsWith('.png')).sort();
    expect(files).toEqual(PUBLIC_SCORE_CATALOG.entries.map(entry => `${entry.slug}.png`).sort());
  });
});

describe('公共曲谱站点地图与爬虫配置', () => {
  it('站点地图由同一份页面清单生成，保留首页和教室地址且不含 Hash 地址', () => {
    const sitemap = renderSiteSitemapXml();
    expect(fs.readFileSync(publicFile('sitemap.xml'), 'utf8').replace(/\r\n/g, '\n')).toBe(sitemap);
    expect(sitemap).not.toContain('#');
    for (const path of ['/', '/classroom/', '/classroom/basics/', '/classroom/symbols/', '/classroom/rhythm/', '/classroom/staff/', '/classroom/harmonica/', '/classroom/xiao/']) {
      expect(sitemap).toContain(`<loc>${SITE_URL}${path.replace(/^\//, '')}</loc>`);
    }
    for (const page of SCORE_PAGES) {
      const loc = `<loc>${SITE_URL}${page.path.replace(/^\//, '')}</loc>`;
      expect(sitemap.split(loc).length - 1, page.path).toBe(1);
    }
  });

  it('robots.txt 允许搜索访问并指向根级站点地图', () => {
    const robots = fs.readFileSync(publicFile('robots.txt'), 'utf8');
    expect(robots).toContain('User-agent: *');
    expect(robots).toContain('Allow: /');
    expect(robots).toContain(`Sitemap: ${SITE_URL}sitemap.xml`);
    expect(robots).not.toMatch(/Disallow:\s*\//);
  });
});
