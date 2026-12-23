import { useEffect } from 'react';
import { useLocation } from 'react-router-dom';
import { resolveRouteSeo } from '../seoConfig';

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

/**
 * 在 HashRouter 下同步当前路由的 title 与描述元信息。
 * 不修改可见页面；只影响浏览器标签页、分享预览和后续可抓取页面迁移。
 */
export const RouteMetadata: React.FC = () => {
  const location = useLocation();
  const seo = resolveRouteSeo(location.pathname);

  useEffect(() => {
    document.title = seo.title;
    setMetaContent('description', seo.description);
    setPropertyContent('og:title', seo.title);
    setPropertyContent('og:description', seo.description);
  }, [seo]);

  return null;
};
