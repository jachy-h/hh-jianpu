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
      ariaLabel: `${label}：新增访客 ${visits} 个，新增有效使用 ${uses} 个`,
    };
  });
}

/** 将柱状图/条形图的浮层放在鼠标旁边，并限制在图表容器内，靠近边缘时自动换到另一侧。 */
export function placeChartTooltip(
  wrapWidth: number,
  wrapHeight: number,
  pointerX: number,
  pointerY: number,
  tooltipWidth: number,
  tooltipHeight: number,
): { readonly left: number; readonly top: number } {
  const gap = 12;
  const margin = 4;
  const maxLeft = Math.max(margin, wrapWidth - tooltipWidth - margin);
  const rightLeft = pointerX + gap;
  const leftLeft = pointerX - gap - tooltipWidth;
  const left = rightLeft <= maxLeft
    ? Math.max(margin, rightLeft)
    : leftLeft >= margin
      ? leftLeft
      : Math.min(Math.max(rightLeft, margin), maxLeft);
  const maxTop = Math.max(margin, wrapHeight - tooltipHeight - margin);
  const top = Math.min(Math.max(pointerY - tooltipHeight / 2, margin), maxTop);
  return { left, top };
}

