import React, { useEffect } from 'react';
import { useLocation } from 'react-router-dom';
import { listenForProductAnalytics, setProductAnalyticsRoute } from '../services/productAnalytics';
import { listenForSiteAnalytics, recordSitePageView } from '../services/siteAnalytics';

interface RouteAnalyticsObserverProps {
  /** 把当前路由路径转换为站点/产品统计路径（例如为 M 站补回 `/m` 前缀）。 */
  readonly toAnalyticsPath?: (pathname: string) => string;
}

/** 路由级统计观测：初始化站点与产品统计监听，并在路径变化时上报。需放在 Router 内。 */
export const RouteAnalyticsObserver: React.FC<RouteAnalyticsObserverProps> = ({ toAnalyticsPath }) => {
  const { pathname } = useLocation();
  const analyticsPath = toAnalyticsPath ? toAnalyticsPath(pathname) : pathname;

  useEffect(listenForSiteAnalytics, []);
  useEffect(listenForProductAnalytics, []);
  useEffect(() => {
    recordSitePageView(analyticsPath);
  }, [analyticsPath]);
  useEffect(() => {
    setProductAnalyticsRoute(analyticsPath);
  }, [analyticsPath]);

  return null;
};
