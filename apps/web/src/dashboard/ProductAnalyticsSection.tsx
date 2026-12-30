import { Accordion, AccordionItem } from '../components/ui/Accordion';
import { LoadingTag } from './DashboardSkeletons.js';
import { Button } from '../components/ui/shadcn';
import React, { useEffect, useState } from 'react';
import { MetricCard, MetricHelp } from './MetricHelp.js';
import { remainingSamples } from './dashboardShortfall.js';
import { productAnalyticsLabel as label, productDashboardText as copy } from './productAnalyticsCopy';
import {
  PUBLIC_PRODUCT_ANALYTICS_REPORT_RPC,
  readProductAnalyticsReport,
  type ProductAnalyticsReport,
  type ProductBreakdownRow,
  type ProductRate,
} from './productAnalyticsReport';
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
  readonly shortfall?: number | null;
  readonly rowShortfalls?: Readonly<Record<string, number>> | null;
}> = ({ title, metric, rows, funnel, shortfall, rowShortfalls }) => {
  const showCompleted = rows?.some(row => row.completed !== undefined);
  const showCoverage = rows?.some(row => row.coverage !== undefined);
  return (
    <div className="comic-product-table">
      <h4>
        <MetricHelp metric={metric} shortfall={rows === null ? shortfall : undefined}>{title}</MetricHelp>
      </h4>
      {!rows?.length ? <p>{rows === null ? (
        <MetricHelp metric={metric} shortfall={shortfall}>{copy.insufficient}</MetricHelp>
      ) : '—'}</p> : (
        <table aria-label={title}>
          <thead>
            <tr>
              <th scope="col">
                <MetricHelp metric={metric} shortfall={rows === null ? shortfall : undefined}>{title}</MetricHelp>
              </th>
              <th scope="col"><MetricHelp metric="productTableTotal">{copy.total}</MetricHelp></th>
              {funnel && <th scope="col"><MetricHelp metric="productTableEntered">{copy.entered}</MetricHelp></th>}
              {showCompleted && <th scope="col"><MetricHelp metric="productTableCompleted">{copy.completed}</MetricHelp></th>}
              {showCoverage && <th scope="col"><MetricHelp metric="productFeatureCoverage">{copy.coverage}</MetricHelp></th>}
            </tr>
          </thead>
          <tbody>
            {rows.map(row => (
              <tr key={row.key}>
                <th scope="row">{label(row.key)}</th>
                <td>{row.total === undefined ? (
                  <MetricHelp metric={metric} shortfall={rowShortfalls?.[row.key]}>{copy.insufficient}</MetricHelp>
                ) : numberFormat.format(row.total)}</td>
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

const SOURCE_ORDER = ['search', 'share', 'external', 'direct'] as const;

const SOURCE_METRIC_KEYS: Readonly<Record<string, string>> = {
  search: 'productSourceSearch',
  share: 'productSourceShare',
  external: 'productSourceExternal',
  direct: 'productSourceDirect',
};
const TASK_METRIC_KEYS: Readonly<Record<string, string>> = {
  play: 'productTaskPlay',
  save: 'productTaskSave',
  recognition: 'productTaskRecognition',
  export: 'productTaskExport',
};

const SourceSummary: React.FC<{
  readonly rows?: readonly ProductBreakdownRow[] | null;
  readonly shortfall?: number | null;
}> = ({ rows, shortfall }) => {
  if (rows === null) return (
    <p className="comic-product-meta">
      <MetricHelp metric="productSourceSummary" shortfall={shortfall}>{copy.insufficient}</MetricHelp>
    </p>
  );
  if (!rows?.length) return <p className="comic-product-meta">—</p>;
  const byKey = new Map(rows.map(row => [row.key, row]));
  const ordered = [
    ...SOURCE_ORDER.map(key => byKey.get(key) ?? { key, total: 0 }),
    ...rows.filter(row => !(SOURCE_ORDER as readonly string[]).includes(row.key)),
  ];
  const total = rows.reduce((sum, row) => sum + (row.total ?? 0), 0);
  return (
    <dl className="comic-stats comic-product-stats comic-product-source">
      {ordered.map(row => (
        <MetricCard
          key={row.key}
          metric={SOURCE_METRIC_KEYS[row.key] ?? 'productSourceSummary'}
          className="comic-stat"
        >
          <dt>{label(row.key)}</dt>
          <dd>{numberFormat.format(row.total ?? 0)}</dd>
          <small>{total > 0 ? copy.sourceShare(rate(row.total ?? 0, total)) : '—'}</small>
        </MetricCard>
      ))}
    </dl>
  );
};

export const ProductReport: React.FC<{ readonly report: ProductAnalyticsReport }> = ({ report }) => {
  const shortfalls = report.shortfalls;
  const earlyActive = !report.hasFullWindow && report.earlyActive && Number.isFinite(report.earlyActive.current)
    ? report.earlyActive
    : null;
  const earlyActivation = report.earlyActivation;
  const earlyActivationReady = Boolean(!report.hasActivationWindow && earlyActivation && earlyActivation.total >= 20);
  const earlyActivationShortfall = earlyActivation && earlyActivation.total > 0 && earlyActivation.total < 20
    ? remainingSamples(earlyActivation.total)
    : undefined;
  const activationShortfall = report.hasActivationWindow
    ? (report.activation ? undefined : shortfalls?.activation)
    : earlyActivationShortfall;
  const activationText = report.hasActivationWindow
    ? report.activation ? rateWithSample(report.activation) : copy.insufficient
    : earlyActivationReady && earlyActivation
      ? rateWithSample(earlyActivation)
      : earlyActivation && earlyActivation.total > 0
        ? copy.insufficient
        : '—';
  const retentionText = report.retention ? rateWithSample(report.retention) : copy.insufficient;
  return (
  <>
    {report.startDate ? <p className="comic-product-meta">{copy.firstObserved(report.startDate)}</p> : <p>{copy.empty}</p>}
    {report.startDate && (
      <>
        <dl className="comic-stats comic-product-stats">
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
          <MetricCard metric="productActivation" className="comic-stat" shortfall={activationShortfall}>
            <dt>{copy.activation}</dt>
            <dd>{activationText}</dd>
            {earlyActivationReady && <small>{copy.earlyActivationHint}</small>}
            {report.previous?.activation && report.previous.activation.total > 0 && <small>{copy.previous(rateWithSample(report.previous.activation))}</small>}
          </MetricCard>
          <MetricCard
            metric="productRetention"
            className="comic-stat"
            shortfall={!report.retention ? shortfalls?.retention : undefined}
          >
            <dt>{copy.retention}</dt>
            <dd>{retentionText}</dd>
            {report.previous?.retention && report.previous.retention.total > 0 && <small>{copy.previous(rateWithSample(report.previous.retention))}</small>}
          </MetricCard>
          <MetricCard metric="productReturning" className="comic-stat">
            <dt>{copy.returning}</dt>
            <dd>{numberFormat.format(report.active.returning)}</dd>
          </MetricCard>
        </dl>
        <div className="comic-product-group">
          <h3>
            <MetricHelp
              metric="productSourceSummary"
              shortfall={report.acquisition.source === null ? shortfalls?.acquisition?.source : undefined}
            >
              {copy.sourceSummary}
            </MetricHelp>
          </h3>
          <SourceSummary
            rows={report.acquisition.source}
            shortfall={shortfalls?.acquisition?.source}
          />
        </div>
        <div className="comic-product-group">
          <h3>{copy.acquisition}</h3>
          <div className="comic-product-columns">
            <ProductRows
              title={copy.source}
              metric="productDimensionSource"
              rows={report.acquisition.source}
              shortfall={shortfalls?.acquisition?.source}
              funnel
            />
            <ProductRows
              title={copy.entry}
              metric="productDimensionEntry"
              rows={report.acquisition.entry}
              shortfall={shortfalls?.acquisition?.entry}
              funnel
            />
            <ProductRows
              title={copy.device}
              metric="productDimensionDevice"
              rows={report.acquisition.device}
              shortfall={shortfalls?.acquisition?.device}
              funnel
            />
          </div>
        </div>
        <div className="comic-product-group">
          <h3>{copy.tasks}</h3>
          <Accordion type="multiple" className="comic-product-columns">
            {report.tasks.map(task => {
              const prior = report.previous?.tasks.find(row => row.key === task.key);
              const taskMetric = TASK_METRIC_KEYS[task.key];
              const taskShortfall = task.total && task.completed !== undefined
                ? undefined
                : shortfalls?.tasks?.[task.key];
              return (
                <AccordionItem key={task.key} value={task.key} className="comic-product-task"
                  title={<span className="sr-only">{label(task.key)}</span>}
                  action={
                    <div className="comic-task-label">
                      {taskMetric
                        ? <MetricHelp metric={taskMetric} shortfall={taskShortfall}>{label(task.key)}</MetricHelp>
                        : label(task.key)}
                      {' '}
                      <span>{task.total && task.completed !== undefined
                        ? rateWithSample({ total: task.total, completed: task.completed })
                        : taskMetric
                          ? <MetricHelp metric={taskMetric} shortfall={taskShortfall}>{copy.insufficient}</MetricHelp>
                          : copy.insufficient}</span>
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
                        title={copy.device}
                        metric="productDimensionDevice"
                        rows={report.taskDevices[task.key]}
                        shortfall={shortfalls?.taskDevices?.[task.key]}
                      />
                      <ProductRows
                        title={copy.failureReasons}
                        metric="productDimensionFailure"
                        rows={report.reasons[task.key]}
                        shortfall={shortfalls?.reasons?.[task.key]}
                      />
                      {task.key === 'recognition' && Object.entries(report.durations).map(([key, rows]) => (
                        <ProductRows
                          key={key}
                          title={`${copy.durations} · ${label(key)}`}
                          metric="productDimensionDuration"
                          rows={rows}
                          shortfall={shortfalls?.durations?.[key]}
                        />
                      ))}
                    </>
                  )}
                </AccordionItem>
              );
            })}
          </Accordion>
        </div>
        <div className="comic-product-columns comic-product-group">
          <ProductRows
            title={copy.features}
            metric="productFeatures"
            rows={report.features.map(row => ({
              key: row.key,
              total: row.total,
              coverage: row.total === undefined ? undefined : rate(row.total, report.active.current),
            }))}
            rowShortfalls={shortfalls?.features}
          />
          <ProductRows
            title={copy.firstTask}
            metric="productFirstTask"
            rows={report.firstTasks}
            shortfall={shortfalls?.firstTasks}
          />
          <ProductRows
            title={copy.weeks}
            metric="productRetentionWeeks"
            rows={report.retentionWeeks}
            rowShortfalls={shortfalls?.retentionWeeks}
          />
        </div>
      </>
    )}
  </>
  );
};

export const ProductAnalyticsSection: React.FC<{ readonly config: OnlineStatsConfig }> = ({ config }) => {
  const [status, setStatus] = useState<Status>('loading');
  const [report, setReport] = useState<ProductAnalyticsReport | null>(null);
  const [expanded, setExpanded] = useState(false);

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
    <section aria-labelledby="product-analytics-heading" className="comic-panel comic-panel--compact">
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
        {report && <ProductReport report={report} />}
      </div>
    </section>
  );
};
