import React from 'react';
import { formatWeekdayLabel } from '../practiceReport/dates.js';
import { ComicBarChart } from './DashboardCharts.js';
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
  readonly rows: readonly SiteInsightRow[] | null | undefined;
}> = ({ title, rows }) => (
  <div className="comic-product-table">
    <h4>{title}</h4>
    {rows === null ? <p>{copy.insufficient}</p> : !rows?.length ? <p>—</p> : (
      <table aria-label={title}>
        <thead>
          <tr>
            <th scope="col">{copy.dimension}</th>
            <th scope="col">{copy.count}</th>
          </tr>
        </thead>
        <tbody>
          {rows.map(row => (
            <tr key={row.key}>
              <th scope="row">{label(row.key)}</th>
              <td>{numberFormat.format(row.total)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    )}
  </div>
);

export const SiteTrafficInsights: React.FC<{ readonly insights: SiteUsageInsights }> = ({ insights }) => {
  const { summary } = insights;
  const bounceText = summary.visits === 0
    ? '—'
    : summary.bounceRate
      ? `${((100 * summary.bounceRate.bounces) / summary.bounceRate.visits).toFixed(1)}%（${summary.bounceRate.bounces}/${summary.bounceRate.visits}）`
      : copy.insufficient;
  const durationText = summary.visits === 0
    ? '—'
    : summary.averageDurationSeconds === null
      ? copy.insufficient
      : formatDuration(summary.averageDurationSeconds);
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

  return (
    <div className="comic-product-group comic-site-insights" data-site-insights="">
      <div className="comic-subhead">
        <h3>{copy.heading}</h3>
        <span>{copy.period(insights.startDate, insights.endDate)}</span>
      </div>
      <dl className="comic-stats comic-product-stats">
        <div className="comic-stat">
          <dt>{copy.pageviews}</dt>
          <dd>{numberFormat.format(summary.pageviews)}</dd>
        </div>
        <div className="comic-stat">
          <dt>{copy.visits}</dt>
          <dd>{numberFormat.format(summary.visits)}</dd>
        </div>
        <div className="comic-stat">
          <dt>{copy.bounceRate}</dt>
          <dd>{bounceText}</dd>
          <small>{copy.bounceHint}</small>
        </div>
        <div className="comic-stat">
          <dt>{copy.averageDuration}</dt>
          <dd>{durationText}</dd>
          <small>{copy.durationHint}</small>
        </div>
      </dl>

      <div className="comic-product-group">
        <h3>{copy.trendTitle}</h3>
        <ComicBarChart items={trendItems} ariaLabel={copy.trendAriaLabel} />
      </div>

      <div className="comic-product-columns comic-product-group">
        <Breakdown title={copy.pages} rows={summary.pages} />
        <Breakdown title={copy.sources} rows={summary.sources} />
        <Breakdown title={copy.utmSources} rows={summary.utmSources} />
        <Breakdown title={copy.utmMediums} rows={summary.utmMediums} />
        <Breakdown title={copy.utmCampaigns} rows={summary.utmCampaigns} />
      </div>

      <div className="comic-product-columns comic-product-group">
        <Breakdown title={copy.devices} rows={summary.devices} />
        <Breakdown title={copy.browsers} rows={summary.browsers} />
        <Breakdown title={copy.os} rows={summary.os} />
        <Breakdown title={copy.screens} rows={summary.screens} />
        <Breakdown title={copy.languages} rows={summary.languages} />
      </div>

      <div className="comic-product-group">
        <h3>{copy.vitalsTitle}</h3>
        <dl className="comic-stats comic-product-stats" aria-label={copy.vitalsAriaLabel}>
          {['LCP', 'INP', 'CLS', 'FCP', 'TTFB'].map(metric => {
            const vital = insights.vitals[metric];
            return (
              <div key={metric} className="comic-stat">
                <dt>{metric}</dt>
                <dd>{!vital || vital.samples === 0
                  ? copy.vitalEmpty
                  : vital.p75 === null
                    ? copy.insufficient
                    : formatVital(metric, vital.p75)}</dd>
                {vital && vital.samples > 0 && <small>{copy.vitalSample(vital.samples)}</small>}
              </div>
            );
          })}
        </dl>
      </div>
    </div>
  );
};
