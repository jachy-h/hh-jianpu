import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import LocalStorageLocationCard from '../components/MyScores/LocalStorageLocationCard';
import { formatStorageChangeError, storageLocationText as copy } from '../storageLocationConfig';

describe('本机存储位置卡片', () => {
  it('首屏展示标题与读取状态', () => {
    const html = renderToStaticMarkup(<LocalStorageLocationCard />);
    expect(html).toContain(copy.cardTitle);
    expect(html).toContain(copy.loading);
    expect(html).toContain(`aria-labelledby="local-storage-location-title"`);
  });

  it('存储位置错误转换为可读提示，用户取消不提示', () => {
    const cancelled = new Error('cancelled');
    cancelled.name = 'AbortError';
    expect(formatStorageChangeError(cancelled)).toBe('');
    expect(formatStorageChangeError(new Error('NOT_SUPPORTED'))).toBe(copy.unsupported);
    expect(formatStorageChangeError(new Error('unknown'))).toBe(copy.changeFailed);
    expect(copy.backupFailed('磁盘已满')).toContain('磁盘已满');
  });
});
