import { Button } from '../components/ui/shadcn';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  buildPracticeMilestones,
  buildPracticePeriodReport,
  findLatestRecordedDate,
  formatPracticeDateLabel,
  formatRecordedPracticeDuration,
  formatWeekdayLabel,
  normalizePracticeReportDays,
  type PracticeDatePeriod,
  type PracticePeriodKind,
  type PracticeReportDay,
} from '../practiceReport/index.js';
import {
  addDaysToKey,
  formatPeriodRange,
  monthContaining,
  parseDateKey,
  previousCompletePeriod,
  shiftPeriod,
} from '../practiceReport/dates.js';
import { buildCommunityReportPeriods } from './communityPeriods.js';
import { AnimatedNumber } from './AnimatedNumber.js';
import { CommunityPracticeSkeleton, LoadingTag, SiteUsageSkeleton } from './DashboardSkeletons.js';
import {
  buildSiteUsageHistory,
  formatUsageRatio,
  type SiteUsageSnapshot,
} from '../practiceReport/siteUsage.js';
import type { CommunityPracticeExportFile } from '../practiceReport/communityExport.js';
import {
  applyOnlineDashboardData,
  createEmptyDashboardState,
  type DashboardState,
} from './dashboardModel.js';
import {
  fetchOnlineDashboardData,
  getOnlineStatsConfig,
  DASHBOARD_REFRESH_INTERVAL_MS,
  type OnlineStatsConfig,
} from './onlineStats.js';
import { dashboardText as copy, getDashboardTocItems } from './dashboardConfig.js';
import { ComicBarChart, ComicLineChart } from './DashboardCharts.js';
import { MetricCard, MetricHelp } from './MetricHelp.js';
import { EChart } from './EChart.js';
import { axisLabel, axisLine, chartColors, darkTooltip, splitLine } from './dashboardChartTheme.js';
import { DashboardToc } from './DashboardToc.js';
import { ProductAnalyticsSection } from './ProductAnalyticsSection.js';
import { SiteTrafficInsights } from './SiteTrafficInsights.js';
import { CommunityInsights } from './CommunityAccountInsights.js';
import type { SiteUsageInsights } from './siteInsights.js';
import type { CommunityPracticeInsights } from './communityInsights.js';
import type { ProductAnalyticsReport } from './productAnalyticsReport.js';
import {
  buildDailyUsageSeries,
  buildSiteChartPoints,
} from './dashboardSeries.js';

function formatBeijingDateTime(value: string): string {
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) return value;
  try {
    const parts = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Asia/Shanghai',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h23',
    }).formatToParts(date);
    const get = (type: Intl.DateTimeFormatPartTypes) => parts.find(part => part.type === type)?.value ?? '';
    return `${get('year')}-${get('month')}-${get('day')} ${get('hour')}:${get('minute')}`;
  } catch {
    return value;
  }
}

function formatPeriodChartLabel(
  period: PracticeDatePeriod,
  referenceYear: number,
): string {
  const start = parseDateKey(period.startKey);
  const end = parseDateKey(period.endKey);
  if (!start || !end) return period.startKey;
  if (period.kind === 'month') {
    const month = String(start.getMonth() + 1).padStart(2, '0');
    return start.getFullYear() === referenceYear
      ? `${month}月`
      : `${start.getFullYear()}/${month}`;
  }
  const pad = (value: number) => String(value).padStart(2, '0');
  return `${pad(start.getMonth() + 1)}/${pad(start.getDate())}-${pad(end.getMonth() + 1)}/${pad(end.getDate())}`;
}

const SiteUsageSection: React.FC<{
  readonly snapshots: readonly SiteUsageSnapshot[];
  readonly insights: SiteUsageInsights | null;
}> = ({
  snapshots,
  insights,
}) => {
  if (snapshots.length === 0) {
    return (
      <section aria-labelledby="developer-site-heading" className="comic-panel comic-panel--compact comic-panel--site">
        <div className="comic-panel-head">
          <h2 id="developer-site-heading" className="comic-panel-title">{copy.siteHeading}</h2>
          <span className="comic-tag">{copy.siteEmptyTitle}</span>
        </div>
        <p className="comic-copy">{copy.siteEmptyDescription}</p>
        {insights && <SiteTrafficInsights insights={insights} />}
      </section>
    );
  }
  const history = buildSiteUsageHistory(snapshots);
  const latestEntry = history[history.length - 1];
  if (!latestEntry) return null;
  const { metrics } = latestEntry;
  const chartPoints = buildSiteChartPoints(snapshots);
  const dailySeries = buildDailyUsageSeries(snapshots).slice(-14);
  const dailyItems = dailySeries.map(point => ({
    key: point.key,
    label: point.label,
    values: [
      { value: point.visits, tone: 'ink' as const },
      { value: point.uses, tone: 'gold' as const },
    ],
    ariaLabel: point.ariaLabel,
    tooltip: {
      title: `${point.key} ${formatWeekdayLabel(point.key)}`,
      lines: [
        copy.tooltipDailyVisits(point.visits),
        copy.tooltipDailyUses(point.uses),
      ],
    },
  }));
  const dailySummary = dailySeries.length > 0
    ? dailySeries.map(point => `${point.label} 新增访客 ${point.visits}、新增有效使用 ${point.uses}`).join('；')
    : copy.chartNoData;
  const latestChangeText = history.length >= 2
    ? latestEntry.change
      ? copy.changeLine(latestEntry.change)
      : `${copy.breakdown}${latestEntry.breakReason ?? ''}`
    : null;

  return (
    <section aria-labelledby="developer-site-heading" className="comic-panel comic-panel--site">
      <div className="comic-panel-head comic-panel-head--meta">
        <h2 id="developer-site-heading" className="comic-panel-title">{copy.siteHeading}</h2>
        {latestChangeText && (
          <p className="comic-panel-meta">
            {latestChangeText}
          </p>
        )}
      </div>

      <dl className="comic-stats">
        {([
          {
            metric: 'siteVisited',
            label: copy.visitedBrowsers,
            value: metrics.visitedBrowsers,
            format: (value: number) => String(Math.round(value)),
          },
          {
            metric: 'siteUsed',
            label: copy.usedBrowsers,
            value: metrics.usedBrowsers,
            format: (value: number) => String(Math.round(value)),
          },
          {
            metric: 'siteUsedToday',
            label: copy.usedToday,
            value: metrics.usedToday,
            format: (value: number) => String(Math.round(value)),
          },
          {
            metric: 'siteUsageRatio',
            label: copy.usageRatio,
            value: metrics.usageRatio,
            format: (value: number) => formatUsageRatio(value),
          },
        ] as const).map((item, index) => (
          <MetricCard
            key={item.label}
            metric={item.metric}
            className={`comic-stat${index === 0 ? ' comic-stat--hot' : ''}`}
          >
            <dt>{item.label}</dt>
            <dd>
              {item.value === null
                ? '—'
                : <AnimatedNumber value={item.value} format={item.format} />}
            </dd>
          </MetricCard>
        ))}
      </dl>
      <p className="comic-hint">{copy.browserDedupNote}</p>
      {metrics.usageRatio === null && (
        <p className="comic-hint">{copy.ratioHidden}</p>
      )}

      <div id="site-trends" className="comic-charts-grid">
        <div className="comic-chart-block">
          <div className="comic-subhead">
            <h3><MetricHelp metric="siteTrendCumulative">{copy.trendCumulativeTitle}</MetricHelp></h3>
            <span>{copy.trendCumulativeHint(chartPoints.length)}</span>
          </div>
          <ComicLineChart points={chartPoints} hint={copy.trendCumulativeHint(Math.min(chartPoints.length, 60))} />
        </div>

        <div className="comic-chart-block">
          <div className="comic-subhead">
            <h3><MetricHelp metric="siteTrendDaily">{copy.trendDailyTitle}</MetricHelp></h3>
          </div>
          <ComicBarChart
            items={dailyItems}
            ariaLabel={copy.trendDailyAriaLabel(dailySummary)}
          />
          <div className="comic-chart-caption">
            <span>{copy.trendDailyHint}</span>
            <span className="comic-chart-legend">
              <span><i className="comic-legend-mark comic-legend-mark--visited" /><MetricHelp metric="siteDailyVisited">{copy.dailyVisited}</MetricHelp></span>
              <span><i className="comic-legend-mark comic-legend-mark--used" /><MetricHelp metric="siteDailyUsed">{copy.dailyUsed}</MetricHelp></span>
            </span>
          </div>
        </div>
      </div>
      {insights && <SiteTrafficInsights insights={insights} />}
    </section>
  );
};

interface DailyListProps {
  readonly report: ReturnType<typeof buildPracticePeriodReport>;
  readonly reference: Date;
}

function milestoneMetricKey(milestoneId: string): string {
  if (milestoneId.startsWith('multi-week-')) return 'communityMilestoneMultiWeek';
  if (milestoneId.startsWith('month-practice-')) return 'communityMilestoneMonthPractice';
  if (milestoneId.startsWith('month-days-')) return 'communityMilestoneMonthDays';
  return 'communityMilestones';
}

const DailyList: React.FC<DailyListProps> = ({ report, reference }) => (
  <ul className="comic-daily-list">
    {report.days.map((day, index) => {
      const dateLabel = formatPracticeDateLabel(day.date, reference.getFullYear());
      const weekday = formatWeekdayLabel(day.date);
      const detail = day.recorded
        ? (
          <>
            <MetricHelp metric="communityParticipants">{`${day.participants} 人`}</MetricHelp>
            {' · '}
            <MetricHelp metric="communityPracticeCount">{`${day.practiceCount} 遍`}</MetricHelp>
            {' · '}
            {day.durationSeconds > 0
              ? (
                <MetricHelp metric="communityDuration">
                  {formatRecordedPracticeDuration(day.durationSeconds)}
                </MetricHelp>
              )
              : copy.durationMissing}
          </>
        )
        : copy.dailyNoRecord;
      return (
        <li
          key={day.date}
          className={`comic-daily-row${day.recorded ? '' : ' is-empty'}`}
          style={{ '--comic-i': index } as React.CSSProperties}
        >
          <span className="comic-daily-date">{dateLabel} {weekday}</span>
          <span className="comic-daily-detail">{detail}</span>
        </li>
      );
    })}
  </ul>
);

const CommunitySection: React.FC<{
  readonly snapshot: CommunityPracticeExportFile;
  readonly insights?: CommunityPracticeInsights | null;
}> = ({ snapshot, insights }) => {
  const [kind, setKind] = useState<PracticePeriodKind>('week');
  const [selectedStartKey, setSelectedStartKey] = useState<string | null>(null);
  const [expanded, setExpanded] = useState(false);
  const reference = useMemo(
    () => parseDateKey(snapshot.endDate) ?? new Date(),
    [snapshot.endDate],
  );
  const days = useMemo<readonly PracticeReportDay[]>(
    () => normalizePracticeReportDays(snapshot.days),
    [snapshot.days],
  );
  const periods = useMemo(
    () => buildCommunityReportPeriods(kind, snapshot.startDate, snapshot.endDate),
    [kind, snapshot.endDate, snapshot.startDate],
  );
  const currentMonth = useMemo(() => monthContaining(reference), [reference]);
  const previousMonth = useMemo(() => shiftPeriod(currentMonth, -1), [currentMonth]);
  const defaultPeriod = useMemo(() => {
    if (kind === 'month') {
      const current = periods.find(period => period.startKey === currentMonth.startKey);
      if (current) return current;
    }
    return previousCompletePeriod(kind, reference);
  }, [currentMonth.startKey, kind, periods, reference]);
  const lastPeriod = periods[periods.length - 1] ?? null;
  const selectedPeriod: PracticeDatePeriod | null = useMemo(() => {
    if (periods.length === 0) return null;
    const matched = selectedStartKey
      ? periods.find(period => period.startKey === selectedStartKey)
      : undefined;
    return matched
      ?? periods.find(period => period.startKey === defaultPeriod.startKey)
      ?? lastPeriod;
  }, [defaultPeriod.startKey, lastPeriod, periods, selectedStartKey]);
  const isLatestPeriod = selectedPeriod !== null && lastPeriod !== null
    && selectedPeriod.startKey === lastPeriod.startKey;
  const report = useMemo(() => {
    if (!selectedPeriod) return null;
    const prefix = kind === 'week'
      ? (isLatestPeriod ? undefined : '这一周')
      : selectedPeriod.startKey === currentMonth.startKey
        ? '本月'
        : selectedPeriod.startKey === previousMonth.startKey
          ? undefined
          : '这个月';
    return buildPracticePeriodReport(days, selectedPeriod, {
      prefix,
      referenceYear: reference.getFullYear(),
    });
  }, [
    currentMonth.startKey,
    days,
    isLatestPeriod,
    kind,
    previousMonth.startKey,
    reference,
    selectedPeriod,
  ]);
  const selectedIndex = selectedPeriod
    ? periods.findIndex(period => period.startKey === selectedPeriod.startKey)
    : -1;
  const latestRecordedDate = useMemo(() => {
    if (!selectedPeriod || report?.recordedDays !== 0) return null;
    return findLatestRecordedDate(days, addDaysToKey(selectedPeriod.startKey, -1));
  }, [days, report?.recordedDays, selectedPeriod]);
  const latestRecordedPeriod = useMemo(() => {
    if (!latestRecordedDate) return null;
    return periods.find(period => (
      period.startKey <= latestRecordedDate && latestRecordedDate <= period.endKey
    )) ?? null;
  }, [latestRecordedDate, periods]);
  const milestones = useMemo(
    () => buildPracticeMilestones(days, snapshot.startDate, snapshot.endDate),
    [days, snapshot.endDate, snapshot.startDate],
  );
  const trendPeriods = useMemo(
    () => periods.slice(Math.max(0, periods.length - 12)).reverse(),
    [periods],
  );
  const trendSummaries = useMemo(() => trendPeriods.map((period) => {
    const summary = buildPracticePeriodReport(days, period, {
      prefix: '该周期',
      referenceYear: reference.getFullYear(),
    });
    const range = formatPeriodRange(period, reference.getFullYear());
    return { period, summary, range };
  }), [days, reference, trendPeriods]);
  const trendOption = useMemo(() => ({
    color: [chartColors.mint, chartColors.cyan, chartColors.violet],
    tooltip: {
      ...darkTooltip,
      trigger: 'axis',
      formatter: (params: unknown) => {
        const list = Array.isArray(params) ? params as { dataIndex?: number }[] : [];
        const index = typeof list[0]?.dataIndex === 'number' ? list[0].dataIndex : 0;
        const item = trendSummaries[index];
        if (!item) return '';
        const { summary, range } = item;
        return [
          `<strong>${range}</strong>`,
          `${copy.tooltipPractice(summary.practiceCount)}`,
          `${copy.tooltipRecordedDays(summary.recordedDays)}`,
          `${copy.tooltipMultiDays(summary.multiParticipantDays)}`,
        ].join('<br/>');
      },
    },
    legend: {
      top: 0,
      right: 0,
      itemWidth: 10,
      itemHeight: 6,
      textStyle: { color: chartColors.textSoft, fontSize: 11 },
      data: [copy.trendPracticeLegend, copy.legendRecordedDays, copy.legendMultiDays],
    },
    grid: { left: 40, right: 40, top: 30, bottom: 24 },
    xAxis: {
      type: 'category',
      boundaryGap: false,
      data: trendSummaries.map(({ period }) => formatPeriodChartLabel(period, reference.getFullYear())),
      axisLabel,
      axisLine,
      axisTick: { show: false },
    },
    yAxis: [
      {
        type: 'value',
        name: copy.trendPracticeAxis,
        minInterval: 1,
        nameTextStyle: { color: chartColors.textSoft, fontSize: 10 },
        axisLabel,
        splitLine,
      },
      {
        type: 'value',
        name: copy.trendDaysAxis,
        minInterval: 1,
        nameTextStyle: { color: chartColors.textSoft, fontSize: 10 },
        axisLabel,
        splitLine: { show: false },
      },
    ],
    series: [
      {
        name: copy.trendPracticeLegend,
        type: 'line',
        yAxisIndex: 0,
        smooth: true,
        symbolSize: 5,
        lineStyle: { width: 2 },
        data: trendSummaries.map(({ summary }) => summary.practiceCount),
      },
      {
        name: copy.legendRecordedDays,
        type: 'line',
        yAxisIndex: 1,
        smooth: true,
        symbolSize: 5,
        lineStyle: { width: 2, type: 'dashed' },
        data: trendSummaries.map(({ summary }) => summary.recordedDays),
      },
      {
        name: copy.legendMultiDays,
        type: 'line',
        yAxisIndex: 1,
        smooth: true,
        symbolSize: 4,
        lineStyle: { width: 2, type: 'dotted' },
        data: trendSummaries.map(({ summary }) => summary.multiParticipantDays),
      },
    ],
  }), [reference, trendSummaries]);
  const reportDailyItems = useMemo(() => {
    if (!report) return [];
    return report.days.map((day) => {
      const label = kind === 'week'
        ? formatWeekdayLabel(day.date)
        : String(Number(day.date.slice(-2)));
      const dateLabel = formatPracticeDateLabel(day.date, reference.getFullYear());
      return {
        key: day.date,
        label,
        valueLabel: day.practiceCount > 0 ? String(day.practiceCount) : undefined,
        values: [{
          value: day.practiceCount,
          tone: day.participants >= 2 ? 'ink' as const : 'gold' as const,
        }],
        ariaLabel: copy.reportDailyBarAriaLabel(dateLabel, day.practiceCount),
        tooltip: {
          title: `${dateLabel} ${formatWeekdayLabel(day.date)}`,
          lines: day.recorded
            ? [
              copy.tooltipParticipants(day.participants),
              copy.tooltipPractice(day.practiceCount),
              day.durationSeconds > 0
                ? copy.tooltipDuration(formatRecordedPracticeDuration(day.durationSeconds))
                : copy.tooltipDurationMissing,
            ]
            : [copy.dailyNoRecord],
        },
      };
    });
  }, [kind, reference, report]);

  const handleKindChange = useCallback((nextKind: PracticePeriodKind) => {
    setKind(nextKind);
    setSelectedStartKey(null);
    setExpanded(false);
  }, []);

  const handleSelectPeriod = useCallback((key: string) => {
    setSelectedStartKey(key);
    setExpanded(false);
  }, []);

  return (
    <section aria-labelledby="developer-community-heading" className="comic-panel comic-panel--community">
      <div className="comic-panel-head comic-panel-head--meta">
        <h2 id="developer-community-heading" className="comic-panel-title">{copy.communityHeading}</h2>
        <p className="comic-panel-meta">
          {copy.communityScope(snapshot.startDate, snapshot.endDate, formatBeijingDateTime(snapshot.exportedAt))}
        </p>
      </div>

      <div className="comic-toolbar">
        <div className="comic-tabs" role="group" aria-label={copy.reportTabsAriaLabel}>
          <Button variant="unstyled"
            type="button"
            aria-pressed={kind === 'week'}
            onClick={() => handleKindChange('week')}
            className={`comic-tab${kind === 'week' ? ' is-active' : ''}`}
          >
            {copy.reportWeek}
          </Button>
          <Button variant="unstyled"
            type="button"
            aria-pressed={kind === 'month'}
            onClick={() => handleKindChange('month')}
            className={`comic-tab${kind === 'month' ? ' is-active' : ''}`}
          >
            {copy.reportMonth}
          </Button>
        </div>
        <div className="comic-nav">
          <Button variant="unstyled"
            type="button"
            aria-label={copy.reportPrevious}
            disabled={selectedIndex <= 0}
            onClick={() => {
              const next = periods[selectedIndex - 1];
              if (next) handleSelectPeriod(next.startKey);
            }}
            className="comic-arrow"
          >
            ‹
          </Button>
          <Button variant="unstyled"
            type="button"
            aria-label={copy.reportNext}
            disabled={selectedIndex < 0 || selectedIndex >= periods.length - 1}
            onClick={() => {
              const next = periods[selectedIndex + 1];
              if (next) handleSelectPeriod(next.startKey);
            }}
            className="comic-arrow"
          >
            ›
          </Button>
        </div>
      </div>

      {report && selectedPeriod ? (
        <div id="community-report" className="comic-report">
          <p className="comic-report-summary">{report.summaryText}</p>
          <div className="comic-report-subline">
            <span>{report.subline}</span>
            <Button variant="unstyled"
              type="button"
              aria-expanded={expanded}
              onClick={() => setExpanded(previous => !previous)}
              className="comic-link-button"
            >
              {expanded ? copy.hideDaily : copy.viewDaily}
            </Button>
          </div>
          <p className="comic-metric-terms">
            <span>指标口径：</span>
            <MetricHelp metric="communityPracticeCount">练习遍数</MetricHelp>
            <MetricHelp metric="communityRecordedDays">有记录天数</MetricHelp>
            <MetricHelp metric="communityMultiDays">多人练习天数</MetricHelp>
            <MetricHelp metric="communityDuration">已记录时长</MetricHelp>
          </p>
          {latestRecordedDate && (
            <p className="comic-hint">
              {copy.latestRecorded}
              {formatPracticeDateLabel(latestRecordedDate, reference.getFullYear())}
              {latestRecordedPeriod && (
                <Button variant="unstyled"
                  type="button"
                  onClick={() => handleSelectPeriod(latestRecordedPeriod.startKey)}
                  className="comic-link-button"
                >
                  {copy.jumpLatest}
                </Button>
              )}
            </p>
          )}
          <div className="comic-chart-block comic-chart-block--inline">
            <div className="comic-subhead">
              <h3><MetricHelp metric="communityPracticeCount">{copy.reportDailyTitle}</MetricHelp></h3>
              <span>{report.rangeLabel}</span>
            </div>
            <ComicBarChart
              items={reportDailyItems}
              ariaLabel={copy.reportDailyAriaLabel(report.rangeLabel)}
              compact={kind === 'month'}
            />
          </div>
          {expanded && (
            <div className="comic-daily-wrap">
              <h3 className="comic-subhead-title">{copy.dailyHeading}</h3>
              <DailyList report={report} reference={reference} />
              <p className="comic-hint">{copy.stretchDaily}</p>
              {report.milestone && (
                <p className="comic-milestone">
                  <MetricHelp metric={milestoneMetricKey(report.milestone.id)}>
                    {report.milestone.text}
                  </MetricHelp>
                  <span>
                    {copy.milestoneRange(
                      report.milestone.rangeStart,
                      report.milestone.rangeEnd,
                      report.milestone.achievedDate,
                    )}
                  </span>
                </p>
              )}
            </div>
          )}
        </div>
      ) : (
        <p className="comic-copy">{copy.noCompletePeriod}</p>
      )}

      <div id="community-trends" className="comic-charts-grid">
        <div className="comic-chart-block">
          <div className="comic-subhead">
            <h3>
              <MetricHelp metric="communityTrendPractice">
                {kind === 'week' ? copy.trendWeek : copy.trendMonth}
              </MetricHelp>
            </h3>
            {trendSummaries.length > 0 && (
              <span>{copy.trendPeak(Math.max(...trendSummaries.map(({ summary }) => summary.practiceCount)))}</span>
            )}
          </div>
          {trendSummaries.length === 0 ? (
            <p className="comic-copy">{copy.trendEmpty}</p>
          ) : (
            <>
              <EChart
                option={trendOption}
                height={220}
                ariaLabel={copy.trendAriaLabel}
                onSelectIndex={(index) => {
                  const item = trendSummaries[index];
                  if (item) handleSelectPeriod(item.period.startKey);
                }}
                fallback={trendSummaries.map(({ period, summary, range }) => (
                  `${formatPeriodChartLabel(period, reference.getFullYear())}（${range}）：${copy.tooltipPractice(summary.practiceCount)}，${copy.tooltipRecordedDays(summary.recordedDays)}，${copy.tooltipMultiDays(summary.multiParticipantDays)}`
                )).join('；')}
              />
              <div className="comic-chart-caption">
                <span>{copy.trendCaption(trendSummaries.length)}</span>
              </div>
            </>
          )}
        </div>
      </div>

      <details open id="community-milestones" className="comic-disclosure">
        <summary>
          <MetricHelp metric="communityMilestones">{copy.milestoneHeading}</MetricHelp>
          {milestones.length > 0 && <span className="comic-disclosure-count">{milestones.length}</span>}
        </summary>
        <div className="comic-disclosure-body comic-milestones">
          {milestones.length === 0 ? (
            <p className="comic-copy">{copy.milestoneEmpty}</p>
          ) : (
            <ul className="comic-milestone-list">
              {milestones.map(milestone => (
                <li key={milestone.id} className="comic-milestone">
                  <p>
                    <MetricHelp metric={milestoneMetricKey(milestone.id)}>
                      {milestone.text}
                    </MetricHelp>
                  </p>
                  <span>
                    {copy.milestoneRange(
                      milestone.rangeStart,
                      milestone.rangeEnd,
                      milestone.achievedDate,
                    )}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </div>
      </details>

      {insights && (
        <CommunityInsights
          insights={insights}
          periodWeekStart={kind === 'week' ? selectedPeriod?.startKey ?? null : null}
        />
      )}
    </section>
  );
};

const OverviewSection: React.FC<{
  readonly siteSnapshots: readonly SiteUsageSnapshot[];
  readonly communityInsights: CommunityPracticeInsights | null;
  readonly productReport: ProductAnalyticsReport | null;
}> = ({ siteSnapshots, communityInsights, productReport }) => {
  const siteHistory = buildSiteUsageHistory(siteSnapshots);
  const latestSite = siteHistory[siteHistory.length - 1]?.metrics ?? null;
  const productValue = productReport
    ? (!productReport.hasFullWindow && productReport.earlyActive
      ? productReport.earlyActive.current
      : productReport.active.current)
    : null;
  const currentWeek = communityInsights?.weeks.find(week => week.key === communityInsights.currentWeekStart);
  return (
    <section aria-labelledby="developer-overview-heading" className="comic-panel comic-panel--compact comic-panel--overview">
      <div className="comic-panel-head comic-panel-head--meta">
        <h2 id="developer-overview-heading" className="comic-panel-title">{copy.overviewHeading}</h2>
        <p className="comic-panel-meta">{copy.overviewSubtitle}</p>
      </div>
      <dl className="comic-stats comic-product-stats">
        <MetricCard metric="siteUsed" className="comic-stat">
          <dt>{copy.overviewSiteUse}</dt>
          <dd>{latestSite ? latestSite.usedBrowsers : '—'}</dd>
          <small>站点实时累计</small>
        </MetricCard>
        <MetricCard metric="productActive" className="comic-stat">
          <dt>{copy.overviewProductUse}</dt>
          <dd>{productValue === null ? '—' : productValue}</dd>
          <small>{productReport ? `产品结算截至 ${productReport.endDate}` : '等待产品统计'}</small>
        </MetricCard>
        <MetricCard metric="communityWeeklyActive" className="comic-stat">
          <dt>{copy.overviewCommunityUse}</dt>
          <dd>{currentWeek?.activeAccounts ?? '—'}</dd>
          <small>社区自然周 {communityInsights?.currentWeekStart ?? '—'}</small>
        </MetricCard>
      </dl>
    </section>
  );
};

export interface DashboardAppProps {
  /** 仅测试用：指定初始内存状态，不影响正常运行。 */
  readonly initialState?: DashboardState;
  /** 测试或离线场景传入 null 关闭在线读取；缺省读取构建时注入的公开 Supabase 配置。 */
  readonly onlineConfig?: OnlineStatsConfig | null;
  readonly onlineFetcher?: typeof fetch;
}

const DashboardApp: React.FC<DashboardAppProps> = ({
  initialState, onlineConfig: providedOnlineConfig, onlineFetcher,
}) => {
  const [state, setState] = useState<DashboardState>(() => initialState ?? createEmptyDashboardState());
  const [onlineConfig] = useState<OnlineStatsConfig | null>(() => (
    providedOnlineConfig === undefined ? getOnlineStatsConfig() : providedOnlineConfig
  ));
  const [onlineStatus, setOnlineStatus] = useState<
    'loading' | 'ready' | 'error' | 'unavailable'
  >(() => (onlineConfig ? 'loading' : 'unavailable'));
  const [onlineError, setOnlineError] = useState<string | null>(null);
  const [onlineUpdatedAt, setOnlineUpdatedAt] = useState<string | null>(null);
  const [productReport, setProductReport] = useState<ProductAnalyticsReport | null>(null);
  const onlineRequestRef = useRef(0);
  const onlineAbortRef = useRef<AbortController | null>(null);
  const tocItems = useMemo(
    () => getDashboardTocItems(onlineConfig !== null),
    [onlineConfig],
  );

  const loadOnlineStats = useCallback(async () => {
    if (!onlineConfig) return;
    const requestId = ++onlineRequestRef.current;
    onlineAbortRef.current?.abort();
    const controller = new AbortController();
    onlineAbortRef.current = controller;
    setOnlineStatus('loading');
    setOnlineError(null);
    try {
      const data = await fetchOnlineDashboardData(onlineConfig, {
        signal: controller.signal,
        fetcher: onlineFetcher,
      });
      if (requestId !== onlineRequestRef.current || controller.signal.aborted) return;
      setState(previous => applyOnlineDashboardData(previous, data));
      setOnlineStatus('ready');
      setOnlineUpdatedAt(data.fetchedAt);
    } catch (error) {
      if (requestId !== onlineRequestRef.current || controller.signal.aborted) return;
      setOnlineStatus('error');
      setOnlineError(error instanceof Error ? error.message : '无法读取公开统计');
    }
  }, [onlineConfig, onlineFetcher]);

  useEffect(() => {
    if (!onlineConfig) return;
    void loadOnlineStats();
    const timer = window.setInterval(() => {
      void loadOnlineStats();
    }, DASHBOARD_REFRESH_INTERVAL_MS);
    return () => {
      window.clearInterval(timer);
      onlineRequestRef.current += 1;
      onlineAbortRef.current?.abort();
    };
  }, [loadOnlineStats, onlineConfig]);

  const onlineMessage = onlineStatus === 'loading'
    ? <LoadingTag />
    : onlineStatus === 'unavailable'
      ? copy.onlineUnavailable
      : onlineStatus === 'error'
        ? copy.onlineError(onlineError ?? '未知错误')
        : copy.onlineReady(formatBeijingDateTime(onlineUpdatedAt ?? new Date().toISOString()));
  const showInitialSkeleton = onlineStatus === 'loading'
    && state.siteSnapshots.length === 0
    && state.community === null;

  return (
    <div className="comic-dashboard" data-dashboard-app="">
      <div className="comic-backdrop" aria-hidden="true">
        <div className="comic-backdrop-tint comic-backdrop-tint--overview" />
        <div className="comic-backdrop-tint comic-backdrop-tint--site" />
        <div className="comic-backdrop-tint comic-backdrop-tint--product" />
        <div className="comic-backdrop-tint comic-backdrop-tint--community" />
      </div>
      <DashboardToc items={tocItems} />
      <main className="comic-shell">
        <header className="comic-hero">
          <div className="comic-hero-main">
            <div className="comic-hero-kicker">{copy.kicker}</div>
            <h1 className="comic-hero-title">{copy.title}</h1>
            <p className="comic-hero-copy">{copy.subtitle}</p>
          </div>
          <div className="comic-hero-meta">
            <p
              role={onlineStatus === 'error' ? 'alert' : 'status'}
              data-dashboard-online-status={onlineStatus}
              className={`comic-hero-status${onlineStatus === 'error' ? ' is-error' : ''}`}
            >
              {onlineMessage}
            </p>
          </div>
        </header>

        {onlineConfig && (
          <OverviewSection
            siteSnapshots={state.siteSnapshots}
            communityInsights={state.communityInsights}
            productReport={productReport}
          />
        )}

        {showInitialSkeleton ? (
          <SiteUsageSkeleton />
        ) : (
          <SiteUsageSection snapshots={state.siteSnapshots} insights={state.siteInsights} />
        )}

        {onlineConfig && (
          <ProductAnalyticsSection
            config={onlineConfig}
            siteInsights={state.siteInsights}
            onReport={setProductReport}
          />
        )}

        {showInitialSkeleton ? (
          <CommunityPracticeSkeleton />
        ) : state.community ? (
          <CommunitySection snapshot={state.community} insights={state.communityInsights} />
        ) : (
          <section aria-labelledby="developer-community-heading" className="comic-panel comic-panel--compact comic-panel--community">
            <div className="comic-panel-head">
              <h2 id="developer-community-heading" className="comic-panel-title">{copy.communityHeading}</h2>
              <span className="comic-tag">{copy.communityEmptyTitle}</span>
            </div>
            <p className="comic-copy">{copy.communityEmptyDescription}</p>
          </section>
        )}
      </main>
    </div>
  );
};

export default DashboardApp;
