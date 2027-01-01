/* eslint-disable react-refresh/only-export-components */
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { SITE_NAME, SITE_URL } from '../seoConfig';
import { classroomSitemapEntries } from '../classroom/render';
import { APP_MODULE_ROUTES, LAB_MODULE_ROUTES, appShellCanonicalPath, isPrivateAppRoute } from '../appRoutes';
import {
  PUBLIC_SCORE_CATALOG,
  findPublicCategoryBySlug,
  findPublicScoreBySlug,
  findPublicTopicBySlug,
  type PublicScoreCatalog,
  type ResolvedScoreEntry,
} from './catalog';
import {
  ScoreCategoryPage,
  ScoreDetailPage,
  ScoreDirectoryPage,
  ScoreTopicPage,
  type BreadcrumbItem,
} from './ScorePages';
import { ScorePreview } from './ScorePreview';

export type ScorePageKind = 'directory' | 'category' | 'topic' | 'score';

export interface ScorePageDefinition {
  readonly path: string;
  readonly kind: ScorePageKind;
  readonly slug: string;
  readonly title: string;
  readonly description: string;
  readonly keywords: string;
  readonly imagePath: string;
  readonly imageAlt: string;
  readonly ogType: 'website' | 'article';
  readonly twitterCard: 'summary' | 'summary_large_image';
}

export interface ScoreDocumentOptions {
  readonly styleHrefs?: readonly string[];
}

export interface ScorePageModel {
  readonly definition: ScorePageDefinition;
  readonly breadcrumbs: readonly BreadcrumbItem[];
  readonly jsonLd: Record<string, unknown>;
}

function absoluteUrl(path: string): string {
  return `${SITE_URL}${path.replace(/^\//, '')}`;
}

export function scoreOgImagePath(slug: string): string {
  return `/scores/og/${slug}.png`;
}

function breadcrumbJsonLd(items: readonly BreadcrumbItem[]): Record<string, unknown> {
  return {
    '@type': 'BreadcrumbList',
    itemListElement: items.map((item, index) => ({
      '@type': 'ListItem',
      position: index + 1,
      name: item.name,
      item: absoluteUrl(item.href),
    })),
  };
}

function itemListJsonLd(entries: readonly ResolvedScoreEntry[]): Record<string, unknown> {
  return {
    '@type': 'ItemList',
    numberOfItems: entries.length,
    itemListElement: entries.map((entry, index) => ({
      '@type': 'ListItem',
      position: index + 1,
      name: entry.title,
      url: absoluteUrl(entry.path),
    })),
  };
}

function collectionJsonLd(
  definition: ScorePageDefinition,
  entries: readonly ResolvedScoreEntry[],
  breadcrumbs: readonly BreadcrumbItem[],
): Record<string, unknown> {
  return {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'CollectionPage',
        '@id': absoluteUrl(definition.path),
        name: definition.title,
        description: definition.description,
        url: absoluteUrl(definition.path),
        inLanguage: 'zh-CN',
        isPartOf: { '@type': 'WebSite', name: SITE_NAME, url: SITE_URL },
        mainEntity: itemListJsonLd(entries),
      },
      breadcrumbJsonLd(breadcrumbs),
    ],
  };
}

function scoreJsonLd(
  definition: ScorePageDefinition,
  entry: ResolvedScoreEntry,
  breadcrumbs: readonly BreadcrumbItem[],
): Record<string, unknown> {
  const { score } = entry;
  const additionalProperty = [
    { '@type': 'PropertyValue', name: '调号', value: `1=${score.metadata.key}` },
    { '@type': 'PropertyValue', name: '拍号', value: `${score.metadata.timeSignature.beats}/${score.metadata.timeSignature.beatValue}` },
    { '@type': 'PropertyValue', name: '速度', value: `♩=${score.metadata.tempo}` },
    { '@type': 'PropertyValue', name: '难度', value: entry.difficulty },
    { '@type': 'PropertyValue', name: '适用乐器', value: entry.instruments.join('、') },
    { '@type': 'PropertyValue', name: '小节数', value: `${score.measures.length}` },
  ];
  return {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'MusicComposition',
        '@id': absoluteUrl(definition.path),
        name: `${entry.title}简谱`,
        description: entry.summary,
        url: absoluteUrl(definition.path),
        inLanguage: 'zh-CN',
        genre: entry.categoryName,
        ...(entry.credit.composer ? { composer: { '@type': 'Person', name: entry.credit.composer } } : {}),
        ...(entry.credit.lyricist ? { lyricist: { '@type': 'Person', name: entry.credit.lyricist } } : {}),
        isPartOf: { '@type': 'CollectionPage', name: '公共曲谱', url: absoluteUrl('/scores/') },
        additionalProperty,
      },
      breadcrumbJsonLd(breadcrumbs),
    ],
  };
}

export function createScorePageModels(catalog: PublicScoreCatalog = PUBLIC_SCORE_CATALOG): readonly ScorePageModel[] {
  const models: ScorePageModel[] = [];

  const directoryBreadcrumbs: BreadcrumbItem[] = [
    { name: '首页', href: '/' },
    { name: '公共曲谱', href: catalog.directoryPath },
  ];
  const directoryDefinition: ScorePageDefinition = {
    path: catalog.directoryPath,
    kind: 'directory',
    slug: 'index',
    title: '公共曲谱目录 - 儿歌、入门旋律与简谱示例 | 哈哈简谱',
    description: '公共曲谱目录：按分类和主题浏览可公开展示的儿歌、入门旋律和简谱写法示例，每首曲谱都可直接阅读谱面与数字简谱文本，并可进入编辑器播放或编辑。',
    keywords: '公共曲谱,简谱大全,儿歌简谱,入门简谱,简谱示例,免费简谱',
    imagePath: '/logo.png',
    imageAlt: '哈哈简谱公共曲谱',
    ogType: 'website',
    twitterCard: 'summary',
  };
  models.push({
    definition: directoryDefinition,
    breadcrumbs: directoryBreadcrumbs,
    jsonLd: collectionJsonLd(directoryDefinition, catalog.entries, directoryBreadcrumbs),
  });

  for (const category of catalog.categories) {
    const breadcrumbs: BreadcrumbItem[] = [
      { name: '首页', href: '/' },
      { name: '公共曲谱', href: catalog.directoryPath },
      { name: category.name, href: category.path },
    ];
    const definition: ScorePageDefinition = {
      path: category.path,
      kind: 'category',
      slug: category.slug,
      title: `${category.name}简谱 - 分类曲库 | 哈哈简谱`,
      description: `${category.description} 已收录 ${category.entries.length} 首：${category.entries.map(entry => entry.title).join('、')}。`,
      keywords: `${category.name},${category.name}简谱,公共曲谱,简谱大全`,
      imagePath: '/logo.png',
      imageAlt: `${category.name}分类曲库`,
      ogType: 'website',
      twitterCard: 'summary',
    };
    models.push({
      definition,
      breadcrumbs,
      jsonLd: collectionJsonLd(definition, category.entries, breadcrumbs),
    });
  }

  for (const topic of catalog.topics) {
    const breadcrumbs: BreadcrumbItem[] = [
      { name: '首页', href: '/' },
      { name: '公共曲谱', href: catalog.directoryPath },
      { name: topic.name, href: topic.path },
    ];
    const definition: ScorePageDefinition = {
      path: topic.path,
      kind: 'topic',
      slug: topic.slug,
      title: `${topic.name}简谱 - 主题曲库 | 哈哈简谱`,
      description: `${topic.description} 已收录 ${topic.entries.length} 首：${topic.entries.map(entry => entry.title).join('、')}。`,
      keywords: `${topic.name},${topic.name}简谱,公共曲谱,简谱大全`,
      imagePath: '/logo.png',
      imageAlt: `${topic.name}主题曲库`,
      ogType: 'website',
      twitterCard: 'summary',
    };
    models.push({
      definition,
      breadcrumbs,
      jsonLd: collectionJsonLd(definition, topic.entries, breadcrumbs),
    });
  }

  for (const entry of catalog.entries) {
    const breadcrumbs: BreadcrumbItem[] = [
      { name: '首页', href: '/' },
      { name: '公共曲谱', href: catalog.directoryPath },
      { name: entry.categoryName, href: entry.categoryPath },
      { name: `${entry.title}简谱`, href: entry.path },
    ];
    const definition: ScorePageDefinition = {
      path: entry.path,
      kind: 'score',
      slug: entry.slug,
      title: `${entry.title}简谱 - 1=${entry.score.metadata.key} ${entry.score.metadata.timeSignature.beats}/${entry.score.metadata.timeSignature.beatValue} 拍 | 哈哈简谱`,
      description: `${entry.summary} 查看完整谱面、数字简谱文本、来源核对与练习建议。`,
      keywords: [
        ...entry.keywords,
        `${entry.title}简谱`,
        `${entry.title}歌谱`,
        `${entry.categoryName}简谱`,
        `${entry.title}简谱 1=${entry.score.metadata.key}`,
      ].join(','),
      imagePath: scoreOgImagePath(entry.slug),
      imageAlt: `${entry.title}简谱谱面节选`,
      ogType: 'article',
      twitterCard: 'summary_large_image',
    };
    models.push({
      definition,
      breadcrumbs,
      jsonLd: scoreJsonLd(definition, entry, breadcrumbs),
    });
  }

  return models;
}

export const SCORE_PAGE_MODELS: readonly ScorePageModel[] = createScorePageModels();
export const SCORE_PAGES: readonly ScorePageDefinition[] = SCORE_PAGE_MODELS.map(model => model.definition);

export function normalizeScorePath(pathname: string): string {
  if (pathname === '/scores') return '/scores/';
  return pathname.endsWith('/') ? pathname : `${pathname}/`;
}

export function findScorePageModel(pathname: string, models: readonly ScorePageModel[] = SCORE_PAGE_MODELS): ScorePageModel | undefined {
  const normalized = normalizeScorePath(pathname);
  return models.find(model => model.definition.path === normalized);
}

function escapeHtml(text: string): string {
  return text.replace(/[&<>"']/g, character => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  }[character]!));
}

function renderPageMarkup(model: ScorePageModel, catalog: PublicScoreCatalog): string {
  const { definition, breadcrumbs } = model;
  if (definition.kind === 'directory') {
    return renderToStaticMarkup(React.createElement(ScoreDirectoryPage, { catalog, breadcrumbs }));
  }
  if (definition.kind === 'category') {
    const category = findPublicCategoryBySlug(definition.slug, catalog);
    if (!category) throw new Error(`找不到公共分类页面：${definition.path}`);
    return renderToStaticMarkup(React.createElement(ScoreCategoryPage, { category, breadcrumbs }));
  }
  if (definition.kind === 'topic') {
    const topic = findPublicTopicBySlug(definition.slug, catalog);
    if (!topic) throw new Error(`找不到公共主题页面：${definition.path}`);
    return renderToStaticMarkup(React.createElement(ScoreTopicPage, { topic, breadcrumbs }));
  }
  const entry = findPublicScoreBySlug(definition.slug, catalog);
  if (!entry) throw new Error(`找不到公共单曲页面：${definition.path}`);
  return renderToStaticMarkup(React.createElement(ScoreDetailPage, { entry, breadcrumbs }));
}

export function renderScoreDocument(
  pathname: string,
  options: ScoreDocumentOptions = {},
  catalog: PublicScoreCatalog = PUBLIC_SCORE_CATALOG,
): string {
  const model = findScorePageModel(pathname, createScorePageModels(catalog));
  if (!model) throw new Error(`未知公共曲谱页面：${pathname}`);
  const { definition } = model;
  const markup = renderPageMarkup(model, catalog);
  const canonical = absoluteUrl(definition.path);
  const image = `${SITE_URL}${definition.imagePath.replace(/^\//, '')}`;
  const styleHrefs = options.styleHrefs ?? [];
  const jsonLdText = JSON.stringify(model.jsonLd).replace(/</g, '\\u003c');
  const imageDimensions = definition.kind === 'score'
    ? '\n    <meta property="og:image:width" content="1200" />\n    <meta property="og:image:height" content="630" />'
    : '';
  const twitterImage = definition.kind === 'score' ? '' : `\n    <meta name="twitter:image" content="${escapeHtml(image)}" />`;

  return `<!DOCTYPE html>
<html lang="zh-CN">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0, viewport-fit=cover" />
    <title>${escapeHtml(definition.title)}</title>
    <meta name="description" content="${escapeHtml(definition.description)}" />
    <meta name="keywords" content="${escapeHtml(definition.keywords)}" />
    <meta name="theme-color" content="#ffffff" />
    <link rel="canonical" href="${escapeHtml(canonical)}" />
    <meta property="og:type" content="${definition.ogType}" />
    <meta property="og:site_name" content="${escapeHtml(SITE_NAME)}" />
    <meta property="og:locale" content="zh_CN" />
    <meta property="og:title" content="${escapeHtml(definition.title)}" />
    <meta property="og:description" content="${escapeHtml(definition.description)}" />
    <meta property="og:url" content="${escapeHtml(canonical)}" />
    <meta property="og:image" content="${escapeHtml(image)}" />${imageDimensions}
    <meta property="og:image:alt" content="${escapeHtml(definition.imageAlt)}" />
    <meta name="twitter:card" content="${definition.twitterCard}" />
    <meta name="twitter:title" content="${escapeHtml(definition.title)}" />
    <meta name="twitter:description" content="${escapeHtml(definition.description)}" />${definition.kind === 'score' ? `\n    <meta name="twitter:image" content="${escapeHtml(image)}" />` : twitterImage}
    <link rel="icon" type="image/x-icon" href="/favicon.ico" />
    <link rel="manifest" href="/site.webmanifest" />
    ${styleHrefs.map(href => `<link rel="stylesheet" href="${escapeHtml(href)}" />`).join('\n    ')}
    <script type="application/ld+json">${jsonLdText}</script>
  </head>
  <body class="score-body">
    <div id="score-root">${markup}</div>
  </body>
</html>
`;
}

const moduleSitemapEntries = [...APP_MODULE_ROUTES, ...LAB_MODULE_ROUTES]
  .filter(path => appShellCanonicalPath(path) === path && !isPrivateAppRoute(path))
  .map(path => absoluteUrl(path));

export function renderSiteSitemapXml(pages: readonly ScorePageDefinition[] = SCORE_PAGES): string {
  const urls = [
    SITE_URL,
    ...moduleSitemapEntries,
    ...classroomSitemapEntries,
    ...pages.map(page => absoluteUrl(page.path)),
  ].filter((url, index, all) => all.indexOf(url) === index);
  return `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${urls.map(url => `  <url><loc>${escapeHtml(url)}</loc></url>`).join('\n')}
</urlset>
`;
}

/** 生成 1200×630 分享预览 HTML；脚本用无头浏览器截图输出 PNG。 */
export function renderScoreOgDocument(slug: string, catalog: PublicScoreCatalog = PUBLIC_SCORE_CATALOG): string {
  const entry = findPublicScoreBySlug(slug, catalog);
  if (!entry) throw new Error(`找不到公共曲谱：${slug}`);
  const excerpt = renderToStaticMarkup(React.createElement(ScorePreview, {
    score: entry.score,
    ariaLabel: `${entry.title}简谱谱面节选`,
    width: 1000,
    noteFontSize: 28,
    measuresPerLine: 4,
    lineLimit: 3,
  }));
  const title = `${entry.title}简谱`;
  const meta = `1=${entry.score.metadata.key} · ${entry.score.metadata.timeSignature.beats}/${entry.score.metadata.timeSignature.beatValue} 拍 · ♩=${entry.score.metadata.tempo}`;
  const caption = entry.difficulty ? `${entry.categoryName} · ${entry.difficulty}` : entry.categoryName;
  return `<!DOCTYPE html>
<html lang="zh-CN">
  <head>
    <meta charset="UTF-8" />
    <style>
      :root {
        --hh-note: #2f3542;
        --hh-text-secondary: #575f6f;
        --hh-note-active-foreground: #2f3542;
        --hh-note-active: rgb(112, 161, 255);
        --hh-measure-active: #ebf2ff;
        --hh-barline: #747d8c;
        --hh-focus: #285ffc;
        --hh-played: #575f6f;
        --hh-note-outline: #1741c4;
      }
      * { box-sizing: border-box; }
      html, body { margin: 0; padding: 0; width: 1200px; height: 630px; overflow: hidden; }
      body {
        background: #f1f2f6;
        color: #2f3542;
        font-family: 'Noto Sans SC', 'PingFang SC', 'Microsoft YaHei UI', system-ui, sans-serif;
      }
      .og-frame {
        position: absolute;
        inset: 24px;
        display: flex;
        flex-direction: column;
        padding: 38px 52px 32px;
        border: 2px solid #dfe4ea;
        border-radius: 30px;
        background: #ffffff;
        overflow: hidden;
      }
      .og-top { display: flex; align-items: center; justify-content: space-between; color: #575f6f; font-size: 22px; }
      .og-brand { display: flex; align-items: center; gap: 12px; font-weight: 700; color: #2f3542; }
      .og-mark {
        display: grid; place-items: center; width: 38px; height: 38px; border-radius: 12px;
        background: #285ffc; color: #fff; font-size: 22px;
      }
      .og-title { margin: 22px 0 8px; font-size: 64px; line-height: 1.12; letter-spacing: -1px; }
      .og-meta { margin: 0; color: #575f6f; font-size: 25px; }
      .og-score {
        flex: 1;
        min-height: 0;
        margin-top: 22px;
        padding: 22px 26px 12px;
        border: 1px solid #dfe4ea;
        border-radius: 20px;
        background: #fff;
        overflow: hidden;
      }
      .og-score svg { display: block; width: 100%; height: auto; max-height: 270px; }
      .og-bottom { display: flex; justify-content: space-between; gap: 24px; margin-top: 18px; color: #575f6f; font-size: 21px; }
      .og-bottom strong { color: #285ffc; }
    </style>
  </head>
  <body>
    <div class="og-frame">
      <div class="og-top">
        <div class="og-brand"><span class="og-mark">谱</span>哈哈简谱 · 公共曲谱</div>
        <span>${escapeHtml(caption)}</span>
      </div>
      <h1 class="og-title">${escapeHtml(title)}</h1>
      <p class="og-meta">${escapeHtml(meta)}</p>
      <div class="og-score">${excerpt}</div>
      <div class="og-bottom">
        <span><strong>谱面节选</strong> · 完整谱面、数字文本与练习建议见网页</span>
        <span>hh-jianpu.jinyu.cool${escapeHtml(entry.path)}</span>
      </div>
    </div>
  </body>
</html>
`;
}

export function renderScoreOgPages(catalog: PublicScoreCatalog = PUBLIC_SCORE_CATALOG): readonly { readonly slug: string; readonly path: string; readonly html: string }[] {
  return catalog.entries.map(entry => ({
    slug: entry.slug,
    path: entry.path,
    html: renderScoreOgDocument(entry.slug, catalog),
  }));
}
