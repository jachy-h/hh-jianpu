import { Accordion, AccordionItem } from '../components/ui/Accordion';
import { LoadingTag } from './DashboardSkeletons.js';
import { Button } from '../components/ui/shadcn';
import React, { useEffect, useState } from 'react';
import { MetricCard, MetricHelp } from './MetricHelp.js';
import {
  productAnalyticsLabel as label,
  productPracticeMinutesLabel,
  productDashboardText as copy,
} from './productAnalyticsCopy';
import { ComicBarChart } from './DashboardCharts.js';
import { EChart } from './EChart.js';
import { RetentionHeatmap } from './RetentionHeatmap.js';
import { axisLabel, axisLine, chartColors, darkTooltip, splitLine } from './dashboardChartTheme.js';
import {
  PUBLIC_PRODUCT_ANALYTICS_REPORT_RPC,
  readProductAnalyticsReport,
  type ProductAnalyticsReport,
  type ProductBreakdownRow,
  type ProductCohortRow,
  type ProductDistribution,
  type ProductRate,
} from './productAnalyticsReport';
import type { SiteInsightRow, SiteUsageInsights } from './siteInsights.js';
import { DASHBOARD_REFRESH_INTERVAL_MS, fetchPublicRpc, type OnlineStatsConfig } from './onlineStats';

type Status = 'loading' | 'error' | 'ready';

const numberFormat = new Intl.NumberFormat('zh-CN');
const dateFormat = new Intl.DateTimeFormat('zh-CN', { timeZone: 'Asia/Shanghai', dateStyle: 'medium', timeStyle: 'short' });
const rate = (part: number, total: number) => total > 0 ? `${(100 * part / total).toFixed(1)}%` : '—';
const rateWithSample = (value: ProductRate) => (
  value.total > 0 ? `${rate(value.completed, value.total)}（${value.completed}/${value.total}）` : '—'
);

const ProductRows: React.FC<{
  readonly title: string;
  readonly metric: string;
  readonly rows?: readonly ProductBreakdownRow[] | null;
  readonly funnel?: boolean;
  readonly labelFn?: (key: string) => string;
  readonly showShare?: boolean;
}> = ({ title, metric, rows, funnel, labelFn = label, showShare }) => {
  const showCompleted = rows?.some(row => row.completed !== undefined);
  const showCoverage = rows?.some(row => row.coverage !== undefined);
  return (
    <div className="comic-product-table">
      <h4>
        <MetricHelp metric={metric}>{title}</MetricHelp>
      </h4>
      {!rows?.length ? <p>—</p> : (
        <table aria-label={title}>
          <thead>
            <tr>
              <th scope="col">
                <MetricHelp metric={metric}>{title}</MetricHelp>
              </th>
              <th scope="col"><MetricHelp metric="productTableTotal">{copy.total}</MetricHelp></th>
              {showShare && <th scope="col">{copy.shareColumn}</th>}
              {funnel && <th scope="col"><MetricHelp metric="productTableEntered">{copy.entered}</MetricHelp></th>}
              {showCompleted && <th scope="col"><MetricHelp metric="productTableCompleted">{copy.completed}</MetricHelp></th>}
              {showCoverage && <th scope="col"><MetricHelp metric="productFeatureCoverage">{copy.coverage}</MetricHelp></th>}
            </tr>
          </thead>
          <tbody>
            {rows.map(row => (
              <tr key={row.key}>
                <th scope="row">{labelFn(row.key)}</th>
                <td>{row.total === undefined ? '—' : numberFormat.format(row.total)}</td>
                {showShare && <td>{row.share ?? '—'}</td>}
                {funnel && <td>{row.entered ?? '—'}</td>}
                {showCompleted && (
                  <td>{row.completed === undefined || row.total === undefined ? '—' : rateWithSample({ total: row.total, completed: row.completed })}</td>
                )}
                {showCoverage && <td>{row.coverage ?? '—'}</td>}
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  );
};

function sourceLabel(key: string): string {
  if (key === 'share') return '外部分享';
  if (key === 'external') return '其他外部来源';
  if (key === 'direct') return '直接或未知';
  if (key === 'search') return '搜索';
  return label(key);
}

const TASK_METRIC_KEYS: Readonly<Record<string, string>> = {
  play: 'productTaskPlay',
  save: 'productTaskSave',
  recognition: 'productTaskRecognition',
  export: 'productTaskExport',
  share: 'productTaskShare',
};

const barItemsForDistribution = (
  data: ProductDistribution,
  labelFn: (key: string) => string,
) => data.buckets.map(bucket => ({
  key: bucket.key,
  label: labelFn(bucket.key),
  valueLabel: numberFormat.format(bucket.total),
  values: [{ value: bucket.total, tone: 'ink' as const }],
  ariaLabel: `${labelFn(bucket.key)}：${bucket.total}`,
  tooltip: {
    title: labelFn(bucket.key),
    lines: [`${copy.total} ${numberFormat.format(bucket.total)}`, `${copy.distributionTotal(data.total)}`],
  },
}));

const DistributionBlock: React.FC<{
  readonly title: string;
  readonly metric: string;
  readonly data: ProductDistribution | null | undefined;
  readonly labelFn?: (key: string) => string;
}> = ({ title, metric, data, labelFn = label }) => (
  <div className="comic-product-table">
    <h4><MetricHelp metric={metric}>{title}</MetricHelp></h4>
    {!data ? (
      <p>—</p>
    ) : (
      <>
        <ComicBarChart
          items={barItemsForDistribution(data, labelFn)}
          ariaLabel={title}
        />
        <p className="comic-hint">{copy.distributionTotal(data.total)}</p>
      </>
    )}
  </div>
);

const UnifiedDimensionTable: React.FC<{
  readonly title: string;
  readonly siteMetric: string;
  readonly productMetric: string;
  readonly siteRows: readonly SiteInsightRow[] | null | undefined;
  readonly siteDenominator: number;
  readonly productRows: readonly ProductBreakdownRow[] | null | undefined;
  readonly labelFn?: (key: string) => string;
  readonly order?: readonly string[];
}> = ({ title, siteMetric, productMetric, siteRows, siteDenominator, productRows, labelFn = label, order = [] }) => {
  const siteMap = new Map((siteRows ?? []).map(row => [row.key, row]));
  const productMap = new Map((productRows ?? []).map(row => [row.key, row]));
  const keys: string[] = [];
  const addKey = (key: string) => { if (!keys.includes(key)) keys.push(key); };
  for (const key of order) {
    if (siteMap.has(key) || productMap.has(key)) addKey(key);
  }
  for (const row of siteRows ?? []) addKey(row.key);
  for (const row of productRows ?? []) addKey(row.key);
  const siteAvailable = siteRows !== null && siteRows !== undefined;
  const productAvailable = productRows !== null && productRows !== undefined;
  const seriesNames = {
    site: '站点访问', product: '产品到访', entered: copy.entered, completed: copy.acquisitionCompleted,
  };
  const option = {
    color: [chartColors.mint, chartColors.violet, chartColors.violetSoft, chartColors.amber],
    tooltip: {
      ...darkTooltip,
      trigger: 'axis',
      axisPointer: { type: 'shadow' },
      formatter: (params: unknown) => {
        const list = Array.isArray(params) ? params as { dataIndex?: number }[] : [];
        const index = typeof list[0]?.dataIndex === 'number' ? list[0].dataIndex : 0;
        const key = keys[index];
        if (!key) return '';
        const site = siteMap.get(key);
        const product = productMap.get(key);
        const lines = [`<strong>${labelFn(key)}</strong>`];
        lines.push(siteAvailable
          ? `${seriesNames.site}（实时 7 日）：${numberFormat.format(site?.total ?? 0)}${site && siteDenominator > 0 ? `（${rate(site.total, siteDenominator)}）` : ''}`
          : `${seriesNames.site}（实时 7 日）：—`);
        lines.push(productAvailable
          ? `${seriesNames.product}（结算 7 日）：${numberFormat.format(product?.total ?? 0)}`
          : `${seriesNames.product}（结算 7 日）：—`);
        lines.push(productAvailable
          ? `${seriesNames.entered}：${numberFormat.format(product?.entered ?? 0)}`
          : `${seriesNames.entered}：—`);
        lines.push(productAvailable && product?.completed !== undefined && product.total !== undefined
          ? `${seriesNames.completed}：${numberFormat.format(product.completed)}（${rate(product.completed, product.total)}）`
          : `${seriesNames.completed}：—`);
        return lines.join('<br/>');
      },
    },
    legend: {
      top: 0,
      right: 0,
      itemWidth: 10,
      itemHeight: 6,
      textStyle: { color: chartColors.textSoft, fontSize: 11 },
      data: [seriesNames.site, seriesNames.completed, copy.stackUnfinished, copy.stackVisitedOnly],
    },
    grid: { left: 74, right: 18, top: 28, bottom: 18, containLabel: false },
    xAxis: {
      type: 'value',
      minInterval: 1,
      axisLabel,
      splitLine,
    },
    yAxis: {
      type: 'category',
      inverse: true,
      data: keys.map(labelFn),
      axisLabel,
      axisLine,
      axisTick: { show: false },
    },
    series: [
      {
        name: seriesNames.site,
        type: 'bar',
        barMaxWidth: 9,
        data: keys.map(key => (siteAvailable ? (siteMap.get(key)?.total ?? 0) : null)),
      },
      {
        name: seriesNames.completed,
        type: 'bar',
        stack: 'productFunnel',
        barMaxWidth: 9,
        data: keys.map(key => {
          if (!productAvailable) return null;
          const product = productMap.get(key);
          return product?.total === undefined ? null : Math.max(0, product.completed ?? 0);
        }),
      },
      {
        name: copy.stackUnfinished,
        type: 'bar',
        stack: 'productFunnel',
        barMaxWidth: 9,
        data: keys.map(key => {
          if (!productAvailable) return null;
          const product = productMap.get(key);
          return product?.total === undefined ? null : Math.max(0, (product.entered ?? 0) - (product.completed ?? 0));
        }),
      },
      {
        name: copy.stackVisitedOnly,
        type: 'bar',
        stack: 'productFunnel',
        barMaxWidth: 9,
        data: keys.map(key => {
          if (!productAvailable) return null;
          const product = productMap.get(key);
          return product?.total === undefined ? null : Math.max(0, product.total - (product.entered ?? 0));
        }),
      },
    ],
  };
  return (
    <div className="comic-product-table comic-chart-card">
      <h4><MetricHelp metric={productMetric}>{title}</MetricHelp></h4>
      {keys.length === 0 ? <p>—</p> : (
        <EChart
          option={option}
          height={Math.max(150, Math.min(300, keys.length * 44 + 72))}
          ariaLabel={`${title}站点与产品对比图`}
          fallback={(
            <table aria-label={title} className="comic-cohort-table comic-unified-table">
              <thead>
                <tr>
                  <th scope="col">{copy.dimensionColumn}</th>
                  <th scope="col"><MetricHelp metric={siteMetric}>{copy.siteColumn}</MetricHelp></th>
                  <th scope="col">{copy.shareColumn}</th>
                  <th scope="col"><MetricHelp metric={productMetric}>{copy.productColumn}</MetricHelp></th>
                  <th scope="col"><MetricHelp metric="productTableEntered">{copy.entered}</MetricHelp></th>
                  <th scope="col"><MetricHelp metric="productTableCompleted">{copy.acquisitionCompleted}</MetricHelp></th>
                </tr>
              </thead>
              <tbody>
                {keys.map(key => {
                  const site = siteMap.get(key);
                  const product = productMap.get(key);
                  return (
                    <tr key={key}>
                      <th scope="row">{labelFn(key)}</th>
                      <td>{!siteAvailable ? '—' : numberFormat.format(site?.total ?? 0)}</td>
                      <td>{!siteAvailable || !site || siteDenominator <= 0 ? '—' : rate(site.total, siteDenominator)}</td>
                      <td>{!productAvailable ? '—' : numberFormat.format(product?.total ?? 0)}</td>
                      <td>{!productAvailable ? '—' : numberFormat.format(product?.entered ?? 0)}</td>
                      <td>{!productAvailable ? '—' : product?.completed === undefined || product.total === undefined
                        ? '—' : rateWithSample({ total: product.total, completed: product.completed })}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        />
      )}
      <p className="comic-hint">{copy.unifiedHint}</p>
    </div>
  );
};

const EntryChart: React.FC<{
  readonly rows: readonly ProductBreakdownRow[] | null | undefined;
}> = ({ rows }) => {
  const data = rows ?? [];
  const available = rows !== null && rows !== undefined;
  const option = {
    color: [chartColors.violet, chartColors.violetSoft, chartColors.amber],
    tooltip: {
      ...darkTooltip,
      trigger: 'axis',
      axisPointer: { type: 'shadow' },
      formatter: (params: unknown) => {
        const list = Array.isArray(params) ? params as { dataIndex?: number }[] : [];
        const point = data[typeof list[0]?.dataIndex === 'number' ? list[0].dataIndex : 0];
        if (!point) return '';
        return [
          `<strong>${label(point.key)}</strong>`,
          `${copy.acquisitionTotal}：${numberFormat.format(point.total ?? 0)}`,
          `${copy.entered}：${numberFormat.format(point.entered ?? 0)}`,
          `${copy.acquisitionCompleted}：${point.completed === undefined || point.total === undefined
            ? '—' : rateWithSample({ total: point.total, completed: point.completed })}`,
        ].join('<br/>');
      },
    },
    legend: {
      top: 0,
      right: 0,
      itemWidth: 10,
      itemHeight: 6,
      textStyle: { color: chartColors.textSoft, fontSize: 11 },
      data: [copy.acquisitionCompleted, copy.stackUnfinished, copy.stackVisitedOnly],
    },
    grid: { left: 76, right: 18, top: 28, bottom: 18 },
    xAxis: { type: 'value', minInterval: 1, axisLabel, splitLine },
    yAxis: {
      type: 'category',
      inverse: true,
      data: data.map(row => label(row.key)),
      axisLabel,
      axisLine,
      axisTick: { show: false },
    },
    series: [
      {
        name: copy.acquisitionCompleted,
        type: 'bar',
        stack: 'entryFunnel',
        barMaxWidth: 18,
        data: data.map(row => Math.max(0, row.completed ?? 0)),
      },
      {
        name: copy.stackUnfinished,
        type: 'bar',
        stack: 'entryFunnel',
        barMaxWidth: 18,
        data: data.map(row => Math.max(0, (row.entered ?? 0) - (row.completed ?? 0))),
      },
      {
        name: copy.stackVisitedOnly,
        type: 'bar',
        stack: 'entryFunnel',
        barMaxWidth: 18,
        data: data.map(row => Math.max(0, (row.total ?? 0) - (row.entered ?? 0))),
      },
    ],
  };
  return (
    <div className="comic-product-table comic-chart-card comic-chart-card--wide">
      <h4><MetricHelp metric="productDimensionEntry">{copy.entry}</MetricHelp></h4>
      {!available || data.length === 0 ? <p>—</p> : (
        <EChart
          option={option}
          height={150}
          ariaLabel={`${copy.entry}到访承接图`}
          fallback={(
            <table aria-label={copy.entry} className="comic-cohort-table">
              <thead>
                <tr>
                  <th scope="col">{copy.entry}</th>
                  <th scope="col"><MetricHelp metric="productTableTotal">{copy.acquisitionTotal}</MetricHelp></th>
                  <th scope="col"><MetricHelp metric="productTableEntered">{copy.entered}</MetricHelp></th>
                  <th scope="col"><MetricHelp metric="productTableCompleted">{copy.acquisitionCompleted}</MetricHelp></th>
                </tr>
              </thead>
              <tbody>
                {data.map(row => (
                  <tr key={row.key}>
                    <th scope="row">{label(row.key)}</th>
                    <td>{numberFormat.format(row.total ?? 0)}</td>
                    <td>{row.entered ?? '—'}</td>
                    <td>{row.completed === undefined || row.total === undefined
                      ? '—' : rateWithSample({ total: row.total, completed: row.completed })}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        />
      )}
    </div>
  );
};

const CohortTable: React.FC<{
  readonly title: string;
  readonly metric: string;
  readonly rows: readonly ProductCohortRow[];
}> = ({ title, metric, rows }) => (
  <RetentionHeatmap
    title={title}
    metric={metric}
    weekTitle={copy.cohortWeek}
    sizeTitle={copy.cohortSize}
    notMaturedLabel={copy.cohortNotMatured}
    rows={rows}
  />
);

const PracticeFunnel: React.FC<{ readonly data: ProductDistribution | null | undefined }> = ({ data }) => {
  const counts = new Map((data?.buckets ?? []).map(bucket => [bucket.key, bucket.total]));
  const stages = Array.from({ length: 7 }, (_, index) => index + 1).map(day => ({
    name: `≥${day} 天`,
    value: Array.from({ length: 7 }, (_, offset) => offset + 1)
      .filter(item => item >= day)
      .reduce((sum, item) => sum + (counts.get(String(item)) ?? 0), 0),
  })).filter(stage => stage.value > 0);
  const option = {
    color: [chartColors.mint, chartColors.cyan, chartColors.violet, chartColors.violetSoft, chartColors.amber],
    tooltip: {
      ...darkTooltip,
      trigger: 'item',
      formatter: (params: unknown) => {
        const item = params as { name?: string; value?: number };
        return `${item.name ?? ''}：${numberFormat.format(item.value ?? 0)} 个浏览器`;
      },
    },
    series: [{
      type: 'funnel',
      left: '8%',
      right: '8%',
      top: 8,
      bottom: 8,
      minSize: '18%',
      maxSize: '94%',
      sort: 'descending',
      gap: 2,
      label: {
        show: true,
        position: 'inside',
        color: '#f8fafc',
        fontSize: 11,
        formatter: (params: unknown) => {
          const item = params as { name?: string; value?: number };
          return `${item.name ?? ''} ${numberFormat.format(item.value ?? 0)}`;
        },
      },
      itemStyle: { borderColor: '#111827', borderWidth: 1 },
      data: stages,
    }],
  };
  return (
    <div className="comic-product-table comic-chart-card">
      <h4><MetricHelp metric="productPracticeDays">{copy.practiceFunnel}</MetricHelp></h4>
      {stages.length === 0 ? <p>—</p> : (
        <EChart
          option={option}
          height={196}
          ariaLabel={copy.practiceFunnel}
          fallback={stages.map(stage => `${stage.name}：${stage.value} 个浏览器`).join('；')}
        />
      )}
    </div>
  );
};

const ProductTrend: React.FC<{ readonly history: NonNullable<ProductAnalyticsReport['history']> }> = ({ history }) => {
  const points = history.filter(point => point.active).map(point => ({
    ...point,
    active: point.active as NonNullable<typeof point.active>,
  }));
  const sampled = points.length <= 13
    ? points
    : Array.from({ length: 13 }, (_, index) => points[points.length - 13 + index]).filter(Boolean);
  const items = sampled.map(point => {
    const dateLabel = point.endDate.slice(5).replace('-', '/');
    const retention = point.retention && point.retention.total > 0
      ? rate(point.retention.completed, point.retention.total) : '—';
    const activation = point.activation && point.activation.total > 0
      ? rate(point.activation.completed, point.activation.total) : '—';
    return {
      key: point.endDate,
      label: dateLabel,
      values: [
        { value: point.active.current, tone: 'ink' as const },
        { value: point.active.returning, tone: 'gold' as const },
      ],
      ariaLabel: `${point.endDate}：有效使用 ${point.active.current}，回访 ${point.active.returning}`,
      tooltip: {
        title: point.endDate,
        lines: [
          copy.trendTooltipActive(point.active.current),
          copy.trendTooltipReturning(point.active.returning),
          copy.trendTooltipRetention(retention),
          copy.trendTooltipActivation(activation),
        ],
      },
    };
  });
  const trendOption = {
    color: [chartColors.mint, chartColors.violet],
    tooltip: {
      ...darkTooltip,
      trigger: 'axis',
      formatter: (params: unknown) => {
        const list = Array.isArray(params) ? params as { dataIndex?: number }[] : [];
        const index = typeof list[0]?.dataIndex === 'number' ? list[0].dataIndex : 0;
        const point = sampled[index];
        if (!point) return '';
        const retention = point.retention && point.retention.total > 0
          ? rate(point.retention.completed, point.retention.total) : '—';
        const activation = point.activation && point.activation.total > 0
          ? rate(point.activation.completed, point.activation.total) : '—';
        return [
          `<strong>${point.endDate}</strong>`,
          copy.trendTooltipActive(point.active.current),
          copy.trendTooltipReturning(point.active.returning),
          copy.trendTooltipRetention(retention),
          copy.trendTooltipActivation(activation),
        ].join('<br/>');
      },
    },
    legend: {
      top: 0,
      right: 0,
      itemWidth: 10,
      itemHeight: 6,
      textStyle: { color: chartColors.textSoft, fontSize: 11 },
    },
    grid: { left: 36, right: 12, top: 26, bottom: 22 },
    xAxis: {
      type: 'category',
      boundaryGap: false,
      data: sampled.map(point => point.endDate.slice(5).replace('-', '/')),
      axisLabel,
      axisLine,
      axisTick: { show: false },
    },
    yAxis: { type: 'value', minInterval: 1, axisLabel, splitLine },
    series: [
      {
        name: copy.trendLegendActive,
        type: 'line',
        smooth: true,
        symbolSize: 5,
        lineStyle: { width: 2 },
        data: sampled.map(point => point.active.current),
      },
      {
        name: copy.trendLegendReturning,
        type: 'line',
        smooth: true,
        symbolSize: 5,
        lineStyle: { width: 2 },
        data: sampled.map(point => point.active.returning),
      },
    ],
  };
  return (
    <div id="product-trend" className="comic-product-group">
      <h3><MetricHelp metric="productTrend">{copy.trend}</MetricHelp></h3>
      {items.length === 0 ? <p>—</p> : (
        <>
          <EChart
            option={trendOption}
            height={190}
            ariaLabel={copy.trendAriaLabel}
            fallback={sampled.map(point => `${point.endDate}：有效使用 ${point.active.current}，回访 ${point.active.returning}`).join('；')}
          />
          <p className="comic-hint">{copy.trendHint}</p>
        </>
      )}
    </div>
  );
};

const PracticeInsights: React.FC<{ readonly practice: ProductAnalyticsReport['practice'] }> = ({ practice }) => {
  if (!practice) return null;
  return (
    <div className="comic-product-group">
      <h3><MetricHelp metric="productPracticeActive">{copy.practice}</MetricHelp></h3>
      <dl className="comic-stats comic-product-stats">
        <MetricCard metric="productPracticeActive" className="comic-stat">
          <dt>{copy.practiceActive}</dt>
          <dd>{practice.active === null || practice.active === undefined
            ? '—' : numberFormat.format(practice.active)}</dd>
        </MetricCard>
      </dl>
      <div className="comic-product-columns">
        <PracticeFunnel data={practice.sevenDays} />
        <DistributionBlock title={copy.practiceSevenDays} metric="productPracticeDays" data={practice.sevenDays} />
        <DistributionBlock title={copy.practiceTwentyEightDays} metric="productPracticeDays" data={practice.twentyEightDays} />
        <DistributionBlock title={copy.practiceStreaks} metric="productPracticeStreaks" data={practice.streaks} />
        <DistributionBlock title={copy.practiceMinutes} metric="productPracticeMinutes" data={practice.minutes} labelFn={productPracticeMinutesLabel} />
      </div>
    </div>
  );
};

const ProductGrowthAndRetention: React.FC<{ readonly report: ProductAnalyticsReport }> = ({ report }) => {
  const hasGrowth = Object.prototype.hasOwnProperty.call(report, 'growth');
  const hasActivity = Object.prototype.hasOwnProperty.call(report, 'activity');
  const hasCohorts = Object.prototype.hasOwnProperty.call(report, 'cohorts');
  const hasFirstValue = Object.prototype.hasOwnProperty.call(report, 'firstValue');
  const growth = report.growth;
  return (
    <details open id="product-retention" className="comic-disclosure">
      <summary>{copy.growthRetentionGroup}</summary>
      <div className="comic-disclosure-body">
        {hasGrowth && (
          <div id="product-growth" className="comic-product-group">
            <h3><MetricHelp metric="productGrowthNew">{copy.growth}</MetricHelp></h3>
            {!growth ? <p>—</p> : (
              <dl className="comic-stats comic-product-stats">
                {([
                  ['productGrowthNew', copy.growthNew, growth.new],
                  ['productGrowthRetained', copy.growthRetained, growth.retained],
                  ['productGrowthResurrected', copy.growthResurrected, growth.resurrected],
                  ['productGrowthChurned', copy.growthChurned, growth.churned],
                ] as const).map(([metric, text, value]) => (
                  <MetricCard key={metric} metric={metric} className="comic-stat">
                    <dt>{text}</dt>
                    <dd>{numberFormat.format(value)}</dd>
                  </MetricCard>
                ))}
                <MetricCard metric="productGrowthQuickRatio" className="comic-stat">
                  <dt>{copy.quickRatio}</dt>
                  <dd>{growth.quickRatio === null ? '—' : numberFormat.format(growth.quickRatio)}</dd>
                  <small>{copy.quickRatioHint}</small>
                </MetricCard>
              </dl>
            )}
          </div>
        )}
        {hasActivity && (
          <div className="comic-product-group">
            <h3><MetricHelp metric="productActivitySeven">{copy.activity}</MetricHelp></h3>
            <div className="comic-product-columns">
              <DistributionBlock title={copy.activitySeven} metric="productActivitySeven" data={report.activity?.sevenDays} />
              <DistributionBlock title={copy.activityTwentyEight} metric="productActivityTwentyEight" data={report.activity?.twentyEightDays} />
            </div>
          </div>
        )}
        {hasCohorts && (
          <CohortTable title={copy.cohorts} metric="productCohorts" rows={report.cohorts ?? []} />
        )}
        {hasFirstValue && (
          <div className="comic-product-table">
            <h4><MetricHelp metric="productFirstValue">{copy.firstValue}</MetricHelp></h4>
            {report.firstValue ? (
              <>
                <ComicBarChart
                  items={barItemsForDistribution(report.firstValue, label)}
                  ariaLabel={copy.firstValue}
                />
                <p className="comic-hint">{copy.distributionTotal(report.firstValue.total)}</p>
              </>
            ) : <p>—</p>}
          </div>
        )}
      </div>
    </details>
  );
};

export const ProductReport: React.FC<{
  readonly report: ProductAnalyticsReport;
  readonly siteInsights?: SiteUsageInsights | null;
}> = ({ report, siteInsights }) => {
  const earlyActive = !report.hasFullWindow && report.earlyActive && Number.isFinite(report.earlyActive.current)
    ? report.earlyActive
    : null;
  const earlyActivation = report.earlyActivation;
  const earlyActivationReady = Boolean(!report.hasActivationWindow && earlyActivation && earlyActivation.total > 0);
  const activationText = report.hasActivationWindow
    ? report.activation ? rateWithSample(report.activation) : '—'
    : earlyActivationReady && earlyActivation
      ? rateWithSample(earlyActivation)
      : '—';
  const retentionText = report.retention ? rateWithSample(report.retention) : '—';
  const hasHistory = Array.isArray(report.history) && report.history.length > 0;
  const hasGrowthRetention = ['growth', 'activity', 'cohorts', 'firstValue']
    .some(key => Object.prototype.hasOwnProperty.call(report, key));
  const hasPractice = Object.prototype.hasOwnProperty.call(report, 'practice');
  const hasFeatureUsage = Array.isArray(report.featureUsage);
  const sourceOrder = ['search', 'share', 'external', 'direct', 'unknown'] as const;
  const deviceOrder = ['mobile', 'desktop', 'tablet', 'unknown'] as const;
  const siteSummary = siteInsights?.summary;
  const siteVisits = siteSummary?.visits ?? 0;
  return (
  <>
    {report.startDate ? <p className="comic-product-meta">{copy.firstObserved(report.startDate)}</p> : <p>{copy.empty}</p>}
    {report.startDate && (
      <>
        <dl id="product-overview" className="comic-stats comic-product-stats">
          <MetricCard metric="productActive" className="comic-stat">
            <dt>{copy.active}</dt>
            <dd>{numberFormat.format(earlyActive ? earlyActive.current : report.active.current)}</dd>
            {earlyActive && <small>{copy.earlyActiveHint}</small>}
            {report.hasPriorWindow && <small>{copy.previous(numberFormat.format(report.active.previous))}</small>}
          </MetricCard>
          <MetricCard metric="productRetentionRate" className="comic-stat">
            <dt>{copy.retentionRate}</dt>
            <dd>{report.active.current > 0
              ? rateWithSample({ total: report.active.current, completed: report.active.returning })
              : '—'}</dd>
            <small>{copy.retentionRateHint}</small>
          </MetricCard>
          <MetricCard metric="productActivation" className="comic-stat">
            <dt>{copy.activation}</dt>
            <dd>{activationText}</dd>
            {earlyActivationReady && <small>{copy.earlyActivationHint}</small>}
            {report.previous?.activation && report.previous.activation.total > 0 && <small>{copy.previous(rateWithSample(report.previous.activation))}</small>}
          </MetricCard>
          <MetricCard metric="productRetention" className="comic-stat">
            <dt>{copy.retention}</dt>
            <dd>{retentionText}</dd>
            {report.previous?.retention && report.previous.retention.total > 0 && <small>{copy.previous(rateWithSample(report.previous.retention))}</small>}
          </MetricCard>
          <MetricCard metric="productReturning" className="comic-stat">
            <dt>{copy.returning}</dt>
            <dd>{numberFormat.format(report.active.returning)}</dd>
          </MetricCard>
        </dl>
        {hasHistory && <ProductTrend history={report.history ?? []} />}
        <div id="product-acquisition" className="comic-product-group">
          <h3>{copy.acquisition}</h3>
          <div className="comic-unified-charts">
            <EntryChart rows={report.acquisition.entry} />
            <UnifiedDimensionTable
              title={copy.sourceSummary}
              siteMetric="siteDimensionSources"
              productMetric="productDimensionSource"
              siteRows={siteSummary?.sources}
              siteDenominator={siteVisits}
              productRows={report.acquisition.source}
              labelFn={sourceLabel}
              order={sourceOrder}
            />
            <UnifiedDimensionTable
              title={copy.firstSourceSummary}
              siteMetric="siteDimensionFirstSources"
              productMetric="productDimensionFirstSource"
              siteRows={siteSummary?.firstSources}
              siteDenominator={siteVisits}
              productRows={report.firstSources}
              labelFn={sourceLabel}
              order={sourceOrder}
            />
            <UnifiedDimensionTable
              title={copy.versions}
              siteMetric="siteDimensionVersions"
              productMetric="productDimensionVersion"
              siteRows={siteSummary?.versions}
              siteDenominator={siteVisits}
              productRows={report.versions}
              labelFn={label}
            />
            <UnifiedDimensionTable
              title={copy.unifiedDevice}
              siteMetric="siteDimensionDevices"
              productMetric="productDimensionDevice"
              siteRows={siteSummary?.devices}
              siteDenominator={siteVisits}
              productRows={report.acquisition.device}
              labelFn={label}
              order={deviceOrder}
            />
          </div>
        </div>
        <div id="product-tasks" className="comic-product-group">
          <h3>{copy.tasks}</h3>
          <Accordion type="multiple" className="comic-product-columns">
            {report.tasks.map(task => {
              const prior = report.previous?.tasks.find(row => row.key === task.key);
              const taskMetric = TASK_METRIC_KEYS[task.key];
              return (
                <AccordionItem key={task.key} value={task.key} className="comic-product-task"
                  title={<span className="sr-only">{label(task.key)}</span>}
                  action={
                    <div className="comic-task-label">
                      {taskMetric
                        ? <MetricHelp metric={taskMetric}>{label(task.key)}</MetricHelp>
                        : label(task.key)}
                      {' '}
                      <span>{task.total && task.completed !== undefined
                        ? rateWithSample({ total: task.total, completed: task.completed })
                        : '—'}</span>
                    </div>
                  }
                >
                  {task.total && (
                    <>
                      <dl>
                        <div><dt><MetricHelp metric="productTaskFailed">{copy.failed}</MetricHelp></dt><dd>{task.failed}</dd></div>
                        <div><dt><MetricHelp metric="productTaskCancelled">{copy.cancelled}</MetricHelp></dt><dd>{task.cancelled}</dd></div>
                        <div><dt><MetricHelp metric="productTaskMissing">{copy.missing}</MetricHelp></dt><dd>{task.missing}</dd></div>
                        {task.key === 'recognition' && <div><dt><MetricHelp metric="productTaskApplied">{copy.applied}</MetricHelp></dt><dd>{task.applied}</dd></div>}
                        {task.key === 'export' && <div><dt><MetricHelp metric="productTaskPrintOpened">{copy.prints}</MetricHelp></dt><dd>{task.print_opened}</dd></div>}
                      </dl>
                      {prior?.total && prior?.completed !== undefined &&
                        <p>{copy.previous(rateWithSample({ total: prior.total, completed: prior.completed }))}</p>}
                      <ProductRows
                        title={copy.taskDevice}
                        metric="productDimensionDevice"
                        rows={report.taskDevices[task.key]}
                      />
                      <ProductRows
                        title={copy.failureReasons}
                        metric="productDimensionFailure"
                        rows={report.reasons[task.key]}
                      />
                      {task.key === 'recognition' && Object.entries(report.durations).map(([key, rows]) => (
                        <ProductRows
                          key={key}
                          title={`${copy.durations} · ${label(key)}`}
                          metric="productDimensionDuration"
                          rows={rows}
                        />
                      ))}
                    </>
                  )}
                </AccordionItem>
              );
            })}
          </Accordion>
        </div>
        <details open id="product-reuse" className="comic-disclosure">
          <summary>{copy.moreFeatures}</summary>
          <div className="comic-disclosure-body comic-product-columns">
            <ProductRows
              title={copy.features}
              metric="productFeatures"
              rows={report.features.map(row => ({
                key: row.key,
                total: row.total,
                coverage: row.total === undefined ? undefined : rate(row.total, report.active.current),
              }))}
            />
            <ProductRows
              title={copy.firstTask}
              metric="productFirstTask"
              rows={report.firstTasks}
            />
            {hasFeatureUsage && (
              <ProductRows
                title={copy.featureUsage}
                metric="productFeatureUsage"
                rows={(report.featureUsage ?? []).map(row => ({
                  ...row,
                  coverage: row.total === undefined ? undefined : rate(row.total, report.active.current),
                }))}
              />
            )}
          </div>
        </details>
        {hasGrowthRetention && <ProductGrowthAndRetention report={report} />}
        {hasPractice && (
          <details open id="product-practice" className="comic-disclosure">
            <summary>{copy.practiceGroup}</summary>
            <div className="comic-disclosure-body">
              <PracticeInsights practice={report.practice} />
            </div>
          </details>
        )}
      </>
    )}
  </>
  );
};

export const ProductAnalyticsSection: React.FC<{
  readonly config: OnlineStatsConfig;
  readonly siteInsights?: SiteUsageInsights | null;
  readonly onReport?: (report: ProductAnalyticsReport | null) => void;
}> = ({ config, siteInsights, onReport }) => {
  const [status, setStatus] = useState<Status>('loading');
  const [report, setReport] = useState<ProductAnalyticsReport | null>(null);
  const [expanded, setExpanded] = useState(true);

  useEffect(() => {
    onReport?.(report);
  }, [onReport, report]);

  useEffect(() => {
    let disposed = false;
    let request = 0;
    let controller: AbortController | undefined;
    const load = async () => {
      const id = ++request;
      controller?.abort();
      const active = new AbortController();
      controller = active;
      const deadline = window.setTimeout(() => active.abort(), 15_000);
      try {
        const payload = await fetchPublicRpc(
          config,
          PUBLIC_PRODUCT_ANALYTICS_REPORT_RPC,
          active.signal,
          fetch,
        );
        if (disposed || id !== request) return;
        setReport(readProductAnalyticsReport(payload));
        setStatus('ready');
      } catch {
        if (!disposed && id === request) setStatus('error');
      } finally {
        window.clearTimeout(deadline);
      }
    };
    void load();
    const timer = window.setInterval(() => { void load(); }, DASHBOARD_REFRESH_INTERVAL_MS);
    return () => {
      disposed = true;
      controller?.abort();
      window.clearInterval(timer);
    };
  }, [config]);

  const message = status === 'loading' ? <LoadingTag />
    : status === 'error' ? report ? copy.stale : copy.failure
      : !report ? copy.empty
        : Date.now() - Date.parse(report.generatedAt) > 2 * 60 * 60 * 1000 ? copy.stale : null;

  return (
    <section aria-labelledby="product-analytics-heading" className="comic-panel comic-panel--compact comic-panel--product">
      <div className="comic-panel-head comic-product-panel-head">
        <h2 id="product-analytics-heading" className="comic-panel-title">
          <Button variant="unstyled"
            type="button"
            className="comic-panel-toggle"
            aria-expanded={expanded}
            aria-controls="product-analytics-body"
            onClick={() => setExpanded(previous => !previous)}
          >
            <span className="comic-panel-toggle-mark" aria-hidden="true">{expanded ? '▾' : '▸'}</span>
            {copy.title}
          </Button>
        </h2>
        <p className="comic-panel-meta comic-product-notice">
          <span className="comic-tag comic-tag--debug">{copy.debugging}</span>
          {report && (
            <span>{copy.latest(report.endDate, dateFormat.format(new Date(report.generatedAt)))}</span>
          )}
        </p>
      </div>
      <div id="product-analytics-body" hidden={!expanded}>
        {message && <p role="status" className="comic-copy">{message}</p>}
        {report && <ProductReport report={report} siteInsights={siteInsights} />}
      </div>
    </section>
  );
};
