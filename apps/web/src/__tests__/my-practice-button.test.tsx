import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';

const modalMock = vi.hoisted(() => ({ modal: () => null }));
vi.mock('../components/MyRecordings/MyRecordingsModal', () => ({
  default: modalMock.modal,
}));

import MyRecordingsButton from '../components/MyRecordings/MyRecordingsButton';

describe('顶栏我的练习入口', () => {
  it('显示「我的练习」与窄屏短标签「练习」', () => {
    const html = renderToStaticMarkup(<MyRecordingsButton />);
    expect(html).toContain('aria-label="我的练习"');
    expect(html).toContain('我的练习');
    expect(html).toContain('练习');
    expect(html).not.toContain('我的录音');
    expect(html).not.toContain('录音');
  });
});
