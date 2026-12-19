import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { Receipt, ReceiptPopover, ReceiptRows } from '../components/ui';

describe('全局小票组件', () => {
  it('Receipt 渲染标题、附注、两条虚线、正文与底部内容', () => {
    const html = renderToStaticMarkup(
      <Receipt title="Crew" meta="#" footer={<span>最近一次</span>}>
        <p className="hh-receipt-names">Jachy 练习过</p>
      </Receipt>,
    );
    expect(html).toContain('data-hh-receipt');
    expect(html).toContain('data-hh-receipt-head');
    expect(html).toContain('Crew');
    expect(html).toContain('aria-hidden="true">#</span>');
    expect(html.match(/class="hh-receipt-rule"/g)).toHaveLength(2);
    expect(html).toContain('data-hh-receipt-body');
    expect(html).toContain('Jachy 练习过');
    expect(html).toContain('data-hh-receipt-foot');
    expect(html).toContain('最近一次');
  });

  it('ReceiptRows 使用 dl/dt/dd 逐行展示指标', () => {
    const html = renderToStaticMarkup(
      <Receipt title="全曲">
        <ReceiptRows rows={[{ label: '完成度', value: '80%' }, { label: '总分', value: '74' }]} />
      </Receipt>,
    );
    expect(html).toContain('<dl class="hh-receipt-rows">');
    expect(html).toContain('<dt>完成度</dt><dd>80%</dd>');
    expect(html).toContain('<dt>总分</dt><dd>74</dd>');
    expect(html).not.toContain('data-hh-receipt-foot');
  });

  it('ReceiptPopover 初始只渲染触发器，不泄露小票内容', () => {
    const html = renderToStaticMarkup(
      <ReceiptPopover content={<Receipt title="Crew">内容</Receipt>}>
        <button type="button">查看</button>
      </ReceiptPopover>,
    );
    expect(html).toContain('<button type="button">查看</button>');
    expect(html).not.toContain('data-hh-receipt');
    expect(html).not.toContain('Crew');
  });
});
