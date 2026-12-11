import { useEffect, useState } from 'react';
import { fetchSiteViewCount } from '../services/siteViews';

/**
 * 首页的站点累计浏览量。
 * 只在 Web 模式请求；桌面端和小工具不读取线上计数。
 */
export function useSiteViewCount(): number | null {
  const [count, setCount] = useState<number | null>(null);

  useEffect(() => {
    if (import.meta.env.MODE === 'desktop') return;

    let active = true;
    void fetchSiteViewCount().then((value) => {
      if (active) setCount(value);
    });

    return () => {
      active = false;
    };
  }, []);

  return count;
}
