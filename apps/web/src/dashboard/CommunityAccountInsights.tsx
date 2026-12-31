import React from 'react';
import { ComicBarChart } from './DashboardCharts.js';
import { MetricCard, MetricHelp } from './MetricHelp.js';
import { RetentionHeatmap } from './RetentionHeatmap.js';
import { EChart } from './EChart.js';
import { axisLabel, axisLine, chartColors, darkTooltip, splitLine } from './dashboardChartTheme.js';
import { communityInsightLabel as label, communityInsightsText as copy } from './communityInsightsCopy.js';
import type {
  CommunityCohortRow,
  CommunityDistribution,
  CommunityPracticeInsights,
} from './communityInsights.js';

const numberFormat = new Intl.NumberFormat('zh-CN');

const shortDate = (key: string) => {
  const pieces = key.split('-');
  return pieces.length === 3 ? `${Number(pieces[1])}/${Number(pieces[2])}` : key;
};

const DistributionBlock: React.FC<{
  readonly title: string;
  readonly metric: string;
  readonly data: CommunityDistribution | null;
}> = ({ title, metric, data }) => (
  <div className="comic-product-table">
    <h4><MetricHelp metric={metric}>{title}</MetricHelp></h4>
    {!data ? (
      <p>—</p>
    ) : (
      <ComicBarChart
        items={data.buckets.map(bucket => ({
          key: bucket.key,
          label: label(bucket.key),
          valueLabel: numberFormat.format(bucket.total),
          values: [{ value: bucket.total, tone: 'ink' as const }],
          ariaLabel: `${label(bucket.key)}：${bucket.total}`,
          tooltip: { title: label(bucket.key), lines: [`${copy.cohortSize} ${bucket.total}`] },
        }))}
        ariaLabel={title}
      />
    )}
  </div>
);

const CohortTable: React.FC<{
  readonly title: string;
  readonly metric: string;
  readonly weekTitle: string;
  readonly sizeTitle: string;
  readonly rows: readonly CommunityCohortRow[];
}> = ({ title, metric, weekTitle, sizeTitle, rows }) => (
  <RetentionHeatmap
    title={title}
    metric={metric}
    weekTitle={weekTitle}
    sizeTitle={sizeTitle}
    notMaturedLabel={copy.notMatured}
    rows={rows}
  />
);

export const CommunityInsights: React.FC<{
  readonly insights: CommunityPracticeInsights;
  readonly periodWeekStart?: string | null;
}> = ({ insights, periodWeekStart }) => {
  const weekKey = periodWeekStart && insights.weeks.some(week => week.key === periodWeekStart)
    ? periodWeekStart
    : insights.currentWeekStart;
  const current = insights.weeks.find(week => week.key === weekKey);
  const weekHint = weekKey === insights.currentWeekStart ? copy.currentWeekHint : copy.selectedWeekHint(weekKey);
  const trendWeeks = insights.weeks.slice(-12);
  const trendOption = {
    color: [chartColors.cyan],
    tooltip: {
      ...darkTooltip,
      trigger: 'axis',
      formatter: (params: unknown) => {
        const list = Array.isArray(params) ? params as { dataIndex?: number }[] : [];
        const index = typeof list[0]?.dataIndex === 'number' ? list[0].dataIndex : 0;
        const week = trendWeeks[index];
        if (!week) return '';
        return `<strong>${week.key}</strong><br/>${week.activeAccounts === undefined ? '—' : copy.trendValue(week.activeAccounts)}`;
      },
    },
    grid: { left: 36, right: 12, top: 18, bottom: 22 },
    xAxis: {
      type: 'category',
      boundaryGap: false,
      data: trendWeeks.map(week => shortDate(week.key)),
      axisLabel,
      axisLine,
      axisTick: { show: false },
    },
    yAxis: { type: 'value', minInterval: 1, axisLabel, splitLine },
    series: [{
      type: 'line',
      smooth: true,
      symbolSize: 5,
      lineStyle: { width: 2 },
      areaStyle: { opacity: 0.12 },
      data: trendWeeks.map(week => week.activeAccounts ?? null),
    }],
  };
  const supply = insights.supply.weeks.find(week => week.key === weekKey)
    ?? insights.supply.weeks.find(week => week.key === insights.currentWeekStart);
  const supplyFields = supply ? [
    ['communitySupplyNewScores', copy.supplyNewScores, supply.newScores],
    ['communitySupplyActiveCreators', copy.supplyActiveCreators, supply.activeCreators],
    ['communitySupplyNewCreators', copy.supplyNewCreators, supply.newCreators],
    ['communitySupplyPracticedScores', copy.supplyPracticedScores, supply.practicedScores],
    ['communitySupplyTotalScores', copy.supplyTotalScores, supply.totalScores],
  ] as const : [];
  const sortedWeeks = insights.weeks.slice().reverse();
  return (
    <div id="community-accounts" className="comic-product-group comic-community-insights">
      <div className="comic-subhead">
        <h3>{copy.heading}</h3>
        <span>{copy.period(insights.startDate, insights.endDate)}</span>
      </div>
      <dl className="comic-stats comic-product-stats">
        <MetricCard metric="communityWeeklyActive" className="comic-stat">
          <dt>{copy.weeklyActive}</dt>
          <dd>{current?.activeAccounts === undefined || current.activeAccounts === null
            ? '—' : numberFormat.format(current.activeAccounts)}</dd>
          <small>{weekHint}</small>
        </MetricCard>
        <MetricCard metric="communityWeeklyNew" className="comic-stat">
          <dt>{copy.weeklyNew}</dt>
          <dd>{current?.newAccounts === undefined || current.newAccounts === null
            ? '—' : numberFormat.format(current.newAccounts)}</dd>
        </MetricCard>
        <MetricCard metric="communityWeeklyReturning" className="comic-stat">
          <dt>{copy.weeklyReturning}</dt>
          <dd>{current?.returningAccounts === undefined || current.returningAccounts === null
            ? '—' : numberFormat.format(current.returningAccounts)}</dd>
        </MetricCard>
      </dl>
      <div className="comic-chart-block">
        <div className="comic-subhead">
          <h3><MetricHelp metric="communityTrendActive">{copy.trend}</MetricHelp></h3>
          <span>{insights.startDate} ~ {current?.weekEnd ?? insights.endDate}</span>
        </div>
        {trendWeeks.length === 0 ? <p>—</p> : (
          <EChart
            option={trendOption}
            height={180}
            ariaLabel={copy.trendAriaLabel}
            fallback={trendWeeks.map(week => `${week.key}：${week.activeAccounts === undefined ? '—' : copy.trendValue(week.activeAccounts)}`).join('；')}
          />
        )}
      </div>
      <details open id="community-practice-retention" className="comic-disclosure">
        <summary>{copy.practiceRetentionGroup}</summary>
        <div className="comic-disclosure-body">
          <div className="comic-product-columns">
            <DistributionBlock title={copy.activityDays} metric="communityActivityDays" data={insights.activity.sevenDays} />
            <DistributionBlock title={copy.streaks} metric="communityStreaks" data={insights.activity.streaks} />
          </div>
          <CohortTable
            title={copy.cohorts}
            metric="communityCohorts"
            weekTitle={copy.cohortWeek}
            sizeTitle={copy.cohortSize}
            rows={insights.cohorts}
          />
        </div>
      </details>
      <div id="community-supply" className="comic-supply-block">
      <div className="comic-subhead">
        <h3>{copy.supply}</h3>
        <span>{copy.supplyHint}</span>
      </div>
      <dl className="comic-stats comic-product-stats">
        {supplyFields.map(([metric, text, value]) => (
          <MetricCard key={text} metric={metric} className="comic-stat">
            <dt>{text}</dt>
            <dd>{value === null || value === undefined ? '—' : numberFormat.format(value)}</dd>
          </MetricCard>
        ))}
      </dl>
      </div>
      <details open id="community-supply-detail" className="comic-disclosure">
        <summary>{copy.supplyDetailGroup}</summary>
        <div className="comic-disclosure-body">
      {sortedWeeks.length > 0 && (
        <div className="comic-product-table comic-cohort-wrap">
          <table aria-label={copy.supply} className="comic-cohort-table">
            <thead>
              <tr>
                <th scope="col">周</th>
                <th scope="col"><MetricHelp metric="communitySupplyNewScores">{copy.supplyNewScores}</MetricHelp></th>
                <th scope="col"><MetricHelp metric="communitySupplyActiveCreators">{copy.supplyActiveCreators}</MetricHelp></th>
                <th scope="col"><MetricHelp metric="communitySupplyNewCreators">{copy.supplyNewCreators}</MetricHelp></th>
                <th scope="col"><MetricHelp metric="communitySupplyPracticedScores">{copy.supplyPracticedScores}</MetricHelp></th>
              </tr>
            </thead>
            <tbody>
              {sortedWeeks.slice(0, 4).map(week => {
                const row = insights.supply.weeks.find(item => item.key === week.key);
                const display = (value: number | null | undefined) => (
                  value === null || value === undefined ? '—' : numberFormat.format(value)
                );
                return (
                  <tr key={week.key}>
                    <th scope="row">{week.key}</th>
                    <td>{display(row?.newScores)}</td>
                    <td>{display(row?.activeCreators)}</td>
                    <td>{display(row?.newCreators)}</td>
                    <td>{display(row?.practicedScores)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
          <CohortTable
            title={copy.creatorCohorts}
            metric="communityCreatorCohorts"
            weekTitle={copy.creatorCohortWeek}
            sizeTitle={copy.creatorCohortSize}
            rows={insights.supply.creatorCohorts}
          />
        </div>
      </details>
    </div>
  );
};
