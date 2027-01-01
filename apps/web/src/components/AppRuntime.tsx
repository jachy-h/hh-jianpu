// ============================================================
// AppRuntime.tsx — 各 HTML 模块共用的运行时浮层与观测组件
// ============================================================
import React from 'react';
import WebUpdatePrompt from './WebUpdate/WebUpdatePrompt';
import PracticeMergePrompt from './CommunityScores/PracticeMergePrompt';
import { RouteMetadata } from './RouteMetadata';
import { RouteAnalyticsObserver } from './RouteAnalyticsObserver';

/** 路由级运行时：元信息、站点统计与产品统计。需放在 Router 内。 */
export const AppRouteRuntime: React.FC = () => (
  <>
    <RouteMetadata />
    <RouteAnalyticsObserver />
  </>
);

/** 全局浮层：练习合并提示与版本更新提示。需放在 Router 内。 */
export const AppOverlays: React.FC = () => (
  <>
    <PracticeMergePrompt />
    <WebUpdatePrompt />
  </>
);
