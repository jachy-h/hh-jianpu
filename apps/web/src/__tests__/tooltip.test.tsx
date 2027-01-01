import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import ButtonTip from '../components/ui/ButtonTip';
import TextTip from '../components/ui/TextTip';
import Tooltip from '../components/ui/Tooltip';
import { isTooltipInteractiveTarget } from '../components/ui/tooltipFocus';

describe('Tooltip', () => {
  it('克隆触发器直接渲染，不增加包裹元素，初始不输出气泡内容', () => {
    const html = renderToStaticMarkup(
      <Tooltip content="提示文字">
        <button type="button" onClick={() => undefined}>播放</button>
      </Tooltip>,
    );

    expect(html.startsWith('<button')).toBe(true);
    expect(html).toContain('>播放</button>');
    expect(html).not.toContain('role="tooltip"');
    expect(html).not.toContain('提示文字');
  });

  it('保留触发器原有属性与 aria-describedby', () => {
    const html = renderToStaticMarkup(
      <Tooltip content="说明">
        <button type="button" aria-describedby="existing-hint" aria-label="打开">打开</button>
      </Tooltip>,
    );

    expect(html).toContain('aria-describedby="existing-hint"');
    expect(html).toContain('aria-label="打开"');
    expect(html).not.toContain('role="tooltip"');
  });

  it('保留触发器 ref 与自有属性，不改变原有渲染', () => {
    const ref = React.createRef<HTMLButtonElement>();
    const html = renderToStaticMarkup(
      <Tooltip content="说明">
        <button ref={ref} type="button" data-testid="trigger">按钮</button>
      </Tooltip>,
    );

    expect(html.startsWith('<button')).toBe(true);
    expect(html).toContain('data-testid="trigger"');
  });

  it('ButtonTip 保持按钮结构与变体类名，tipContent 不在初始 DOM 中', () => {
    const html = renderToStaticMarkup(
      <ButtonTip tipContent="播放音乐" variant="primary" size="sm" disabled>
        播放
      </ButtonTip>,
    );

    expect(html).toContain('<button');
    expect(html).toContain('primary-action');
    expect(html).toContain('disabled');
    expect(html).toContain('播放');
    expect(html).not.toContain('播放音乐');
    expect(html).not.toContain('role="tooltip"');
  });

  it('焦点移入交互气泡内容时保持打开，焦点离开触发器时关闭', () => {
    const inside = { closest: (selector: string) => selector === '.hh-tooltip-interactive' ? {} : null };
    const outside = { closest: () => null };

    expect(isTooltipInteractiveTarget(inside as unknown as EventTarget)).toBe(true);
    expect(isTooltipInteractiveTarget(outside as unknown as EventTarget)).toBe(false);
    expect(isTooltipInteractiveTarget(null)).toBe(false);
  });

  it('TextTip 保持文字节点、样式与类名，不额外包裹元素', () => {
    const html = renderToStaticMarkup(
      <TextTip tipContent="每 30 秒自动保存" color="var(--hh-success-text)" className="opacity-70">
        已自动保存
      </TextTip>,
    );

    expect(html).toContain('<span');
    expect(html).toContain('class="opacity-70"');
    expect(html).toContain('color:var(--hh-success-text)');
    expect(html).toContain('已自动保存');
    expect(html).not.toContain('每 30 秒自动保存');
    expect(html).not.toContain('role="tooltip"');
  });
});
