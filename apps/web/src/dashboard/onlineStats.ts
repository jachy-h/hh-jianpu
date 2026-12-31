/**
 * 看板在线统计：通过公开只读 RPC 读取站点使用历史与社区公开练习汇总。
 *
 * 仅使用公开的 Supabase URL / publishable key，不包含 service_role key；
 * 每次加载发两个只读 POST 请求，不写数据库、不订阅实时更新。
 */

import { COMMUNITY_PRACTICE_EXPORT_FORMAT, COMMUNITY_PRACTICE_EXPORT_VERSION, toCommunityPracticeExportDays, type CommunityPracticeExportFile } from '../practiceReport/communityExport.js';
import { parseCommunityPracticeReportRows } from '../practiceReport/communityRows.js';
import { addDays, formatDateKey, startOfWeekMonday } from '../practiceReport/dates.js';
import { normalizeSiteUsageSnapshot, ReportValidationError, sortSiteUsageSnapshots, type SiteUsageSnapshot } from '../practiceReport/siteUsage.js';
import { PRACTICE_CALENDAR_WEEK_COUNT } from '../services/practiceCalendar';
import { normalizeSiteUsageInsights, type SiteUsageInsights } from './siteInsights.js';
import {
  normalizeCommunityPracticeInsights,
  PUBLIC_COMMUNITY_PRACTICE_INSIGHTS_RPC,
  type CommunityPracticeInsights,
} from './communityInsights.js';

export const ONLINE_STATS_TIMEOUT_MS = 15_000;
export const DASHBOARD_REFRESH_INTERVAL_MS = 5 * 60 * 1000;
export const PUBLIC_SITE_USAGE_HISTORY_RPC = 'get_public_site_usage_history';
export const PUBLIC_SITE_USAGE_INSIGHTS_RPC = 'get_public_site_usage_insights';
export const PUBLIC_COMMUNITY_CALENDAR_RPC = 'get_community_practice_calendar';

export interface OnlineStatsConfig {
  readonly url: string;
  readonly key: string;
}

export interface OnlineDashboardData {
  readonly siteSnapshots: readonly SiteUsageSnapshot[];
  readonly siteInsights?: SiteUsageInsights;
  readonly community: CommunityPracticeExportFile;
  readonly communityInsights?: CommunityPracticeInsights;
  readonly fetchedAt: string;
}

export interface OnlineFetchOptions {
  readonly signal?: AbortSignal;
  readonly fetcher?: typeof fetch;
  readonly now?: Date;
}

/** 读取构建时注入的公开 Supabase 配置；缺失或格式异常时返回 null。 */
export function getOnlineStatsConfig(
  env: Record<string, unknown> = import.meta.env as Record<string, unknown>,
): OnlineStatsConfig | null {
  const rawUrl = typeof env.VITE_SUPABASE_URL === 'string' ? env.VITE_SUPABASE_URL.trim() : '';
  const rawKey = typeof env.VITE_SUPABASE_PUBLISHABLE_KEY === 'string'
    ? env.VITE_SUPABASE_PUBLISHABLE_KEY.trim()
    : '';
  if (!rawUrl || !rawKey) return null;
  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    return null;
  }
  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return null;
  return { url: rawUrl.replace(/\/+$/, ''), key: rawKey };
}

function combineAbortSignals(signal: AbortSignal | undefined, timeoutMs: number): AbortSignal {
  const timeout = AbortSignal.timeout(timeoutMs);
  if (!signal) return timeout;
  if (typeof AbortSignal.any === 'function') return AbortSignal.any([signal, timeout]);
  return signal;
}

/** 校验站点每日聚合历史 RPC 返回值。 */
export function validateOnlineSiteUsageHistory(data: unknown): readonly SiteUsageSnapshot[] {
  if (!Array.isArray(data)) {
    throw new ReportValidationError('站点统计返回值必须是数组');
  }
  if (data.length === 0) {
    throw new ReportValidationError('站点统计返回为空');
  }
  const seen = new Set<string>();
  const snapshots: SiteUsageSnapshot[] = [];
  data.forEach((item, index) => {
    let snapshot: SiteUsageSnapshot;
    try {
      snapshot = normalizeSiteUsageSnapshot(item);
    } catch (error) {
      if (error instanceof ReportValidationError && error.field) {
        throw new ReportValidationError(
          error.message.replace(/^字段 [^：]+：/, ''),
          `[${index}].${error.field}`,
        );
      }
      throw error;
    }
    if (seen.has(snapshot.asOfDate)) {
      throw new ReportValidationError('包含重复的快照日期', `[${index}].as_of_date`);
    }
    seen.add(snapshot.asOfDate);
    snapshots.push(snapshot);
  });
  return sortSiteUsageSnapshots(snapshots);
}

/** 把社区公开日汇总 RPC 返回值包装成看板使用的 53 周日历快照。 */
export function createOnlineCommunitySnapshot(data: unknown, now: Date = new Date()): CommunityPracticeExportFile {
  const rows = parseCommunityPracticeReportRows(data, 1);
  const todayKey = formatDateKey(now);
  const currentMonday = startOfWeekMonday(now);
  const startKey = formatDateKey(
    addDays(currentMonday, -(PRACTICE_CALENDAR_WEEK_COUNT - 1) * 7),
  );
  const days = toCommunityPracticeExportDays(
    rows.filter(row => row.date >= startKey && row.date <= todayKey).map(row => ({
      date: row.date,
      participants: row.participants,
      practiceCount: row.practiceCount,
      durationSeconds: row.durationSeconds,
    })),
  );
  return {
    format: COMMUNITY_PRACTICE_EXPORT_FORMAT,
    version: COMMUNITY_PRACTICE_EXPORT_VERSION,
    exportedAt: now.toISOString(),
    startDate: startKey,
    endDate: todayKey,
    days,
  };
}

export async function fetchPublicRpc(
  config: OnlineStatsConfig,
  rpcName: string,
  signal: AbortSignal,
  fetcher: typeof fetch,
): Promise<unknown> {
  const response = await fetcher(`${config.url}/rest/v1/rpc/${rpcName}`, {
    method: 'POST',
    headers: {
      apikey: config.key,
      Authorization: `Bearer ${config.key}`,
      'Content-Type': 'application/json',
      Accept: 'application/json',
    },
    body: '{}',
    signal,
  });
  if (!response.ok) {
    throw new Error(`公开统计请求失败（HTTP ${response.status}）`);
  }
  try {
    return await response.json();
  } catch {
    throw new Error('公开统计返回了无法解析的数据');
  }
}

/** 并行读取站点使用历史与社区公开练习汇总；任一失败即整体失败，保留调用方原状态。 */
export async function fetchOnlineDashboardData(
  config: OnlineStatsConfig,
  options: OnlineFetchOptions = {},
): Promise<OnlineDashboardData> {
  const now = options.now ?? new Date();
  const fetcher = options.fetcher ?? fetch;
  const signal = combineAbortSignals(options.signal, ONLINE_STATS_TIMEOUT_MS);
  const [siteRaw, insightsRaw, communityRaw, communityInsightsRaw] = await Promise.all([
    fetchPublicRpc(config, PUBLIC_SITE_USAGE_HISTORY_RPC, signal, fetcher),
    fetchPublicRpc(config, PUBLIC_SITE_USAGE_INSIGHTS_RPC, signal, fetcher),
    fetchPublicRpc(config, PUBLIC_COMMUNITY_CALENDAR_RPC, signal, fetcher),
    fetchPublicRpc(config, PUBLIC_COMMUNITY_PRACTICE_INSIGHTS_RPC, signal, fetcher),
  ]);
  return {
    siteSnapshots: validateOnlineSiteUsageHistory(siteRaw),
    siteInsights: normalizeSiteUsageInsights(insightsRaw),
    community: createOnlineCommunitySnapshot(communityRaw, now),
    communityInsights: normalizeCommunityPracticeInsights(communityInsightsRaw),
    fetchedAt: now.toISOString(),
  };
}
