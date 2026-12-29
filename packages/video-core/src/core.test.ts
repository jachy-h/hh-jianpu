import { expect, it } from 'vitest';
import { apply, create, timeline, check, current, geometry } from './index.js';
const uuid = () => crypto.randomUUID(),
  clip = uuid(),
  sheet = uuid(),
  asset = uuid(),
  image = uuid();
const start = create(uuid());
const meta = {
  name: '测试',
  audio: true,
  width: 100,
  height: 100,
  rotation: 0,
};
start.assets.push(
  { ...meta, id: asset, duration: 40000000, kind: 'video' },
  { ...meta, id: image, duration: 0, kind: 'image' },
);
const pages = ['a', 'b'].map((a) => ({ asset: image, anchors: [a] }));
const base = apply(start, [
  { type: 'sheet', sheet, pages },
  { type: 'assign', sheet },
  { type: 'add', asset, clip },
  { type: 'turn', clip, at: 18000000, page: 2 },
  { type: 'turn', clip, at: 32000000, page: 1 },
]);
it('删除 15–20 秒后接缝继承第二页，27 秒回到第一页', () => {
  const next = uuid();
  const p = apply(base, [
    { type: 'split', clip, at: 15000000, next },
    { type: 'trim', clip: next, start: 20000000, end: 40000000 },
  ]);
  expect(
    timeline(p).flatMap((s) => s.spans.map((q) => [s.start + q.from, q.page])),
  ).toEqual([
    [0, 1],
    [15000000, 2],
    [27000000, 1],
  ]);
});
it('重新分页保留反复位置，无法确定时提示并沿用前页', () => {
  const p = apply(base, [
    { type: 'sheet', sheet, pages: [{ asset: image, anchors: ['a', 'b'] }] },
  ]);
  expect(p.clips[0].cues).toHaveLength(2);
  expect(check(p).warnings).toEqual([]);
  const v = apply(p, [{ type: 'sheet', sheet, pages: [pages[0]] }]);
  expect(check(v).warnings).toHaveLength(1);
  expect(current(v, v.clips[0], 20000000)).toBe(1);
});
it('单独换谱不改变其他片段或原时间', () => {
  const second = uuid(),
    other = uuid();
  const v = apply(base, [
    { type: 'add', asset, clip: second },
    { type: 'sheet', sheet: other, pages: pages.slice().reverse() },
    { type: 'assign', clip, sheet: other },
  ]);
  expect(v.clips[1].sheet).toBeUndefined();
  expect(v.clips[0].cues.map((q) => q.at)).toEqual([18000000, 32000000]);
  expect(current(v, v.clips[0], 19000000)).toBe(2);
});
it('失败批次不改变草稿', () => {
  expect(() =>
    apply(base, [
      { type: 'remove', clip },
      { type: 'remove', clip },
    ]),
  ).toThrow('操作 2');
  expect(base.clips).toHaveLength(1);
});
it.each(['1080x1920', '1080x1080', '1920x1080'] as const)(
  '切换到 %s 保留翻页和完整画面',
  (preset) => {
    for (const [width, height] of [
      [1080, 1920],
      [1920, 1080],
      [1080, 1080],
    ]) {
      const p = apply(base, [{ type: 'preset', preset }]);
      Object.assign(p.assets[0], { width, height });
      const g = geometry(p, p.clips[0]);
      expect(g.dw / g.dh).toBeCloseTo(width / height);
      expect(g.dx).toBeGreaterThanOrEqual(-0.001);
      expect(g.dy).toBeGreaterThanOrEqual(-0.001);
      expect(g.dx + g.dw).toBeLessThanOrEqual(g.videoW + 0.001);
      expect(g.dy + g.dh).toBeLessThanOrEqual(g.videoH + 0.001);
      expect(g.w + g.x).toBeLessThanOrEqual(g.width);
      expect(g.h + g.y).toBeLessThanOrEqual(g.height);
      expect(timeline(p)[0].spans).toEqual(timeline(base)[0].spans);
    }
  },
);
it('横屏容纳竖向原片时在右侧放谱', () => {
  const p = apply(base, [{ type: 'preset', preset: '1920x1080' }]);
  Object.assign(p.assets[0], { width: 720, height: 1280 });
  const g = geometry(p, p.clips[0]);
  expect(g.x).toBeGreaterThanOrEqual(g.videoW);
});
