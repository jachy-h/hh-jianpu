import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { ArtworkPicker } from '../components/ArtworkPicker';
import { XIAO_ARTWORKS } from '../components/Player/result-templates/xiaoArtworks';
import { RESULT_CONFIG_COPY } from '../components/Player/recordingResultConfig';

const renderPicker = (options: {
  readonly selectedId?: string;
  readonly disabled?: boolean;
  readonly tone?: 'light' | 'dark';
  readonly layout?: 'row' | 'grid';
  readonly artworks?: readonly { readonly id: string; readonly label: string; readonly source: string }[];
} = {}) => renderToStaticMarkup(
  <ArtworkPicker
    artworks={options.artworks ?? XIAO_ARTWORKS}
    selectedId={options.selectedId ?? XIAO_ARTWORKS[0].id}
    onSelect={() => {}}
    title={RESULT_CONFIG_COPY.artworkTitle}
    hint={RESULT_CONFIG_COPY.artworkHint}
    ariaLabelPrefix={RESULT_CONFIG_COPY.artworkAriaLabelPrefix}
    tone={options.tone ?? 'dark'}
    layout={options.layout}
    disabled={options.disabled}
  />,
);

describe('通用插画选择器', () => {
  it('横向展示全部缩略图并标记唯一选中项', () => {
    const chosen = XIAO_ARTWORKS[2];
    const html = renderPicker({ selectedId: chosen.id });

    expect(html).toContain('class="artwork-picker artwork-picker--dark"');
    expect(html).toContain(RESULT_CONFIG_COPY.artworkTitle);
    expect(html).toContain(RESULT_CONFIG_COPY.artworkHint);
    expect(html).toContain('role="group"');
    expect(html).toContain('aria-labelledby=');
    for (const artwork of XIAO_ARTWORKS) {
      expect(html).toContain(`aria-label="${RESULT_CONFIG_COPY.artworkAriaLabelPrefix}：${artwork.label}"`);
      expect(html).toContain(`src="${artwork.source}"`);
    }
    expect(html.match(/aria-pressed="true"/g)).toHaveLength(1);
    expect(html).toMatch(new RegExp(`aria-pressed="true"[^>]*aria-label="${RESULT_CONFIG_COPY.artworkAriaLabelPrefix}：${chosen.label}"`));
  });

  it('网格布局额外添加网格样式类，默认横向排列不变', () => {
    expect(renderPicker()).not.toContain('artwork-picker--grid');
    expect(renderPicker({ layout: 'grid' })).toContain('artwork-picker artwork-picker--dark artwork-picker--grid');
  });

  it('支持浅色样式、禁用全部选项与空清单不渲染', () => {
    const light = renderPicker({ tone: 'light' });
    expect(light).toContain('artwork-picker--light');

    const disabled = renderPicker({ disabled: true });
    expect(disabled.match(/disabled=""/g)).toHaveLength(XIAO_ARTWORKS.length);

    expect(renderPicker({ artworks: [] })).toBe('');
  });
});
