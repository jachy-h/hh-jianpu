/**
 * 开发者看板的运行时状态。
 *
 * 数据只来自公开只读 RPC，保存在当前页面内存；不读写 localStorage、不解析导入文件。
 */

import { sortSiteUsageSnapshots, type SiteUsageSnapshot } from '../practiceReport/siteUsage.js';
import type { CommunityPracticeExportFile } from '../practiceReport/communityExport.js';
import type { SiteUsageInsights } from './siteInsights.js';
import type { CommunityPracticeInsights } from './communityInsights.js';

export interface DashboardState {
  readonly siteSnapshots: readonly SiteUsageSnapshot[];
  readonly siteInsights: SiteUsageInsights | null;
  readonly community: CommunityPracticeExportFile | null;
  readonly communityInsights: CommunityPracticeInsights | null;
}

export interface OnlineDashboardPayload {
  readonly siteSnapshots: readonly SiteUsageSnapshot[];
  readonly siteInsights?: SiteUsageInsights;
  readonly community: CommunityPracticeExportFile;
  readonly communityInsights?: CommunityPracticeInsights;
}

export function createEmptyDashboardState(): DashboardState {
  return { siteSnapshots: [], siteInsights: null, community: null, communityInsights: null };
}

/** 在线读取成功后以公开统计数据替换当前视图。 */
export function applyOnlineDashboardData(
  state: DashboardState,
  payload: OnlineDashboardPayload,
): DashboardState {
  return {
    ...state,
    siteSnapshots: sortSiteUsageSnapshots(payload.siteSnapshots),
    siteInsights: payload.siteInsights ?? state.siteInsights,
    community: payload.community,
    communityInsights: payload.communityInsights ?? state.communityInsights,
  };
}

