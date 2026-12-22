import { formatWeekdayLabel, parseDateKey } from '../practiceReport/dates.js';
import type { SiteUsageSnapshot } from '../practiceReport/siteUsage.js';

export interface SiteChartPoint {
  readonly key: string;
  readonly label: string;
  readonly visited: number;
  readonly used: number;
}

export interface DailyUsagePoint {
  readonly key: string;
  readonly label: string;
  readonly visits: number;
  readonly uses: number;
  readonly ariaLabel: string;
}

export interface UsageRatioPoint {
  readonly key: string;
  readonly label: string;
  readonly ratio: number;
  readonly visited: number;
  readonly used: number;
}

function shortDateLabel(dateKey: string): string {
  const date = parseDateKey(dateKey);
  if (!date) return dateKey;
  return `${date.getMonth() + 1}/${date.getDate()} ${formatWeekdayLabel(dateKey)}`;
}

function sortedSnapshots(snapshots: readonly SiteUsageSnapshot[]): readonly SiteUsageSnapshot[] {
  return [...snapshots].sort((left, right) => left.asOfDate.localeCompare(right.asOfDate));
}

/** 从每日站点快照生成折线图数据（按日期升序）。 */
export function buildSiteChartPoints(
  snapshots: readonly SiteUsageSnapshot[],
): readonly SiteChartPoint[] {
  return sortedSnapshots(snapshots).map(snapshot => ({
    key: snapshot.asOfDate,
    label: shortDateLabel(snapshot.asOfDate),
    visited: snapshot.visitedBrowsers,
    used: snapshot.usedBrowsers,
  }));
}

/** 从每日站点快照生成每日新增访问/使用柱状图数据，首次快照按当日累计作为新增。 */
export function buildDailyUsageSeries(
  snapshots: readonly SiteUsageSnapshot[],
): readonly DailyUsagePoint[] {
  const sorted = sortedSnapshots(snapshots);
  return sorted.map((snapshot, index) => {
    const previous = index > 0 ? sorted[index - 1] : undefined;
    const visits = previous
      ? Math.max(0, snapshot.visitedBrowsers - previous.visitedBrowsers)
      : snapshot.visitedBrowsers;
    const uses = previous
      ? Math.max(0, snapshot.usedBrowsers - previous.usedBrowsers)
      : snapshot.usedBrowsers;
    const label = shortDateLabel(snapshot.asOfDate);
    return {
      key: snapshot.asOfDate,
      label,
      visits,
      uses,
      ariaLabel: `${label}：新增访问 ${visits} 人，新增使用 ${uses} 人`,
    };
  });
}

/** 从每日站点快照生成累计使用占比趋势（访问数为 0 的日期不绘制）。 */
export function buildUsageRatioSeries(
  snapshots: readonly SiteUsageSnapshot[],
): readonly UsageRatioPoint[] {
  return sortedSnapshots(snapshots)
    .filter(snapshot => snapshot.visitedBrowsers > 0)
    .map(snapshot => ({
      key: snapshot.asOfDate,
      label: shortDateLabel(snapshot.asOfDate),
      ratio: snapshot.usedBrowsers / snapshot.visitedBrowsers,
      visited: snapshot.visitedBrowsers,
      used: snapshot.usedBrowsers,
    }));
}
