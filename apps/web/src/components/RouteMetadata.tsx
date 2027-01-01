import { useEffect } from 'react';
import { useLocation } from 'react-router-dom';
import { buildSiteJsonLd } from '../geoJsonLd';
import { FAQ_PAGE_URL, canonicalUrlForPath, resolveRouteSeo } from '../seoConfig';

const setMetaContent = (name: string, content: string): void => {
  let meta = document.head.querySelector<HTMLMetaElement>(`meta[name="${name}"]`);
  if (!meta) {
    meta = document.createElement('meta');
    meta.name = name;
    document.head.appendChild(meta);
  }
  meta.content = content;
};

const setPropertyContent = (property: string, content: string): void => {
  let meta = document.head.querySelector<HTMLMetaElement>(`meta[property="${property}"]`);
  if (!meta) {
    meta = document.createElement('meta');
    meta.setAttribute('property', property);
    document.head.appendChild(meta);
  }
  meta.content = content;
};

const setRobots = (content?: string): void => {
  let meta = document.head.querySelector<HTMLMetaElement>('meta[name="robots"]');
  if (!content) {
    meta?.remove();
    return;
  }
  if (!meta) {
    meta = document.createElement('meta');
    meta.name = 'robots';
    document.head.appendChild(meta);
  }
  meta.content = content;
};

const setCanonical = (href: string): void => {
  let link = document.head.querySelector<HTMLLinkElement>('link[rel="canonical"]');
  if (!link) {
    link = document.createElement('link');
    link.rel = 'canonical';
    document.head.appendChild(link);
  }
  link.href = href;
};

const setJsonLd = (includeFaq: boolean): void => {
  let script = document.head.querySelector<HTMLScriptElement>('script[data-seo-jsonld]');
  if (!script) {
    script = document.createElement('script');
    script.type = 'application/ld+json';
    script.dataset.seoJsonld = '';
    document.head.appendChild(script);
  }
  script.textContent = JSON.stringify(buildSiteJsonLd({ includeFaq }));
};

/**
 * 在真实路径路由下同步当前页面的 title、描述与 canonical 元信息。
 * 不修改可见页面；只影响浏览器标签页、分享预览和搜索引擎抓取。
 */
export const RouteMetadata: React.FC = () => {
  const location = useLocation();
  const seo = resolveRouteSeo(location.pathname);
  const canonical = canonicalUrlForPath(location.pathname);

  useEffect(() => {
    document.title = seo.title;
    setMetaContent('description', seo.description);
    setPropertyContent('og:title', seo.title);
    setPropertyContent('og:description', seo.description);
    setPropertyContent('og:url', canonical);
    setMetaContent('twitter:title', seo.title);
    setMetaContent('twitter:description', seo.description);
    setCanonical(canonical);
    setRobots(seo.robots);
    setJsonLd(canonical === FAQ_PAGE_URL);
  }, [seo, canonical]);

  return null;
};
