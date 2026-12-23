import React, { useEffect, useState } from 'react';
import { getCommunityClient } from '../services/communityScores';
import { productAnalyticsLabel as label, productDashboardText as copy } from './productAnalyticsCopy';
import { readProductAnalyticsReport, type ProductAnalyticsReport, type ProductBreakdownRow, type ProductRate } from './productAnalyticsReport';
import { DASHBOARD_REFRESH_INTERVAL_MS } from './onlineStats';

type Status = 'idle' | 'loading' | 'anonymous' | 'denied' | 'error' | 'ready';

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

const ProductReport: React.FC<{ readonly report: ProductAnalyticsReport }> = ({ report }) => (
  <>
    {report.startDate ? <p className="comic-product-meta">{copy.scope(report.startDate, report.endDate)}</p> : <p>{copy.empty}</p>}
    {report.startDate && (
      <>
        <dl className="comic-stats comic-product-stats">
          <div className="comic-stat">
            <dt>{copy.active}</dt>
            <dd>{report.hasFullWindow ? numberFormat.format(report.active.current) : copy.partial}</dd>
            {report.hasPriorWindow && <small>{copy.previous(numberFormat.format(report.active.previous))}</small>}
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
    <div className="comic-product-group">
      <h3>{copy.quality}</h3>
      <dl className="comic-product-quality">
        <div><dt>{copy.generated}</dt><dd>{dateFormat.format(new Date(report.generatedAt))}</dd></div>
        <div><dt>{copy.rule}</dt><dd>v{report.version}</dd></div>
        <div><dt>{copy.delayed}</dt><dd>{numberFormat.format(report.quality.delayed)}</dd></div>
        <div><dt>{copy.duplicates}</dt><dd>{numberFormat.format(report.quality.duplicates)}</dd></div>
        <div><dt>{copy.rejected}</dt><dd>{numberFormat.format(report.quality.rejected)}</dd></div>
      </dl>
      <p className="comic-product-meta">{copy.threshold}</p>
    </div>
  </>
);

export const ProductAnalyticsSection: React.FC = () => {
  const [open, setOpen] = useState(false);
  const [status, setStatus] = useState<Status>('idle');
  const [report, setReport] = useState<ProductAnalyticsReport | null>(null);

  useEffect(() => {
    if (!open) return;
    let disposed = false;
    let request = 0;
    let controller: AbortController | undefined;
    let lastUser: string | undefined;
    let cleanup: (() => void) | undefined;
    setStatus('loading');

    void getCommunityClient().then(client => {
      if (disposed) return;
      const load = async () => {
        const id = ++request;
        controller?.abort();
        const active = new AbortController();
        controller = active;
        const deadline = window.setTimeout(() => active.abort(), 15_000);
        try {
          const { data, error: sessionError } = await client.auth.getSession();
          if (sessionError) throw sessionError;
          if (disposed || id !== request) return;
          const user = data.session?.user.id;
          if (lastUser !== user) setReport(null);
          lastUser = user;
          if (!user) {
            setStatus('anonymous');
            return;
          }
          const { data: payload, error, status: responseStatus } = await client.rpc('get_product_analytics_report').abortSignal(active.signal);
          if (disposed || id !== request) return;
          if (error?.code === '42501' || responseStatus === 401 || responseStatus === 403) {
            setReport(null);
            setStatus('denied');
            return;
          }
          if (error || active.signal.aborted) throw error ?? new Error('Aborted');
          setReport(readProductAnalyticsReport(payload));
          setStatus('ready');
        } catch {
          if (!disposed && id === request) setStatus('error');
        } finally {
          window.clearTimeout(deadline);
        }
      };
      const { data: auth } = client.auth.onAuthStateChange((event, session) => {
        if (event === 'TOKEN_REFRESHED' || event === 'INITIAL_SESSION') return;
        if (lastUser !== session?.user.id) {
          request++;
          controller?.abort();
          setReport(null);
          setStatus(session ? 'loading' : 'anonymous');
          // Auth 锁释放后再读取会话。
          window.setTimeout(() => { if (!disposed) void load(); }, 0);
        }
      });
      void load();
      const timer = window.setInterval(() => { void load(); }, DASHBOARD_REFRESH_INTERVAL_MS);
      cleanup = () => {
        auth.subscription.unsubscribe();
        window.clearInterval(timer);
      };
    }).catch(() => { if (!disposed) setStatus('error'); });

    return () => {
      disposed = true;
      controller?.abort();
      cleanup?.();
    };
  }, [open]);

  const message = status === 'loading' ? copy.loading : status === 'anonymous' ? copy.signIn
    : status === 'denied' ? copy.denied : status === 'error' ? report ? copy.stale : copy.failure
        : status === 'ready' && !report ? copy.empty
          : report && Date.now() - Date.parse(report.generatedAt) > 2 * 60 * 60 * 1000 ? copy.stale : null;

  return (
    <section aria-labelledby="product-analytics-heading" className="comic-panel comic-panel--compact">
      <div className="comic-panel-head">
        <h2 id="product-analytics-heading" className="comic-panel-title">{copy.title}</h2>
        {!open && <button type="button" className="comic-button comic-button--secondary" onClick={() => setOpen(true)}>{copy.open}</button>}
      </div>
      {message && <p role="status" className="comic-copy">{message}</p>}
      {status === 'anonymous' && <a href="/#/" className="comic-button comic-button--secondary">{copy.home}</a>}
      {report && <ProductReport report={report} />}
    </section>
  );
};
