// ============================================================
// routeShells.ts — 主应用真实路径静态壳的元信息处理
// ============================================================
import { appShellCanonicalPath } from './appRoutes';
import { buildSiteJsonLd } from './geoJsonLd';
import { FAQ_PAGE_URL, SITE_KEYWORDS, canonicalUrlForPath, resolveRouteSeo } from './seoConfig';

export interface AppShellMetadata {
  readonly title: string;
  readonly description: string;
  readonly keywords: string;
  readonly canonical: string;
  readonly robots?: string;
}

function escapeHtml(text: string): string {
  return text.replace(/[&<>"']/g, character => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  }[character]!));
}

function escapeRegExp(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function upsertMeta(html: string, attribute: 'name' | 'property', key: string, content: string): string {
  const pattern = new RegExp(`<meta\\s+(?=[^>]*\\b${attribute}=["']${escapeRegExp(key)}["'])[^>]*>`, 'i');
  const tag = `<meta ${attribute}="${key}" content="${escapeHtml(content)}" />`;
  if (pattern.test(html)) return html.replace(pattern, tag);
  return html.replace('</head>', `    ${tag}\n  </head>`);
}

function upsertCanonical(html: string, canonical: string): string {
  const pattern = /<link\s+(?=[^>]*\brel=["']canonical["'])[^>]*>/i;
  const tag = `<link rel="canonical" href="${escapeHtml(canonical)}" />`;
  if (pattern.test(html)) return html.replace(pattern, tag);
  return html.replace('</head>', `    ${tag}\n  </head>`);
}

function upsertJsonLd(html: string, data: Record<string, unknown>): string {
  const pattern = /<script\s+(?=[^>]*\btype=["']application\/ld\+json["'])[^>]*>[\s\S]*?<\/script>/i;
  const json = JSON.stringify(data).replace(/</g, '\\u003c');
  const tag = `<script type="application/ld+json" data-seo-jsonld>${json}</script>`;
  if (pattern.test(html)) return html.replace(pattern, tag);
  return html.replace('</head>', `    ${tag}\n  </head>`);
}

export function buildAppShellMetadata(pathname: string): AppShellMetadata {
  const seo = resolveRouteSeo(pathname);
  return {
    title: seo.title,
    description: seo.description,
    keywords: SITE_KEYWORDS,
    canonical: canonicalUrlForPath(appShellCanonicalPath(pathname)),
    ...(seo.robots ? { robots: seo.robots } : {}),
  };
}

/** 用路由元信息改写主应用 HTML 的 head，不触碰脚本、样式和版本 meta。 */
export function applyAppShellMetadata(html: string, metadata: AppShellMetadata): string {
  let output = html.replace(/<title>[\s\S]*?<\/title>/i, `<title>${escapeHtml(metadata.title)}</title>`);
  output = upsertMeta(output, 'name', 'description', metadata.description);
  output = upsertMeta(output, 'name', 'keywords', metadata.keywords);
  output = upsertCanonical(output, metadata.canonical);
  output = upsertMeta(output, 'property', 'og:title', metadata.title);
  output = upsertMeta(output, 'property', 'og:description', metadata.description);
  output = upsertMeta(output, 'property', 'og:url', metadata.canonical);
  output = upsertMeta(output, 'name', 'twitter:title', metadata.title);
  output = upsertMeta(output, 'name', 'twitter:description', metadata.description);
  output = upsertJsonLd(output, buildSiteJsonLd({ includeFaq: metadata.canonical === FAQ_PAGE_URL }));
  if (metadata.robots) output = upsertMeta(output, 'name', 'robots', metadata.robots);
  return output;
}

/** 动态深链使用的 404 回退页：加载主应用但不让搜索引擎收录。 */
export function createAppFallbackHtml(html: string): string {
  return upsertMeta(html, 'name', 'robots', 'noindex');
}
