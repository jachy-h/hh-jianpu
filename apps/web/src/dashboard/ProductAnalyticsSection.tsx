import React, { useEffect, useState } from 'react';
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
const rateWithSample = (value: ProductRate) => `${rate(value.completed, value.total)}（${value.completed}/${value.total}）`;

const ProductRows: React.FC<{
  readonly title: string;
  readonly rows?: readonly ProductBreakdownRow[] | null;
  readonly funnel?: boolean;
}> = ({ title, rows, funnel }) => {
  const showCompleted = rows?.some(row => row.completed !== undefined);
  const showCoverage = rows?.some(row => row.coverage !== undefined);
  return (
    <div className="comic-product-table">
      <h4>{title}</h4>
      {!rows?.length ? <p>{rows === null ? copy.insufficient : '—'}</p> : (
        <table aria-label={title}>
          <thead>
            <tr>
              <th scope="col">{title}</th>
              <th scope="col">{copy.total}</th>
              {funnel && <th scope="col">{copy.entered}</th>}
              {showCompleted && <th scope="col">{copy.completed}</th>}
              {showCoverage && <th scope="col">{copy.coverage}</th>}
            </tr>
          </thead>
          <tbody>
            {rows.map(row => (
              <tr key={row.key}>
                <th scope="row">{label(row.key)}</th>
                <td>{row.total === undefined ? copy.insufficient : numberFormat.format(row.total)}</td>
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

const SourceSummary: React.FC<{ readonly rows?: readonly ProductBreakdownRow[] | null }> = ({ rows }) => {
  if (rows === null) return <p className="comic-product-meta">{copy.insufficient}</p>;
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
        <div key={row.key} className="comic-stat">
          <dt>{label(row.key)}</dt>
          <dd>{numberFormat.format(row.total ?? 0)}</dd>
          <small>{total > 0 ? copy.sourceShare(rate(row.total ?? 0, total)) : '—'}</small>
        </div>
      ))}
    </dl>
  );
};

export const ProductReport: React.FC<{ readonly report: ProductAnalyticsReport }> = ({ report }) => (
  <>
    {report.startDate ? <p className="comic-product-meta">{copy.firstObserved(report.startDate)}</p> : <p>{copy.empty}</p>}
    {report.startDate && (
      <>
        <dl className="comic-stats comic-product-stats">
          <div className="comic-stat">
            <dt>{copy.active}</dt>
            <dd>{report.hasFullWindow ? numberFormat.format(report.active.current) : copy.partial}</dd>
            {report.hasPriorWindow && <small>{copy.previous(numberFormat.format(report.active.previous))}</small>}
          </div>
          <div className="comic-stat">
            <dt>{copy.retentionRate}</dt>
            <dd>{!report.hasFullWindow ? copy.partial
              : report.active.current > 0
                ? rateWithSample({ total: report.active.current, completed: report.active.returning })
                : '—'}</dd>
            {report.hasFullWindow && <small>{copy.retentionRateHint}</small>}
          </div>
          <div className="comic-stat">
            <dt>{copy.activation}</dt>
            <dd>{!report.hasActivationWindow ? copy.partial : report.activation ? rateWithSample(report.activation) : copy.insufficient}</dd>
            {report.previous?.activation && report.previous.activation.total > 0 && <small>{copy.previous(rateWithSample(report.previous.activation))}</small>}
          </div>
          <div className="comic-stat">
            <dt>{copy.retention}</dt>
            <dd>{!report.hasRetentionWindow ? copy.partial : report.retention ? rateWithSample(report.retention) : copy.insufficient}</dd>
            {report.previous?.retention && report.previous.retention.total > 0 && <small>{copy.previous(rateWithSample(report.previous.retention))}</small>}
          </div>
          <div className="comic-stat">
            <dt>{copy.returning}</dt>
            <dd>{report.hasFullWindow ? numberFormat.format(report.active.returning) : copy.partial}</dd>
          </div>
        </dl>
        <div className="comic-product-group">
          <h3>{copy.sourceSummary}</h3>
          <SourceSummary rows={report.acquisition.source} />
        </div>
        <div className="comic-product-group">
          <h3>{copy.acquisition}</h3>
          <div className="comic-product-columns">
            <ProductRows title={copy.source} rows={report.acquisition.source} funnel />
            <ProductRows title={copy.entry} rows={report.acquisition.entry} funnel />
            <ProductRows title={copy.device} rows={report.acquisition.device} funnel />
          </div>
        </div>
        <div className="comic-product-group">
          <h3>{copy.tasks}</h3>
          <div className="comic-product-columns">
            {report.tasks.map(task => {
              const prior = report.previous?.tasks.find(row => row.key === task.key);
              return (
                <details key={task.key} className="comic-product-task">
                  <summary>{label(task.key)} <span>{task.total && task.completed !== undefined
                    ? rateWithSample({ total: task.total, completed: task.completed }) : copy.insufficient}</span></summary>
                  {task.total && (
                    <>
                      <dl>
                        <div><dt>{copy.failed}</dt><dd>{task.failed}</dd></div>
                        <div><dt>{copy.cancelled}</dt><dd>{task.cancelled}</dd></div>
                        <div><dt>{copy.missing}</dt><dd>{task.missing}</dd></div>
                        {task.key === 'recognition' && <div><dt>{copy.applied}</dt><dd>{task.applied}</dd></div>}
                        {task.key === 'export' && <div><dt>{copy.prints}</dt><dd>{task.print_opened}</dd></div>}
                      </dl>
                      {prior?.total && prior?.completed !== undefined &&
                        <p>{copy.previous(rateWithSample({ total: prior.total, completed: prior.completed }))}</p>}
                      <ProductRows title={copy.device} rows={report.taskDevices[task.key]} />
                      <ProductRows title={copy.failureReasons} rows={report.reasons[task.key]} />
                      {task.key === 'recognition' && Object.entries(report.durations).map(([key, rows]) => (
                        <ProductRows key={key} title={`${copy.durations} · ${label(key)}`} rows={rows} />
                      ))}
                    </>
                  )}
                </details>
              );
            })}
          </div>
        </div>
        <div className="comic-product-columns comic-product-group">
          <ProductRows title={copy.features} rows={report.features.map(row => ({
            key: row.key,
            total: row.total,
            coverage: row.total === undefined ? undefined : rate(row.total, report.active.current),
          }))} />
          <ProductRows title={copy.firstTask} rows={report.firstTasks} />
          <ProductRows title={copy.weeks} rows={report.retentionWeeks} />
        </div>
      </>
    )}
  </>
);

export const ProductAnalyticsSection: React.FC<{ readonly config: OnlineStatsConfig }> = ({ config }) => {
  const [status, setStatus] = useState<Status>('loading');
  const [report, setReport] = useState<ProductAnalyticsReport | null>(null);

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

  const message = status === 'loading' ? copy.loading
    : status === 'error' ? report ? copy.stale : copy.failure
      : !report ? copy.empty
        : Date.now() - Date.parse(report.generatedAt) > 2 * 60 * 60 * 1000 ? copy.stale : null;

  return (
    <section aria-labelledby="product-analytics-heading" className="comic-panel comic-panel--compact">
      <div className="comic-panel-head">
        <h2 id="product-analytics-heading" className="comic-panel-title">{copy.title}</h2>
        {report && (
          <p className="comic-panel-meta">
            {copy.latest(report.endDate, dateFormat.format(new Date(report.generatedAt)))}
          </p>
        )}
      </div>
      {message && <p role="status" className="comic-copy">{message}</p>}
      {report && <ProductReport report={report} />}
    </section>
  );
};
