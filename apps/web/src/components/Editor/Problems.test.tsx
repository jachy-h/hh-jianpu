import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { expect, it } from 'vitest';
import { Problems } from './Problems';
import { problemHeight, syncProblems } from './problemHeight';

it('底部收起，向上拖出后保留编辑和预览空间', () => {
  expect(problemHeight(30, 600)).toBe(0);
  expect(problemHeight(50, 600)).toBe(88);
  expect(problemHeight(190, 600)).toBe(190);
  expect(problemHeight(600, 600)).toBe(390);
  expect(problemHeight(300, 240)).toBe(90);
});

it('无问题时保留拖动区域，有问题时展示位置与说明', () => {
  const render = (errors: React.ComponentProps<typeof Problems>['errors']) =>
    renderToStaticMarkup(<Problems errors={errors} onLocate={() => {}} />);
  expect(render([])).toContain('调整问题面板高度');
  expect(render([])).not.toContain('上拖查看问题');
  expect(render([])).toContain('打开问题面板');
  expect(render([])).toContain('aria-expanded="false"');
  expect(render([])).toContain('aria-hidden="true" class="problem-content');
  expect(render([])).toContain('data-dragging="false"');
  const html = render([{ position: { line: 4, column: 2, offset: 10 }, length: 1, message: '时值不符' }]);
  expect(html).toContain('收起问题面板');
  expect(html).toContain('aria-hidden="false" class="problem-content');
  expect(html).toContain('aria-expanded="true"');
  expect(html).toContain('时值不符');
  expect(html).toContain('行 4');
});

it('首次检测到问题自动展开，关闭后不重复弹出', () => {
  const first = syncProblems({ seen: false, height: 0 }, 1);
  expect(first.height).toBeGreaterThan(0);
  const closed = { ...first, height: 0 };
  expect(syncProblems(closed, 4)).toBe(closed);
  expect(syncProblems(syncProblems(closed, 0), 2)).toBe(closed);
  expect(syncProblems({ ...closed, height: 260 }, 2).height).toBe(260);
});
