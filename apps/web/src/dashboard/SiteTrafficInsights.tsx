import React from 'react';
import { ComicHorizontalBarChart, ComicPieChart } from './DashboardCharts.js';
import type { ComicBarItem, ComicPieItem } from './DashboardCharts.js';
import { MetricCard, MetricHelp } from './MetricHelp.js';
import { EChart } from './EChart.js';
import { axisLabel, axisLine, chartColors, darkTooltip, splitLine } from './dashboardChartTheme.js';
import { formatSharePercent } from './dashboardShare.js';
import { siteInsightLabel as label, siteInsightsText as copy } from './siteInsightsCopy.js';
import type { SiteInsightRow, SiteUsageInsights } from './siteInsights.js';

const numberFormat = new Intl.NumberFormat('zh-CN');

function formatDuration(seconds: number): string {
  const rounded = Math.max(0, Math.round(seconds));
  if (rounded < 60) return `${rounded} 秒`;
  const minutes = Math.floor(rounded / 60);
  const rest = rounded % 60;
  return rest ? `${minutes} 分 ${rest} 秒` : `${minutes} 分`;
}

function formatVital(metric: string, value: number): string {
  if (metric === 'CLS') return value.toFixed(3);
  return `${Math.round(value)} ms`;
}

function shortDate(dateKey: string): string {
  const pieces = dateKey.split('-');
  return pieces.length === 3 ? `${Number(pieces[1])}/${Number(pieces[2])}` : dateKey;
}

const Breakdown: React.FC<{
  readonly title: string;
  readonly metric: string;
  readonly chart: 'bar' | 'pie';
  readonly rows: readonly SiteInsightRow[] | null | undefined;
  readonly denominator: number;
  readonly sampleText: string;
}> = ({ title, metric, chart, rows, denominator, sampleText }) => {
  const chartItems = (rows ?? []).map(row => {
    const countText = numberFormat.format(row.total);
    const shareText = formatSharePercent(row.total, denominator);
    const rowLabel = label(row.key);
    const share = denominator > 0 ? Math.min(100, (100 * row.total) / denominator) : 0;
    return {
      key: row.key,
      label: rowLabel,
      valueLabel: copy.chartValue(countText, shareText),
      share,
      ariaLabel: copy.chartRowAria(rowLabel, countText, shareText, sampleText),
      tooltip: {
        title: rowLabel,
        lines: [
          copy.chartCount(countText),
          copy.chartShare(shareText),
          copy.chartSample(sampleText),
        ],
      },
    };
  });
  const barItems: readonly ComicBarItem[] = chartItems.map(item => ({
    key: item.key,
    label: item.label,
    valueLabel: item.valueLabel,
    values: [{ value: item.share, tone: 'ink' }],
    ariaLabel: item.ariaLabel,
    tooltip: item.tooltip,
  }));
  const pieItems: readonly ComicPieItem[] = chartItems.map(item => ({
    key: item.key,
    label: item.label,
    valueLabel: item.valueLabel,
    share: item.share,
    ariaLabel: item.ariaLabel,
    tooltip: item.tooltip,
  }));
  return (
    <div className={`comic-product-table comic-site-breakdown comic-site-breakdown--${chart}`}>
      <h4>
        <MetricHelp metric={metric} sampleText={sampleText}>{title}</MetricHelp>
      </h4>
      {!rows?.length ? <p>—</p> : chart === 'bar' ? (
        <ComicHorizontalBarChart items={barItems} ariaLabel={copy.chartAria(title, sampleText)} axisMax={100} />
      ) : (
        <ComicPieChart items={pieItems} ariaLabel={copy.chartAria(title, sampleText)} />
      )}
    </div>
  );
};

export const SiteTrafficInsights: React.FC<{ readonly insights: SiteUsageInsights }> = ({ insights }) => {
  const { summary } = insights;
  const bounceText = summary.visits === 0
    ? '—'
    : summary.bounceRate
      ? `${((100 * summary.bounceRate.bounces) / summary.bounceRate.visits).toFixed(1)}%（${summary.bounceRate.bounces}/${summary.bounceRate.visits}）`
      : '—';
  const durationText = summary.visits === 0
    ? '—'
    : summary.averageDurationSeconds === null
      ? '—'
      : formatDuration(summary.averageDurationSeconds);
  const trendOption = {
    color: [chartColors.mint, chartColors.violet],
    tooltip: { ...darkTooltip, trigger: 'axis' },
    legend: {
      top: 0,
      right: 0,
      itemWidth: 10,
      itemHeight: 6,
      textStyle: { color: chartColors.textSoft, fontSize: 11 },
      data: [copy.pageviews, copy.visits],
    },
    grid: { left: 34, right: 10, top: 26, bottom: 22 },
    xAxis: {
      type: 'category',
      boundaryGap: false,
      data: insights.days.map(day => shortDate(day.date)),
      axisLabel,
      axisLine,
      axisTick: { show: false },
    },
    yAxis: {
      type: 'value',
      minInterval: 1,
      axisLabel,
      splitLine,
    },
    series: [
      {
        name: copy.pageviews,
        type: 'line',
        smooth: true,
        symbolSize: 5,
        lineStyle: { width: 2 },
        data: insights.days.map(day => day.pageviews),
      },
      {
        name: copy.visits,
        type: 'line',
        smooth: true,
        symbolSize: 5,
        lineStyle: { width: 2 },
        data: insights.days.map(day => day.visits),
      },
    ],
  };

  const visitSampleText = copy.sampleVisits(summary.visits);
  const pageviewSampleText = copy.samplePageviews(summary.pageviews);
  return (
    <div id="site-traffic" className="comic-product-group comic-site-insights" data-site-insights="">
      <div className="comic-subhead">
        <h3>{copy.heading}</h3>
        <span>{copy.period(insights.startDate, insights.endDate)}</span>
      </div>
      <dl className="comic-stats comic-product-stats">
        <MetricCard metric="sitePageviews" className="comic-stat">
          <dt>{copy.pageviews}</dt>
          <dd>{numberFormat.format(summary.pageviews)}</dd>
        </MetricCard>
        <MetricCard metric="siteVisits" className="comic-stat">
          <dt>{copy.visits}</dt>
          <dd>{numberFormat.format(summary.visits)}</dd>
        </MetricCard>
        <MetricCard metric="siteBounceRate" className="comic-stat">
          <dt>{copy.bounceRate}</dt>
          <dd>{bounceText}</dd>
          <small>{copy.bounceHint}</small>
        </MetricCard>
        <MetricCard metric="siteAverageDuration" className="comic-stat">
          <dt>{copy.averageDuration}</dt>
          <dd>{durationText}</dd>
          <small>{copy.durationHint}</small>
        </MetricCard>
      </dl>

      <div className="comic-site-pair comic-product-group">
        <Breakdown title={copy.pages} metric="siteDimensionPages" chart="bar" rows={summary.pages} denominator={summary.pageviews} sampleText={pageviewSampleText} />
        <div className="comic-product-table comic-chart-card">
          <div className="comic-subhead">
            <h3><MetricHelp metric="siteTrend">{copy.trendTitle}</MetricHelp></h3>
            <span>{insights.startDate} 至 {insights.endDate}</span>
          </div>
          {insights.days.length === 0 ? <p>—</p> : (
            <EChart
              option={trendOption}
              height={176}
              ariaLabel={copy.trendAriaLabel}
              fallback={insights.days.map(day => `${day.date}：${copy.pageviews} ${day.pageviews}，${copy.visits} ${day.visits}`).join('；')}
            />
          )}
        </div>
      </div>

      <details open id="site-breakdowns" className="comic-disclosure">
        <summary>{copy.moreBreakdowns}</summary>
        <div className="comic-disclosure-body">
          <div className="comic-product-columns comic-site-charts comic-site-charts--utm">
            <Breakdown title={copy.utmSources} metric="siteDimensionUtmSources" chart="bar" rows={summary.utmSources} denominator={summary.visits} sampleText={visitSampleText} />
            <Breakdown title={copy.utmMediums} metric="siteDimensionUtmMediums" chart="bar" rows={summary.utmMediums} denominator={summary.visits} sampleText={visitSampleText} />
            <Breakdown title={copy.utmCampaigns} metric="siteDimensionUtmCampaigns" chart="bar" rows={summary.utmCampaigns} denominator={summary.visits} sampleText={visitSampleText} />
          </div>

          <div className="comic-product-columns comic-site-charts">
            <Breakdown title={copy.browsers} metric="siteDimensionBrowsers" chart="pie" rows={summary.browsers} denominator={summary.visits} sampleText={visitSampleText} />
            <Breakdown title={copy.os} metric="siteDimensionOs" chart="pie" rows={summary.os} denominator={summary.visits} sampleText={visitSampleText} />
            <Breakdown title={copy.screens} metric="siteDimensionScreens" chart="pie" rows={summary.screens} denominator={summary.visits} sampleText={visitSampleText} />
            <Breakdown title={copy.languages} metric="siteDimensionLanguages" chart="pie" rows={summary.languages} denominator={summary.visits} sampleText={visitSampleText} />
          </div>
        </div>
      </details>

      <div id="site-vitals" className="comic-product-group">
        <h3><MetricHelp metric="siteVitals">{copy.vitalsTitle}</MetricHelp></h3>
        <dl className="comic-stats comic-product-stats" aria-label={copy.vitalsAriaLabel}>
          {['LCP', 'INP', 'CLS', 'FCP', 'TTFB'].map(metric => {
            const vital = insights.vitals[metric];
            return (
              <MetricCard
                key={metric}
                metric={`siteVital${metric}`}
                className="comic-stat"
              >
                <dt>{metric}</dt>
                <dd>{!vital || vital.samples === 0
                  ? copy.vitalEmpty
                  : vital.p75 === null
                    ? '—'
                    : formatVital(metric, vital.p75)}</dd>
                {vital && vital.samples > 0 && <small>{copy.vitalSample(vital.samples)}</small>}
              </MetricCard>
            );
          })}
        </dl>
      </div>
    </div>
  );
};
