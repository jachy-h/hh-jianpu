import React from 'react';
import { EChart } from './EChart.js';
import { MetricHelp } from './MetricHelp.js';
import { axisLabel, axisLine, chartColors, darkTooltip } from './dashboardChartTheme.js';

export interface RetentionHeatmapCell {
  readonly offset: number;
  readonly active: number | null;
}

export interface RetentionHeatmapRow {
  readonly key: string;
  readonly total?: number;
  readonly cells?: readonly RetentionHeatmapCell[];
}

export interface RetentionHeatmapProps {
  readonly title: string;
  readonly metric: string;
  readonly weekTitle: string;
  readonly sizeTitle: string;
  readonly notMaturedLabel: string;
  readonly rows: readonly RetentionHeatmapRow[];
}

const numberFormat = new Intl.NumberFormat('zh-CN');

export const RetentionHeatmap: React.FC<RetentionHeatmapProps> = ({
  title, metric, weekTitle, sizeTitle, notMaturedLabel, rows,
}) => {
  const visibleRows = rows.slice().reverse();
  const offsets = Array.from({ length: 8 }, (_, index) => index + 1);
  const data: Array<{ value: [number, number, number | string]; rowKey: string; offset: number; active: number | null; total?: number }> = [];
  visibleRows.forEach((row, rowIndex) => {
    offsets.forEach((offset, xIndex) => {
      const cell = row.cells?.find(item => item.offset === offset);
      const active = cell?.active ?? null;
      let value: number | string = '-';
      if (row.total !== undefined && active !== null && row.total > 0) {
        value = Number(((100 * active) / row.total).toFixed(1));
      }
      data.push({ value: [xIndex, rowIndex, value], rowKey: row.key, offset, active, total: row.total });
    });
  });
  const option = {
    tooltip: {
      ...darkTooltip,
      trigger: 'item',
      formatter: (params: unknown) => {
        const item = params as { dataIndex?: number };
        const point = typeof item.dataIndex === 'number' ? data[item.dataIndex] : undefined;
        if (!point) return '';
        const lines = [`<strong>${point.rowKey} · 第 ${point.offset} 周</strong>`];
        if (point.total === undefined) lines.push('—');
        else if (point.active === null) lines.push(notMaturedLabel);
        else {
          lines.push(`${sizeTitle}：${numberFormat.format(point.total)}`);
          lines.push(`再次使用：${numberFormat.format(point.active)}（${point.total > 0 ? `${((100 * point.active) / point.total).toFixed(1)}%` : '—'}）`);
        }
        return lines.join('<br/>');
      },
    },
    grid: { left: 78, right: 12, top: 10, bottom: 24 },
    xAxis: {
      type: 'category',
      data: offsets.map(offset => `W${offset}`),
      axisLabel,
      axisLine,
      axisTick: { show: false },
      splitArea: { show: false },
    },
    yAxis: {
      type: 'category',
      inverse: true,
      data: visibleRows.map(row => row.key),
      axisLabel,
      axisLine,
      axisTick: { show: false },
    },
    visualMap: {
      show: false,
      min: 0,
      max: 100,
      inRange: { color: ['#1e293b', '#34d399'] },
    },
    series: [{
      type: 'heatmap',
      data: data.map(point => ({ value: point.value })),
      label: {
        show: true,
        color: '#f8fafc',
        fontSize: 11,
        formatter: (params: unknown) => {
          const value = (params as { value?: [number, number, number | string] }).value;
          return typeof value?.[2] === 'number' ? `${Math.round(value[2])}%` : '';
        },
      },
      itemStyle: { borderColor: '#111827', borderWidth: 2, borderRadius: 3 },
      emphasis: { itemStyle: { borderColor: chartColors.mint, borderWidth: 1 } },
    }],
  };
  return (
    <div className="comic-product-table comic-chart-card">
      <h4><MetricHelp metric={metric}>{title}</MetricHelp></h4>
      {visibleRows.length === 0 ? <p>—</p> : (
        <EChart
          option={option}
          height={Math.max(170, visibleRows.length * 28 + 58)}
          ariaLabel={title}
          fallback={(
            <table aria-label={title} className="comic-cohort-table">
              <thead>
                <tr>
                  <th scope="col">{weekTitle}</th>
                  <th scope="col">{sizeTitle}</th>
                  {offsets.map(offset => <th scope="col" key={offset}>第 {offset} 周</th>)}
                </tr>
              </thead>
              <tbody>
                {rows.slice().reverse().map(row => (
                  <tr key={row.key}>
                    <th scope="row">{row.key}</th>
                    {row.total === undefined ? (
                      <td colSpan={9}>—</td>
                    ) : (
                      <>
                        <td>{numberFormat.format(row.total)}</td>
                        {offsets.map(offset => {
                          const cell = row.cells?.find(item => item.offset === offset);
                          return (
                            <td key={offset}>
                              {!cell || cell.active === null
                                ? notMaturedLabel
                                : `${((100 * cell.active) / row.total!).toFixed(1)}%`}
                            </td>
                          );
                        })}
                      </>
                    )}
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
