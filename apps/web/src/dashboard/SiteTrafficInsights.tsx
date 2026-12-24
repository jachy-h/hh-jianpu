import React from 'react';
import { formatWeekdayLabel } from '../practiceReport/dates.js';
import { ComicBarChart, ComicHorizontalBarChart, ComicPieChart } from './DashboardCharts.js';
import type { ComicBarItem, ComicPieItem } from './DashboardCharts.js';
import { MetricCard, MetricHelp } from './MetricHelp.js';
import { remainingSamples } from './dashboardShortfall.js';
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
  readonly shortfall?: number | null;
}> = ({ title, metric, chart, rows, denominator, sampleText, shortfall }) => {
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
        <MetricHelp metric={metric} sampleText={sampleText} shortfall={rows === null ? shortfall : undefined}>{title}</MetricHelp>
      </h4>
      {rows === null ? (
        <p><MetricHelp metric={metric} sampleText={sampleText} shortfall={shortfall}>{copy.insufficient}</MetricHelp></p>
      ) : !rows?.length ? <p>—</p> : chart === 'bar' ? (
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
      : copy.insufficient;
  const bounceShortfall = summary.visits > 0 && summary.visits < 20
    ? remainingSamples(summary.visits)
    : undefined;
  const durationText = summary.visits === 0
    ? '—'
    : summary.averageDurationSeconds === null
      ? copy.insufficient
      : formatDuration(summary.averageDurationSeconds);
  const durationShortfall = summary.visits > 0 && summary.averageDurationSeconds === null
    ? remainingSamples(summary.visits)
    : undefined;
  const trendItems = insights.days.map(day => ({
    key: day.date,
    label: shortDate(day.date),
    values: [
      { value: day.pageviews, tone: 'ink' as const },
      { value: day.visits, tone: 'gold' as const },
    ],
    ariaLabel: `${day.date}：浏览量 ${day.pageviews}，访问次数 ${day.visits}`,
    tooltip: {
      title: `${day.date} ${formatWeekdayLabel(day.date)}`,
      lines: [
        `${copy.pageviews} ${day.pageviews}`,
        `${copy.visits} ${day.visits}`,
        `${copy.visitors} ${day.visitors}`,
      ],
    },
  }));

  const visitSampleText = copy.sampleVisits(summary.visits);
  const pageviewSampleText = copy.samplePageviews(summary.pageviews);
  return (
    <div className="comic-product-group comic-site-insights" data-site-insights="">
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
        <MetricCard metric="siteBounceRate" className="comic-stat" shortfall={bounceShortfall}>
          <dt>{copy.bounceRate}</dt>
          <dd>{bounceText}</dd>
          <small>{copy.bounceHint}</small>
        </MetricCard>
        <MetricCard metric="siteAverageDuration" className="comic-stat" shortfall={durationShortfall}>
          <dt>{copy.averageDuration}</dt>
          <dd>{durationText}</dd>
          <small>{copy.durationHint}</small>
        </MetricCard>
      </dl>

      <div className="comic-product-group">
        <h3><MetricHelp metric="siteTrend">{copy.trendTitle}</MetricHelp></h3>
        <ComicBarChart items={trendItems} ariaLabel={copy.trendAriaLabel} />
      </div>

      <div className="comic-product-columns comic-site-charts comic-site-charts--overview comic-product-group">
        <Breakdown title={copy.pages} metric="siteDimensionPages" chart="bar" rows={summary.pages} denominator={summary.pageviews} sampleText={pageviewSampleText} shortfall={summary.shortfalls?.pages} />
        <Breakdown title={copy.sources} metric="siteDimensionSources" chart="pie" rows={summary.sources} denominator={summary.visits} sampleText={visitSampleText} shortfall={summary.shortfalls?.sources} />
      </div>

      <div className="comic-product-columns comic-site-charts comic-site-charts--utm comic-product-group">
        <Breakdown title={copy.utmSources} metric="siteDimensionUtmSources" chart="bar" rows={summary.utmSources} denominator={summary.visits} sampleText={visitSampleText} shortfall={summary.shortfalls?.utmSources} />
        <Breakdown title={copy.utmMediums} metric="siteDimensionUtmMediums" chart="bar" rows={summary.utmMediums} denominator={summary.visits} sampleText={visitSampleText} shortfall={summary.shortfalls?.utmMediums} />
        <Breakdown title={copy.utmCampaigns} metric="siteDimensionUtmCampaigns" chart="bar" rows={summary.utmCampaigns} denominator={summary.visits} sampleText={visitSampleText} shortfall={summary.shortfalls?.utmCampaigns} />
      </div>

      <div className="comic-product-columns comic-site-charts comic-product-group">
        <Breakdown title={copy.devices} metric="siteDimensionDevices" chart="pie" rows={summary.devices} denominator={summary.visits} sampleText={visitSampleText} shortfall={summary.shortfalls?.devices} />
        <Breakdown title={copy.browsers} metric="siteDimensionBrowsers" chart="pie" rows={summary.browsers} denominator={summary.visits} sampleText={visitSampleText} shortfall={summary.shortfalls?.browsers} />
        <Breakdown title={copy.os} metric="siteDimensionOs" chart="pie" rows={summary.os} denominator={summary.visits} sampleText={visitSampleText} shortfall={summary.shortfalls?.os} />
        <Breakdown title={copy.screens} metric="siteDimensionScreens" chart="pie" rows={summary.screens} denominator={summary.visits} sampleText={visitSampleText} shortfall={summary.shortfalls?.screens} />
        <Breakdown title={copy.languages} metric="siteDimensionLanguages" chart="pie" rows={summary.languages} denominator={summary.visits} sampleText={visitSampleText} shortfall={summary.shortfalls?.languages} />
      </div>

      <div className="comic-product-group">
        <h3><MetricHelp metric="siteVitals">{copy.vitalsTitle}</MetricHelp></h3>
        <dl className="comic-stats comic-product-stats" aria-label={copy.vitalsAriaLabel}>
          {['LCP', 'INP', 'CLS', 'FCP', 'TTFB'].map(metric => {
            const vital = insights.vitals[metric];
            return (
              <MetricCard
                key={metric}
                metric={`siteVital${metric}`}
                className="comic-stat"
                shortfall={vital && vital.samples > 0 && vital.p75 === null
                  ? remainingSamples(vital.samples)
                  : undefined}
              >
                <dt>{metric}</dt>
                <dd>{!vital || vital.samples === 0
                  ? copy.vitalEmpty
                  : vital.p75 === null
                    ? copy.insufficient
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
