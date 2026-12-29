import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import LayeredLayoutLab from '../features/layered-layout-lab/LayeredLayoutLab';

describe('分层排版工作台', () => {
  it('初始静态结构包含顶栏、上下两层谱面与设计说明', () => {
    const html = renderToStaticMarkup(<LayeredLayoutLab />);
    expect(html).toContain('aria-label="分层排版工作台"');
    expect(html).toContain('BPM');
    expect(html).toContain('节拍器');
    expect(html).toContain('旋律试听');
    expect(html).toContain('压缩指数');
    expect(html).toContain('0.50');
    expect(html).toContain('跟练模式');
    expect(html).toContain('视奏模式');
    expect(html).toContain('纯谱面对比');
    expect(html).toContain('上半区 · 全局非线性紧凑谱面');
    expect(html).toContain('4 小节 / 4/4 拍 · 非线性空间预判层');
    expect(html).toContain('下半区 · 局部时间轴 Zoom Strip');
    expect(html).toContain('当前小节 100% 线性展开 · 固定时间线，曲谱向左移动');
    expect(html).toContain('data-view="practice"');
    expect(html).toContain('width = max(32, 52 × dur');
    expect(html).toContain('正在放大：第 1 小节 · 常规节奏');
    expect(html).toContain('第 1 小节 · 第 0–4 拍');
    expect(html).toContain('width = max(minWidth, baseWidth × durationBeats');
    expect(html).toContain('layered-beat-rail');
    expect(html).toContain('layered-beat-segment');
    expect(html).toContain('layered-beat-fill');
    expect(html).toContain('layered-zoom-viewport');
    expect(html).toContain('layered-zoom-track');
    expect(html).toContain('layered-zoom-lane-frame');
    expect(html).toContain('layered-zoom-playhead');
    expect(html).toContain('普通音符 / 延音时值');
    expect(html).toContain('三十二分音符（线性展开清晰可见）');
    expect(html).toContain('长音最后 20% 收尾 / 换气提示');
    expect(html).toContain('点击时间轴中任意音符或刻度可跳转到该拍');
  });

  it('渲染四小节示例、密集组、附点锚点、长音与换气', () => {
    const html = renderToStaticMarkup(<LayeredLayoutLab />);
    expect(html).toContain('第 1 小节 常规节奏');
    expect(html).toContain('第 2 小节 密集三十二分');
    expect(html).toContain('第 3 小节 附点与二次锚点');
    expect(html).toContain('第 4 小节 长音与换气');
    expect((html.match(/layered-global-measure/g) ?? []).length).toBeGreaterThanOrEqual(4);
    expect(html).toContain('三十二分音群 3212');
    expect(html).toContain('附点');
    expect(html).toContain('锚点');
    expect(html).toContain('延时2');
    expect(html).toContain('换气');
    expect(html).toContain('第1拍');
    expect(html).toContain('第4拍');
    expect(html).toContain('小节末');
    expect(html).toContain('layered-zoom-tile-tail');
    expect(html).toContain('曲终');
    expect((html.match(/layered-beat-segment/g) ?? []).length).toBe(16);
  });
});
