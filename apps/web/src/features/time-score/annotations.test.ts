import { describe, expect, it } from 'vitest';
import { createLayout, parse, resolveTimeCursor, timeXAt, type ScoreLayout } from '@hh-jianpu/core';
import { activeRhythmBeat, createRhythmMeasures, rhythmBallPosition, rhythmBeatDrawing, RHYTHM_DEPTH, solfegeBaseline, solfegeDistance, solfegeLabel, spaceAnnotations } from './annotations';
import { timeScoreLayout } from './config';
import { SOLFEGE_SAMPLES } from '../solfege-lab/config';

describe('唱名与节奏 Lab', () => {
  it('高音点和连线所在谱行使用相同唱名间距，跨小节仍按拍宽等距', () => {
    const { score } = parse("Q 1' 2 3 - | 0 2 3 4/5/ | 6 7 1 2 |\nQ 1 2 (3 - | 0 2) 3 4/5/ | 6 7 1 2 |");
    const base = createLayout(score!, {
      ...timeScoreLayout(true), width: 1600, noteFontSize: 24, layoutMode: 'time', respectSourceLineBreaks: true,
    });
    const layout = spaceAnnotations(base, true, false);
    const distance = solfegeDistance(layout.allNotes, 24);
    expect(layout.lines).toHaveLength(2);
    for (const { measures } of layout.lines) {
      expect(measures[0].notes[0].y - solfegeBaseline(measures, distance)).toBeCloseTo(distance);
      for (const [index, next] of measures.slice(1).entries()) {
        const time = measures[index].timeGeometry!;
        expect(time.anchors).toBeUndefined();
        for (const note of measures[index].notes) {
          expect(note.x).toBeCloseTo(time.originX + (note.startBeat! - time.startBeat) * time.pixelsPerBeat, 8);
        }
        expect(timeXAt(time, time.endBeat)).toBeCloseTo(next.timeGeometry!.originX, 8);
        const midpoint = (time.startBeat + time.endBeat) / 2;
        expect(timeXAt(time, midpoint) - time.originX).toBeCloseTo((midpoint - time.startBeat) * time.pixelsPerBeat, 8);
      }
    }
  });

  it.each([true, false])('换行后同拍对齐，延音和休止仍与播放游标同步（源码换行 %s）', respectSourceLineBreaks => {
    const { score } = parse('Q 1/2/ 3/4/ 5 - | 0 1/2/ 3/4/ 5/6/ |\nQ 1/2/ 3/4/ 5 - | 0 1 - 0 |');
    const layout = createLayout(score!, {
      ...timeScoreLayout(false), width: 1200, noteFontSize: 24, layoutMode: 'time',
      measuresPerLine: respectSourceLineBreaks ? undefined : 2, respectSourceLineBreaks,
    });
    expect(layout.lines).toHaveLength(2);
    const [first, second] = layout.lines;
    for (const [index, measure] of first.measures.entries()) {
      const other = second.measures[index];
      expect(other.x).toBeCloseTo(measure.x);
      expect(other.notes[0].x - other.x).toBeCloseTo(measure.notes[0].x - measure.x);
      expect(other.notes[0].x).toBeCloseTo(measure.notes[0].x);
    }
    for (const { measures: [a, b] } of layout.lines) {
      const beat = a.timeGeometry!.pixelsPerBeat;
      expect(beat).toBeLessThan(46.8);
      expect(b.timeGeometry!.pixelsPerBeat).toBeCloseTo(beat);
      expect(b.timeGeometry!.originX - a.timeGeometry!.originX).toBeCloseTo(
        (a.timeGeometry!.endBeat - a.timeGeometry!.startBeat) * beat, 8,
      );
      for (const measure of [a, b]) {
        const time = measure.timeGeometry!;
        expect(time.anchors).toBeUndefined();
        for (const note of measure.notes) {
          expect(note.x).toBeCloseTo(time.originX + (note.startBeat! - time.startBeat) * beat, 8);
          expect(resolveTimeCursor(layout, measure.measure.number, note.startBeat!)?.x).toBeCloseTo(note.x);
        }
      }
    }
  });

  it.each(SOLFEGE_SAMPLES)('示例「$name」可直接解析', ({ source }) => {
    const result = parse(source);
    expect(result.errors).toEqual([]);
    expect(result.score?.measures.length).toBeGreaterThan(0);
  });

  it('唱名按音级显示，保留变音记号并略过休止和延音', () => {
    const { score } = parse('Q #4 b7 0 1 - |');
    expect(score?.measures[0].notes.map(solfegeLabel)).toEqual(['fa♯', 'si♭', undefined, 'do', undefined]);
  });

  it('按小节拍号分拍，在附点、休止和延音的时值结束处标箭头', () => {
    const { score } = parse('Q 1. 0/ 2 - | @6/8@ 1/ 2/ 3/ 4/ 5/ 6/ ||');
    if (!score) throw new Error('示例必须可解析');
    const layout = createLayout(score, { layoutMode: 'time' });
    const [first, second] = createRhythmMeasures(score, layout);
    expect(first.beats.map(beat => beat.arrows.map(arrow => [arrow.phase, arrow.rest]))).toEqual([
      [], [[0.5, false], [1, true]], [], [[1, false]],
    ]);
    expect(second.beats.map(beat => beat.start)).toEqual([4, 4.5, 5, 5.5, 6, 6.5]);
    expect(activeRhythmBeat(second, {
      measureNumber: 2, writtenBeat: 4.5, playbackBeat: 12.5, occurrence: 3, session: 1,
    })).toBe(1);
  });

  it('绘制右下与右上箭头，跨拍长音只在持续时值的结束处落箭头', () => {
    const { score } = parse('拍号: 2/4\nQ 3/5/ 6/6//5// | 6/.3// 2 | 6/3. | 2//1//6. ||');
    if (!score) throw new Error('示例必须可解析');
    const [eighths, dotted, held, sixteenths] = createRhythmMeasures(score, createLayout(score, { layoutMode: 'time' }));
    expect(eighths.beats.map(beat => beat.arrows.map(arrow => arrow.phase))).toEqual([[0.5, 1], [0.5, 0.75, 1]]);
    expect(dotted.beats.map(beat => beat.arrows.map(arrow => arrow.phase))).toEqual([[0.75, 1], [1]]);
    expect(held.beats.map(beat => beat.arrows.map(arrow => arrow.phase))).toEqual([[0.5], [1]]);
    expect(sixteenths.beats.map(beat => beat.arrows.map(arrow => arrow.phase))).toEqual([[0.25, 0.5], [1]]);

    const { arrows } = rhythmBeatDrawing(eighths.beats[0]);
    const [down, up] = arrows.map(arrow => {
      const [[tipX, tipY], [leftX, leftY], [rightX, rightY]] = arrow.points.split(' ').map(point => point.split(',').map(Number));
      expect(tipX).toBeGreaterThan((leftX + rightX) / 2);
      return { tipY, baseY: (leftY + rightY) / 2 };
    });
    expect(down.tipY).toBe(RHYTHM_DEPTH);
    expect(down.tipY).toBeGreaterThan(down.baseY);
    expect(up.tipY).toBe(0);
    expect(up.tipY).toBeLessThan(up.baseY);
  });

  it('节奏线按实际时值铺满时值坐标，相邻拍首尾相接', () => {
    const { score } = parse('Q 3/5/ #4 2 - | 1/ ||');
    if (!score) throw new Error('示例必须可解析');
    const layout = createLayout(score, { layoutMode: 'time' });
    expect(layout.lines).toHaveLength(1);
    const [first, second] = createRhythmMeasures(score, layout);
    const beats = [...first.beats, ...second.beats];
    const beatWidth = layout.lines[0].measures[0].timeGeometry?.pixelsPerBeat;
    if (!beatWidth) throw new Error('示例必须有时值坐标');

    expect(beats).toHaveLength(5);
    [1, 1, 1, 1, 0.5].forEach((duration, index) => {
      expect(beats[index].x2 - beats[index].x1).toBeCloseTo(duration * beatWidth);
      if (index > 0) expect(beats[index].x1).toBeCloseTo(beats[index - 1].x2);
    });
    expect(beats[0].x1).toBeCloseTo(layout.allNotes[0].x);
    const [eighthArrow] = rhythmBeatDrawing(first.beats[0]).arrows;
    expect(Number(eighthArrow.points.split(',')[0])).toBeCloseTo(layout.allNotes[1].x);
  });

  it('不同音符密度和变拍的时值排版中，每拍宽度都等于时值乘每拍像素', () => {
    const { score } = parse(`Q 1 2 - - | 1/2/3/4/5/6/7/1'/ | @6/8@ 1/2/3/4/5/6/ ||`);
    if (!score) throw new Error('示例必须可解析');
    const layout = createLayout(score, { layoutMode: 'time', measuresPerLine: 2 });
    const measures = layout.lines.flatMap(line => line.measures);
    const rhythms = createRhythmMeasures(score, layout);
    expect(rhythms).toHaveLength(3);
    for (const rhythm of rhythms) {
      const time = measures.find(measure => measure.measure.number === rhythm.number)?.timeGeometry;
      if (!time) throw new Error('每小节都必须有时值坐标');
      expect(rhythm.beats).not.toHaveLength(0);
      expect(rhythm.beats[0].x1).toBeCloseTo(time.originX);
      for (const [index, beat] of rhythm.beats.entries()) {
        expect(beat.x2 - beat.x1).toBeCloseTo((beat.end - beat.start) * time.pixelsPerBeat);
        if (index > 0) expect(beat.x1).toBeCloseTo(rhythm.beats[index - 1].x2);
      }
    }
  });

  it('小球在相同时间内沿两段斜线走过相同距离，半拍结束于折点', () => {
    const { score } = parse('Q 1 2 3 4 | 5/ ||');
    if (!score) throw new Error('示例必须可解析');
    const [first, second] = createRhythmMeasures(score, createLayout(score, { layoutMode: 'time' }));
    const beat = first.beats[0];
    const points = [0, 0.25, 0.5, 0.75, 1].map(position => rhythmBallPosition(beat, position));
    const quarterDistance = Math.hypot((beat.x2 - beat.x1) / 4, RHYTHM_DEPTH / 2);
    expect(points.map(point => point.y)).toEqual([0, RHYTHM_DEPTH / 2, RHYTHM_DEPTH, RHYTHM_DEPTH / 2, 0]);
    points.slice(1).forEach((point, index) => {
      expect(Math.hypot(point.x - points[index].x, point.y - points[index].y)).toBeCloseTo(quarterDistance);
    });
    const halfBeat = second.beats[0];
    expect(rhythmBallPosition(halfBeat, halfBeat.end)).toEqual({ x: halfBeat.x2, y: RHYTHM_DEPTH });
  });

  it('弹性间距下的节奏线折点、小球、箭头和播放竖线使用同一横坐标', () => {
    const score = parse('Q 1/ 5/// 6//. 2 3 4 |').score!;
    const layout = createLayout(score, { layoutMode: 'time', timeSpacing: 'elastic', noteFontSize: 24 });
    const measure = layout.lines[0].measures[0];
    const geometry = measure.timeGeometry!;
    const [first] = createRhythmMeasures(score, layout);
    const beat = first.beats[0];
    const { path, arrows } = rhythmBeatDrawing(beat);
    const shortNoteEnd = measure.notes[2];
    const x = shortNoteEnd.x;
    expect(x).not.toBeCloseTo(beat.x1 + (beat.x2 - beat.x1) * 0.625);
    expect(resolveTimeCursor(layout, 1, 0.625)?.x).toBeCloseTo(x);
    expect(rhythmBallPosition(beat, 0.5625).x).toBeCloseTo(timeXAt(geometry, 0.5625));
    expect(rhythmBallPosition(beat, 0.625).x).toBeCloseTo(x);
    expect(Number(arrows.find(arrow => arrow.phase === 0.625)?.points.split(',')[0])).toBeCloseTo(x);
    expect(path).toContain(`L ${x} 13.5`);
  });

  it('普通和密集唱名均共用基线', () => {
    const widths = new Map([['do', 20], ['re', 18], ['mi', 19], ['fa', 17]]);
    const options = { layoutMode: 'time', noteFontSize: 18, width: 800 } as const;
    const regular = parse('Q 1 2 3 4 | 1 2 3 4 |').score!;
    const dense = parse('Q 1/2/3/4/ 1/2/3/4/ |').score!;
    const raisedCount = (layout: ScoreLayout) => layout.allNotes.filter(note => note.compact?.raisedLabel).length;
    expect(raisedCount(createLayout(regular, { ...options, ...timeScoreLayout(true) }))).toBe(0);
    expect(raisedCount(createLayout(regular, { ...options, ...timeScoreLayout(true, widths) }))).toBe(0);
    expect(raisedCount(createLayout(dense, { ...options, ...timeScoreLayout(true, widths) }))).toBe(0);
  });

  it('时值排版开启唱名后基础拍宽一致，节奏球和播放线仍与起音对齐', () => {
    const score = parse('Q 1/ 5/// 6//. 2 3 4 | 1 2 3 4 |').score!;
    const config = { ...timeScoreLayout(true), width: 390, noteFontSize: 24, layoutMode: 'time' } as const;
    const layout = createLayout(score, config);
    const measure = layout.lines[0].measures[0];
    expect(layout.lines.flatMap(line => line.measures).every(item =>
      item.timeGeometry?.pixelsPerBeat === measure.timeGeometry?.pixelsPerBeat)).toBe(true);
    const [first] = createRhythmMeasures(score, layout);
    const [beat] = first.beats;
    for (const note of measure.notes.slice(0, 3)) {
      expect(resolveTimeCursor(layout, 1, note.startBeat!)?.x).toBeCloseTo(note.x, 8);
      expect(rhythmBallPosition(beat, note.startBeat!).x).toBeCloseTo(note.x, 8);
    }
  });

  it('联谱唱名与歌词各自保留空间，两声部共享拍线', () => {
    const { score } = parse(SOLFEGE_SAMPLES[2].source);
    if (!score) throw new Error('示例必须可解析');
    const base = createLayout(score, { layoutMode: 'time', measuresPerLine: 1 });
    const annotated = spaceAnnotations(base, true, true);
    expect(spaceAnnotations(base, false, false)).toBe(base);
    expect(annotated.allNotes.map(note => note.x)).toEqual(base.allNotes.map(note => note.x));
    const line = annotated.lines[0];
    expect(line.secondaryMeasures?.[0].y).toBeGreaterThan(line.measures[0].lyrics?.[0].y ?? 0);
    const [first, second] = createRhythmMeasures(score, annotated);
    expect(first.y).toBeGreaterThan(line.y + line.height);
    expect(second.y).toBeGreaterThan(annotated.lines[1].y + annotated.lines[1].height);
    expect(first.beats[0].arrows.map(arrow => arrow.rest)).toEqual([false, false]);
  });
});
