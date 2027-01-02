import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { ImageImportButton, RECOGNITION_MENU_ITEMS } from '../components/ImageImport/ImageImportButton';

describe('谱子预览顶栏识谱入口', () => {
  it('入口文案为识谱并声明菜单语义', () => {
    const html = renderToStaticMarkup(<ImageImportButton onClick={() => {}} onAudioImport={() => {}} />);
    expect(html).toContain('aria-label="识谱"');
    expect(html).toContain('aria-haspopup="menu"');
    expect(html).toContain('aria-expanded="false"');
    expect(html).toContain('>识谱</span>');
    expect(html).not.toContain('>识图</span>');
  });

  it('菜单包含听音识谱和图片识谱两个入口', () => {
    expect(RECOGNITION_MENU_ITEMS.map((item) => item.label)).toEqual(['听音识谱', '图片识谱']);
  });
});
