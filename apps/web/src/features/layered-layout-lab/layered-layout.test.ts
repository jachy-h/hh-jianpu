import { describe, expect, it } from 'vitest';
import { createLayeredClock } from './clock';
import { LAYERED_LAYOUT_CONFIG, LAYERED_ZOOM_CONFIG } from './config';
import {
  buildGlobalScoreLayout,
  buildMeasureUnits,
  getWidthComparison,
  mapMeasureBeatToX,
  widthForDuration,
} from './layout';
import {
  degreeToMidi,
  getExtensionDashBeats,
  getLongNoteRemainingBeats,
  getMeasureEvents,
  getSecondaryAnchorBeat,
  getTotalBeats,
  isTailPhase,
  resolveBeatPosition,
  resolveMeasureBeat,
} from './model';
import { LAYERED_SAMPLE_SCORE } from './sample';
import { beatToTime, buildMelodyPlan, buildMetronomePlan } from './schedule';
import type { LayeredEvent } from './types';
import { resolveZoomMetrics, zoomTrackOffset } from './zoom';

const score = LAYERED_SAMPLE_SCORE;

function eventById(id: string): LayeredEvent {
  const found = score.events.find(event => event.id === id);
  if (!found) throw new Error(`缺少事件 ${id}`);
  return found;
}

describe('分层排版示例数据', () => {
  it('包含 4 个 4/4 小节，事件连续覆盖每小节且无重叠', () => {
    expect(score.measures).toHaveLength(4);
    expect(score.measures.map(measure => [measure.startBeat, measure.durationBeats])).toEqual([
      [0, 4],
      [4, 4],
      [8, 4],
      [12, 4],
    ]);
    score.measures.forEach(measure => {
      const events = getMeasureEvents(score, measure.id);
      expect(events.length).toBeGreaterThan(0);
      expect(events[0].startBeat).toBe(measure.startBeat);
      events.slice(1).forEach((event, index) => {
        const previous = events[index];
        expect(event.startBeat).toBeCloseTo(previous.startBeat + previous.durationBeats, 8);
      });
      const last = events[events.length - 1];
      expect(last.startBeat + last.durationBeats).toBeCloseTo(measure.startBeat + measure.durationBeats, 8);
    });
    expect(getTotalBeats(score)).toBe(16);
  });

  it('覆盖常规节奏、16 个三十二分音符、附点音符、长音与换气休止', () => {
    const thirtySeconds = score.events.filter(event => event.underlines === 3);
    expect(thirtySeconds).toHaveLength(16);
    expect(thirtySeconds.every(event => event.durationBeats === 1 / 8)).toBe(true);
    expect(thirtySeconds.slice(0, 4).map(event => event.degree)).toEqual([3, 2, 1, 2]);
    expect(score.events.filter(event => event.dotted)).toHaveLength(2);
    expect(eventById('m4-1').durationBeats).toBe(3);
    expect(eventById('m4-1').extensionDashes).toBe(2);
    expect(eventById('m4-2').kind).toBe('rest');
    expect(eventById('m4-2').breathAfter).toBe(true);
    expect(eventById('m1-2').underlines).toBe(1);
    expect(degreeToMidi(eventById('m1-1'))).toBe(60);
    expect(degreeToMidi(eventById('m4-2'))).toBeNull();
  });
});

describe('分层宽度公式与全局布局', () => {
  it('严格使用 width = max(minWidth, baseWidth * duration^k)', () => {
    const base = LAYERED_LAYOUT_CONFIG.baseWidth;
    expect(widthForDuration(1, 0.5, 32)).toBeCloseTo(base, 8);
    expect(widthForDuration(3, 0.5, 32)).toBeCloseTo(base * Math.sqrt(3), 8);
    expect(widthForDuration(0.5, 0.5, 64)).toBe(64);
    expect(widthForDuration(0.125, 1, 32)).toBe(32);
    expect(widthForDuration(3, 0.3, 32)).toBeCloseTo(base * Math.pow(3, 0.3), 8);
  });

  it('第 2 小节的三十二分音符按半拍合并为 4 个 4 音密集组，并与两个四分音符相邻', () => {
    const measure = score.measures[1];
    const units = buildMeasureUnits(measure, getMeasureEvents(score, measure.id), 0.5);
    expect(units).toHaveLength(6);
    const groups = units.filter(unit => unit.kind === 'dense-group');
    expect(groups).toHaveLength(4);
    groups.forEach((group, index) => {
      expect(group.events).toHaveLength(4);
      expect(group.startBeat).toBeCloseTo(4 + index * 0.5, 8);
      expect(group.durationBeats).toBeCloseTo(0.5, 8);
      expect(group.width).toBe(LAYERED_LAYOUT_CONFIG.denseGroupMinWidth);
    });
    expect(units.slice(4).map(unit => unit.kind)).toEqual(['event', 'event']);
    expect(units.slice(4).map(unit => unit.durationBeats)).toEqual([1, 1]);
  });

  it('k 值改变全局宽度，但密集组宽度不低于最小宽度且长音被压缩', () => {
    const compact = buildGlobalScoreLayout(score, 0.5);
    const linear = buildGlobalScoreLayout(score, 1);
    const longCompact = compact.measures[3].units[0];
    const longLinear = linear.measures[3].units[0];
    expect(longCompact.durationBeats).toBe(3);
    expect(longCompact.width).toBeLessThan(longLinear.width);
    expect(compact.totalWidth).toBeLessThan(linear.totalWidth);
    compact.measures.forEach(measure => {
      expect(measure.width).toBeCloseTo(measure.contentWidth + measure.paddingX * 2, 8);
      measure.units.forEach(unit => {
        expect(unit.width).toBeGreaterThanOrEqual(unit.minWidth);
      });
    });
  });

  it('k 越小，长音与密集组的宽度比越接近 1，并与 k=1.00 对照', () => {
    const comparisons = [0.3, 0.5, 0.7, 1].map(k => getWidthComparison(score, k));
    expect(comparisons[0].ratio).toBeLessThan(comparisons[1].ratio);
    expect(comparisons[1].ratio).toBeLessThan(comparisons[2].ratio);
    expect(comparisons[2].ratio).toBeLessThan(comparisons[3].ratio);
    expect(comparisons[1].longBeats).toBe(3);
    expect(comparisons[1].denseBeats).toBe(0.5);
    const base = LAYERED_LAYOUT_CONFIG.baseWidth;
    expect(comparisons[1].denseWidth).toBe(LAYERED_LAYOUT_CONFIG.denseGroupMinWidth);
    expect(comparisons[1].ratio).toBeCloseTo((base * Math.sqrt(3)) / LAYERED_LAYOUT_CONFIG.denseGroupMinWidth, 8);
    expect(comparisons[1].linearRatio).toBeCloseTo((base * 3) / LAYERED_LAYOUT_CONFIG.denseGroupMinWidth, 8);
  });
});

describe('全局谱面每拍进度条几何', () => {
  it('每个小节按 4 拍生成连续、无重叠的进度条段', () => {
    const layout = buildGlobalScoreLayout(score, 0.5);
    layout.measures.forEach(measureLayout => {
      const { measure, beatSegments, contentWidth } = measureLayout;
      expect(beatSegments).toHaveLength(4);
      beatSegments.forEach((segment, index) => {
        expect(segment.index).toBe(index);
        expect(segment.startBeat).toBeCloseTo(measure.startBeat + index, 8);
        expect(segment.endBeat).toBeCloseTo(measure.startBeat + index + 1, 8);
        expect(segment.left).toBeGreaterThanOrEqual(0);
        expect(segment.width).toBeGreaterThan(0);
        expect(segment.left + segment.width).toBeLessThanOrEqual(contentWidth + 1e-6);
        if (index > 0) {
          const previous = beatSegments[index - 1];
          expect(previous.left + previous.width).toBeLessThanOrEqual(segment.left + 1e-6);
        }
      });
    });
  });

  it('长音小节的前三拍等分长音单元，末拍对应休止单元', () => {
    const layout = buildGlobalScoreLayout(score, 0.5);
    const m4 = layout.measures[3];
    const longWidth = m4.units[0].width;
    const restWidth = m4.units[1].width;
    const gap = LAYERED_LAYOUT_CONFIG.beatSegmentGap;
    m4.beatSegments.slice(0, 3).forEach((segment, index) => {
      expect(segment.left).toBeCloseTo(index * (longWidth / 3) + gap / 2, 8);
      expect(segment.width).toBeCloseTo(longWidth / 3 - gap, 8);
    });
    expect(m4.beatSegments[3].left).toBeCloseTo(longWidth + gap / 2, 8);
    expect(m4.beatSegments[3].width).toBeCloseTo(restWidth - gap, 8);
  });

  it('拍段可跨多个非线性单元（第 1 小节第 2 拍跨两个八分音符）', () => {
    const layout = buildGlobalScoreLayout(score, 0.5);
    const m1 = layout.measures[0];
    const [unit0, unit1, unit2] = m1.units;
    const gap = LAYERED_LAYOUT_CONFIG.beatSegmentGap;
    expect(m1.beatSegments[0].width).toBeCloseTo(unit0.width - gap, 8);
    expect(m1.beatSegments[1].left).toBeCloseTo(unit0.width + gap / 2, 8);
    expect(m1.beatSegments[1].width).toBeCloseTo(unit1.width + unit2.width - gap, 8);
    expect(mapMeasureBeatToX(m1.measure, m1.units, 1)).toBeCloseTo(unit0.width, 8);
    expect(mapMeasureBeatToX(m1.measure, m1.units, 2)).toBeCloseTo(unit0.width + unit1.width + unit2.width, 8);
    expect(mapMeasureBeatToX(m1.measure, m1.units, 4)).toBeCloseTo(m1.contentWidth, 8);
  });

  it('k 值重排后拍段仍在小节内容区之内且互不重叠', () => {
    [0.3, 0.5, 1].forEach(k => {
      buildGlobalScoreLayout(score, k).measures.forEach(measureLayout => {
        measureLayout.beatSegments.forEach((segment, index) => {
          expect(segment.width).toBeGreaterThanOrEqual(LAYERED_LAYOUT_CONFIG.beatSegmentMinWidth);
          expect(segment.left + segment.width).toBeLessThanOrEqual(measureLayout.contentWidth + 1e-6);
          if (index > 0) {
            const previous = measureLayout.beatSegments[index - 1];
            expect(previous.left + previous.width).toBeLessThanOrEqual(segment.left + 1e-6);
          }
        });
      });
    });
  });
});

describe('Zoom Strip 固定时间线几何', () => {
  it('按视口宽度在 132–220px/拍之间自适应，目标每屏约 5 拍', () => {
    const desktop = resolveZoomMetrics(1086);
    expect(desktop.pxPerBeat).toBe(217);
    expect(desktop.playheadX).toBeCloseTo(1086 * LAYERED_ZOOM_CONFIG.playheadRatio, 8);
    expect(desktop.promptX).toBeCloseTo(desktop.playheadX, 8);
    expect(desktop.visibleBeats).toBeCloseTo(1086 / 217, 8);

    const mobile = resolveZoomMetrics(319);
    expect(mobile.pxPerBeat).toBe(LAYERED_ZOOM_CONFIG.minPxPerBeat);
    expect(mobile.promptX).toBe(LAYERED_ZOOM_CONFIG.promptCenterPadding);

    const wide = resolveZoomMetrics(1600);
    expect(wide.pxPerBeat).toBe(LAYERED_ZOOM_CONFIG.maxPxPerBeat);

    const fallback = resolveZoomMetrics(0);
    expect(fallback.viewportWidth).toBe(LAYERED_ZOOM_CONFIG.defaultViewportWidth);
    expect(fallback.pxPerBeat).toBe(200);
  });

  it('轨道位移让当前拍正好落在固定时间线上', () => {
    const pxPerBeat = 200;
    const playheadX = 300;
    expect(zoomTrackOffset(0, pxPerBeat, playheadX)).toBe(300);
    expect(zoomTrackOffset(4, pxPerBeat, playheadX)).toBe(-500);
    expect(zoomTrackOffset(2.4, pxPerBeat, playheadX)).toBeCloseTo(-180, 8);
    expect(zoomTrackOffset(16, pxPerBeat, playheadX)).toBe(-2900);
  });
});

describe('拍位解析、附点锚点与长音尾段', () => {
  it('小节边界按半开区间归属，曲末夹到最后一小节', () => {
    const atFour = resolveBeatPosition(score, 4);
    expect(atFour?.measure.id).toBe('m2');
    expect(atFour?.localBeat).toBe(0);
    expect(atFour?.event.id).toBe('m2-s1');

    const inDense = resolveBeatPosition(score, 4.5);
    expect(inDense?.event.id).toBe('m2-s5');
    expect(inDense?.eventIndex).toBe(4);

    const atEight = resolveBeatPosition(score, 8);
    expect(atEight?.measure.id).toBe('m3');
    expect(atEight?.event.id).toBe('m3-1');

    const atTwelve = resolveBeatPosition(score, 12);
    expect(atTwelve?.measure.id).toBe('m4');
    expect(atTwelve?.event.id).toBe('m4-1');

    const atEnd = resolveBeatPosition(score, 16);
    expect(atEnd?.measure.id).toBe('m4');
    expect(atEnd?.localBeat).toBe(4);
    expect(atEnd?.progress).toBe(1);
    expect(atEnd?.event.id).toBe('m4-2');
    expect(atEnd?.eventLocalBeat).toBe(1);
  });

  it('局部小节解析拒绝不属于该小节的拍位', () => {
    expect(resolveMeasureBeat(score, 0, 4)).not.toBeNull();
    expect(resolveMeasureBeat(score, 0, 4.01)).toBeNull();
    expect(resolveMeasureBeat(score, 3, 11.99)).toBeNull();
    expect(resolveMeasureBeat(score, 99, 0)).toBeNull();
  });

  it('附点二次锚点位于起点后 1 拍，长音显示两条延时线', () => {
    expect(getSecondaryAnchorBeat(eventById('m3-1'))).toBeCloseTo(9, 8);
    expect(getSecondaryAnchorBeat(eventById('m3-3'))).toBeCloseTo(11, 8);
    expect(getSecondaryAnchorBeat(eventById('m3-2'))).toBeNull();
    expect(getExtensionDashBeats(eventById('m4-1'))).toEqual([13, 14]);
  });

  it('长音剩余拍数倒计时与最后 18% 尾段判断', () => {
    const longNote = eventById('m4-1');
    expect(getLongNoteRemainingBeats(longNote, 12)).toBe(3);
    expect(getLongNoteRemainingBeats(longNote, 13.5)).toBe(1.5);
    expect(getLongNoteRemainingBeats(longNote, 16)).toBe(0);
    expect(getLongNoteRemainingBeats(eventById('m1-1'), 0.5)).toBeNull();
    expect(getLongNoteRemainingBeats(eventById('m3-1'), 8)).toBe(1.5);

    const tailStart = 12 + 3 * (1 - LAYERED_LAYOUT_CONFIG.tailRatio);
    expect(isTailPhase(longNote, tailStart - 0.001)).toBe(false);
    expect(isTailPhase(longNote, tailStart)).toBe(true);
    expect(isTailPhase(longNote, 14.9)).toBe(true);
    expect(isTailPhase(longNote, 15)).toBe(false);
    expect(isTailPhase(eventById('m1-1'), 0.9)).toBe(false);
  });
});

describe('单一时钟', () => {
  it('按锚点直接计算拍位，暂停冻结、继续不重置、停止回到 0', () => {
    let now = 0;
    const clock = createLayeredClock({ bpm: 120, totalBeats: 8, now: () => now });
    expect(clock.readBeat()).toBe(0);
    clock.play();
    now = 1;
    expect(clock.readBeat()).toBeCloseTo(2, 8);
    clock.pause();
    now = 5;
    expect(clock.readBeat()).toBeCloseTo(2, 8);
    expect(clock.readSnapshot().status).toBe('paused');
    clock.play();
    now = 6;
    expect(clock.readBeat()).toBeCloseTo(4, 8);
    clock.stop();
    expect(clock.readSnapshot().status).toBe('idle');
    expect(clock.readBeat()).toBe(0);
  });

  it('读取频率不影响拍位，改速与跳转都重建锚点且不产生漂移', () => {
    let now = 100;
    const clock = createLayeredClock({ bpm: 60, totalBeats: 16, now: () => now });
    clock.play();
    for (let index = 0; index < 30; index++) {
      now += 0.1;
      clock.readBeat();
    }
    expect(clock.readBeat()).toBeCloseTo(3, 8);

    clock.setBpm(120);
    expect(clock.readBeat()).toBeCloseTo(3, 8);
    now += 0.5;
    expect(clock.readBeat()).toBeCloseTo(4, 8);

    clock.seek(10);
    now += 0.25;
    expect(clock.readBeat()).toBeCloseTo(10.5, 8);

    clock.seek(99);
    expect(clock.readBeat()).toBe(16);
    clock.pause();
    clock.play();
    expect(clock.readSnapshot().status).toBe('playing');
    expect(clock.readBeat()).toBe(0);
  });

  it('captureAnchor 用同一时刻给出拍位与时间，reanchor 在取值域切换后保留拍位', () => {
    let now = 5;
    const clock = createLayeredClock({ bpm: 120, totalBeats: 8, now: () => now });
    clock.play();
    now = 6;
    const anchor = clock.captureAnchor();
    expect(anchor.beat).toBeCloseTo(2, 8);
    expect(anchor.time).toBe(6);
    expect(anchor.bpm).toBe(120);
    expect(beatToTime(2, anchor)).toBe(6);

    clock.pause();
    now = 1000;
    clock.reanchor(2);
    clock.play();
    now = 1001;
    expect(clock.readBeat()).toBeCloseTo(4, 8);
  });

  it('订阅者在离散状态变化时收到通知', () => {
    const now = 0;
    const clock = createLayeredClock({ bpm: 120, totalBeats: 4, now: () => now });
    let calls = 0;
    const unsubscribe = clock.subscribe(() => { calls += 1; });
    clock.play();
    clock.seek(1);
    clock.pause();
    clock.stop();
    unsubscribe();
    clock.play();
    expect(calls).toBe(4);
  });
});

describe('旋律与节拍器共用时钟锚点', () => {
  it('从锚点换算 when，跳过长音中段时裁剪剩余时值并跳过休止符', () => {
    const anchor = { beat: 13, time: 20, bpm: 60 };
    const plan = buildMelodyPlan(score.events, anchor);
    expect(plan).toHaveLength(1);
    expect(plan[0].eventId).toBe('m4-1');
    expect(plan[0].when).toBe(20);
    expect(plan[0].durationSeconds).toBeCloseTo(2, 8);
    expect(plan[0].remainingBeats).toBe(2);
    expect(plan[0].clipped).toBe(true);
    expect(plan[0].midi).toBe(degreeToMidi(eventById('m4-1')));
  });

  it('旋律与节拍器都由 beatToTime 计算，节拍器首拍为重音', () => {
    const anchor = { beat: 0, time: 10, bpm: 120 };
    const melody = buildMelodyPlan(score.events, anchor);
    const clicks = buildMetronomePlan(anchor, 16, 4);
    expect(melody[0].eventId).toBe('m1-1');
    expect(melody[0].when).toBe(10);
    expect(clicks[0]).toMatchObject({ beat: 0, beatInMeasure: 1, downbeat: true, when: 10 });
    expect(clicks[4]).toMatchObject({ beat: 4, beatInMeasure: 1, downbeat: true, when: 12 });
    expect(clicks[1].when).toBeCloseTo(10.5, 8);
    expect(clicks).toHaveLength(16);
    expect(clicks.filter(click => click.downbeat).map(click => click.beat)).toEqual([0, 4, 8, 12]);
    expect(melody[melody.length - 1].when).toBeCloseTo(beatToTime(12, anchor), 8);
  });

  it('节拍器从中途拍位之后的下一个整拍开始，不补发已过去的拍点', () => {
    const clicks = buildMetronomePlan({ beat: 2.2, time: 5, bpm: 120 }, 5, 4);
    expect(clicks[0]).toMatchObject({ beat: 3, beatInMeasure: 4, downbeat: false });
    expect(clicks[0].when).toBeCloseTo(5.4, 8);
    expect(clicks).toHaveLength(2);
  });
});
