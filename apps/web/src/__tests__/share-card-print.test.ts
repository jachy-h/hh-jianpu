import { describe, expect, it, vi } from 'vitest';
import { buildShareCardPrintHtml, printShareCardPages } from '../components/ShareCard/printShareCard';

describe('分享卡 A4 打印', () => {
  it('生成满版 A4 竖版文档，每页铺满纸张并转义标题与属性', () => {
    const html = buildShareCardPrintHtml(['blob:first', 'blob:second?x=1&y=2'], '小星星 & <测试>');
    expect(html).toContain('@page { size: A4 portrait; margin: 0; }');
    expect(html).toContain('width: 210mm');
    expect(html).toContain('height: 297mm');
    expect(html).toContain('object-fit: cover');
    expect(html).toContain('object-position: center');
    expect(html).not.toContain('margin: 10mm');
    expect(html).toContain('<title>小星星 &amp; &lt;测试&gt;</title>');
    expect(html).toContain('break-after: page');
    expect(html).toContain('.sheet:last-child { break-after: auto; page-break-after: auto; }');
    expect(html.match(/class="sheet"/g)).toHaveLength(2);
    expect(html).toContain('src="blob:first"');
    expect(html).toContain('src="blob:second?x=1&amp;y=2"');
    expect(html.indexOf('blob:first')).toBeLessThan(html.indexOf('blob:second'));
  });

  it('空标题回退为未命名曲谱，空页面列表拒绝打印', () => {
    expect(buildShareCardPrintHtml(['blob:a'], '   ')).toContain('<title>未命名曲谱</title>');
    expect(() => buildShareCardPrintHtml([], '小星星')).toThrow('当前没有可打印的页面。');
  });

  it('在隐藏 iframe 中加载打印文档并调用浏览器打印，afterprint 后清理', async () => {
    const iframeListeners = new Map<string, Set<() => void>>();
    const windowListeners = new Map<string, Set<() => void>>();
    const addListener = (map: Map<string, Set<() => void>>, type: string, listener: () => void) => {
      const set = map.get(type) ?? new Set();
      set.add(listener);
      map.set(type, set);
    };
    const removeListener = (map: Map<string, Set<() => void>>, type: string, listener: () => void) => {
      map.get(type)?.delete(listener);
    };
    const remove = vi.fn();
    const focus = vi.fn();
    const print = vi.fn();
    const fakeIframe = {
      style: {} as Record<string, string>,
      tabIndex: 0,
      srcdoc: '',
      contentDocument: { images: [] },
      contentWindow: {
        focus,
        print,
        addEventListener: (type: string, listener: () => void) => addListener(windowListeners, type, listener),
        removeEventListener: (type: string, listener: () => void) => removeListener(windowListeners, type, listener),
      },
      setAttribute: vi.fn(),
      addEventListener: (type: string, listener: () => void) => addListener(iframeListeners, type, listener),
      removeEventListener: (type: string, listener: () => void) => removeListener(iframeListeners, type, listener),
      remove,
    };
    const setTimeout = vi.fn(() => 7);
    const clearTimeout = vi.fn();
    vi.stubGlobal('document', {
      createElement: vi.fn(() => fakeIframe),
      body: {
        append: vi.fn(() => {
          queueMicrotask(() => {
            for (const listener of iframeListeners.get('load') ?? []) listener();
          });
        }),
      },
    });
    vi.stubGlobal('window', { setTimeout, clearTimeout });
    try {
      await printShareCardPages(['blob:page'], '小星星');
      expect(fakeIframe.srcdoc).toContain('@page { size: A4 portrait; margin: 0; }');
      expect(focus).toHaveBeenCalledTimes(1);
      expect(print).toHaveBeenCalledTimes(1);
      expect(setTimeout).toHaveBeenCalledWith(expect.any(Function), 60_000);
      expect(remove).not.toHaveBeenCalled();

      for (const listener of windowListeners.get('afterprint') ?? []) listener();
      expect(remove).toHaveBeenCalledTimes(1);
      expect(clearTimeout).toHaveBeenCalledWith(7);

      await expect(printShareCardPages([], '小星星')).rejects.toThrow('当前没有可打印的页面。');
    } finally {
      vi.unstubAllGlobals();
    }
  });
});
