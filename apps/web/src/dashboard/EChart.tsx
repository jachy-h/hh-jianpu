import React, { useEffect, useRef } from 'react';
import type { EChartsCoreOption } from 'echarts/core';

export interface EChartProps {
  readonly option: EChartsCoreOption;
  readonly height: number;
  readonly ariaLabel: string;
  readonly className?: string;
  /** 无脚本或读屏时的等价数据说明。 */
  readonly fallback?: React.ReactNode;
  /** 点击某个数据点（按分类索引）时回调，用于联动周期选择。 */
  readonly onSelectIndex?: (index: number) => void;
}

/** 按需加载 ECharts（仅注册用到的图表与组件），SSR 只输出占位与数据说明。 */
export const EChart: React.FC<EChartProps> = ({ option, height, ariaLabel, className, fallback, onSelectIndex }) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const chartRef = useRef<{
    setOption: (option: EChartsCoreOption, opts?: { notMerge?: boolean }) => void;
    resize: () => void;
    dispose: () => void;
    on: (event: string, handler: (params: unknown) => void) => void;
  } | null>(null);
  const optionRef = useRef(option);
  optionRef.current = option;
  const onSelectIndexRef = useRef(onSelectIndex);
  onSelectIndexRef.current = onSelectIndex;

  useEffect(() => {
    let disposed = false;
    let observer: ResizeObserver | null = null;
    void import('./echartsRuntime').then(({ echarts }) => {
      if (disposed || !containerRef.current) return;
      const chart = echarts.init(containerRef.current);
      chartRef.current = chart;
      chart.setOption(optionRef.current, { notMerge: true });
      chart.on('click', (params: unknown) => {
        const dataIndex = (params as { dataIndex?: unknown }).dataIndex;
        if (typeof dataIndex === 'number') onSelectIndexRef.current?.(dataIndex);
      });
      if (typeof ResizeObserver !== 'undefined') {
        observer = new ResizeObserver(() => chart.resize());
        observer.observe(containerRef.current);
      }
    }).catch(() => undefined);
    return () => {
      disposed = true;
      observer?.disconnect();
      chartRef.current?.resize();
      chartRef.current?.dispose();
      chartRef.current = null;
    };
  }, []);

  useEffect(() => {
    chartRef.current?.setOption(option, { notMerge: true });
  }, [option]);

  return (
    <figure className={`comic-echart${className ? ` ${className}` : ''}`} data-echart="" aria-label={ariaLabel}>
      <div ref={containerRef} className="comic-echart-canvas" style={{ height: `${height}px` }} role="img" aria-label={ariaLabel} />
      {fallback && <div className="sr-only">{fallback}</div>}
    </figure>
  );
};
