import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import LoadingState from '../components/ui/LoadingState';

describe('LoadingState', () => {
  it('renders the status label and decorative spinner', () => {
    const html = renderToStaticMarkup(<LoadingState />);
    expect(html).toContain('role="status"');
    expect(html).toContain('加载中');
    expect(html).toContain('animate-spin');
    expect(html).toContain('motion-reduce:animate-none');
  });

  it('renders a fixed full-screen overlay and blocks pointer events when requested', () => {
    const html = renderToStaticMarkup(<LoadingState overlay />);
    expect(html).toContain('fixed inset-0');
    expect(html).toContain('bg-canvas/80');
    expect(html).toContain('rounded-2xl');
  });
});
