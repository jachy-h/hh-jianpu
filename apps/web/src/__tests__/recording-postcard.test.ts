import { describe, expect, it } from 'vitest';
import { calculateNoteBoundingBox, parse } from '@hh-jianpu/core';
import { centerPostcardLines } from '../components/Player/result-templates/postcardHorizontalLayout';
import { isResultStyle } from '../components/Player/recordingResultPreference';
import { createPostcardScore, POSTCARD_EXPORT_SCALE, POSTCARD_FOOTER_HEIGHT, POSTCARD_HEIGHT, POSTCARD_NOTE_SIZE, POSTCARD_POSTER_WIDTH, POSTCARD_SCORE_TOP, POSTCARD_WIDTH } from '../components/Player/result-templates/postcardScore';

const FOUR_MEASURES = '1 1 5 5 | 6 6 5 - | 4 4 3 3 | 2 2 1 - |';

function parseScore(source: string) {
  const { score, errors } = parse(source);
  expect(errors).toEqual([]);
  if (!score) throw new Error('测试谱面解析失败');
  return score;
}

describe('练习结算明信片', () => {
  it('保留原来的海报偏好并接受两个组合选项', () => {
    for (const style of ['xiao', 'harmonica', 'xiao-postcard', 'harmonica-postcard']) {
      expect(isResultStyle(style)).toBe(true);
    }
    expect(isResultStyle('postcard')).toBe(false);
  });

  it('可在加宽后的右栏按四列显示 12 个小节和歌词', () => {
    const line = `Q ${FOUR_MEASURES}\nC 一 闪 一 闪 亮 晶 晶 满 天 都 是 小 星 星`;
    const score = parseScore([line, line, line].join('\n'));
    const excerpt = createPostcardScore(score, 16);
    expect(excerpt).toMatchObject({ start: 0, count: 12, total: 12 });
    expect(excerpt?.layout.lines.map(line => line.measures.length)).toEqual([4, 4, 4]);
    expect(excerpt?.layout.lines[0].measures[0].lyrics?.[0].text).toBe('一');
  });

  it('长谱从本次练习起点的小节开始，保留变拍与原小节编号', () => {
    const line = `Q ${FOUR_MEASURES}`;
    const score = parseScore([line, 'Q @3/4@ 1 1 5 | @4/4@ 1 2 3 4 |', ...Array(18).fill(line)].join('\n'));
    const excerpt = createPostcardScore(score, 18);
    expect(excerpt).toMatchObject({ start: 4, total: 78 });
    expect(excerpt?.score.metadata.timeSignature.beats).toBe(3);
    expect(excerpt?.score.measures[0].number).toBe(5);
    expect(excerpt?.count).toBeLessThan(78);
  });

  it('单小节过宽时不截断音符', () => {
    const score = parseScore(`Q ${Array(16).fill('#1//').join(' ')} |`);
    expect(createPostcardScore(score)).toBeNull();
  });
  it('低八度和减时线下方的歌词基线对齐，并给相邻谱行留出空间', () => {
    const dense = "Q 2,/ 3,/ 2,/ 1,/ 6, 1/ 2/ |\nC 忆 不 会 苍 老 何 惧";
    const score = parseScore(Array(4).fill(dense).join('\n'));
    for (const desktop of [false, true]) {
      const excerpt = createPostcardScore(score, undefined, desktop);
      expect(excerpt?.layout.lines.length).toBeGreaterThan(1);
      const first = excerpt!.layout.lines[0];
      const baselines = new Set(first.measures.flatMap(measure => measure.lyrics ?? []).map(lyric => lyric.y));
      const lyricBaseline = [...baselines][0];
      expect(baselines.size).toBe(1);
      const glyphBottom = Math.max(...first.measures.flatMap(measure => measure.notes).map(({ note, x, y }) =>
        calculateNoteBoundingBox(note, POSTCARD_NOTE_SIZE, x, y).vertical.bottom));
      expect(lyricBaseline - POSTCARD_NOTE_SIZE * 0.85 * 0.85).toBeGreaterThanOrEqual(glyphBottom + 3.99);
      expect(excerpt!.layout.lines[1].y).toBeGreaterThan(lyricBaseline + 8);
    }
  });

  it('桌面长谱在固定 15:8 画幅内节选，每行按实际内容最多四小节', () => {
    const score = parseScore(`Q ${FOUR_MEASURES.repeat(20)}1 2 3 4 |`);
    const desktop = createPostcardScore(score, 20, true);
    expect(desktop).toMatchObject({ start: 5, total: 81 });
    expect(desktop!.count).toBeLessThan(81);
    expect(POSTCARD_WIDTH / (POSTCARD_WIDTH + POSTCARD_POSTER_WIDTH)).toBe(0.6);
    expect((POSTCARD_WIDTH + POSTCARD_POSTER_WIDTH) / POSTCARD_HEIGHT).toBe(15 / 8);
    expect([(POSTCARD_WIDTH + POSTCARD_POSTER_WIDTH) * POSTCARD_EXPORT_SCALE, POSTCARD_HEIGHT * POSTCARD_EXPORT_SCALE])
      .toEqual([3240, 1728]);
    expect(desktop!.layout.height * desktop!.scale).toBeLessThanOrEqual(POSTCARD_HEIGHT - POSTCARD_SCORE_TOP - POSTCARD_FOOTER_HEIGHT);
    const lines = desktop!.layout.lines;
    expect(lines.every(line => line.measures.length <= 4)).toBe(true);
    expect(lines.flatMap(line => line.measures).every(measure => measure.x >= 0 && measure.x + measure.width <= POSTCARD_WIDTH)).toBe(true);
  });

  it('桌面密集短音符按实际小节宽度换行，非末行可少于设置列数', () => {
    const dense = '1//2//3//4// 5//6//7//1// |';
    const score = parseScore([
      '---', '标题：密集双声部', '拍号：2/4', '---',
      `Q[upper] ${dense} ${Array(10).fill('1 2 |').join(' ')}`,
      `Q[lower] ${Array(11).fill('1 2 |').join(' ')}`,
    ].join('\n'));
    const excerpt = createPostcardScore(score, undefined, true)!;
    expect(excerpt).toMatchObject({ start: 0, count: 11, total: 11 });
    const counts = excerpt.layout.lines.map(line => line.measures.length);
    expect(counts).toEqual([3, 4, 4]);
    expect(counts[0]).toBeLessThan(4);
    const [denseMeasure, sparseMeasure] = excerpt.layout.lines[0].measures;
    expect(denseMeasure.width).toBeGreaterThan(sparseMeasure.width);
    expect(excerpt.layout.lines.flatMap(line => line.measures).map(measure => measure.measure.number))
      .toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11]);
    expect(excerpt.layout.lines.flatMap(line => [...line.measures, ...(line.secondaryMeasures ?? [])])
      .every(measure => measure.x >= 0 && measure.x + measure.width <= POSTCARD_WIDTH)).toBe(true);
  });

  it('让窄谱适度展开并整块居中，同时限制长音的间距增量', () => {
    const score = parseScore('Q 1/ 2/ 3 5 6 | 3 - - - |\nC 一 二 三 四 五 六');
    const excerpt = createPostcardScore(score, undefined, true)!;
    const line = excerpt.layout.lines[0];
    const [first, last] = line.measures;
    expect(first.x + last.x + last.width).toBeCloseTo(excerpt.layout.width);
    const lyric = first.lyrics?.[0];
    expect(lyric?.x).toBe(first.notes[0].x);
    expect(excerpt.layout.allNotes[0].x).toBe(first.notes[0].x);

    const narrowMeasure = {
      ...last, x: 8, width: 240,
      notes: last.notes.map((note, index) => ({ ...note, x: 30 + index * 60 })),
    };
    const [centered] = centerPostcardLines([{ ...line, measures: [narrowMeasure] }], 720, 1);
    const measure = centered.measures[0];
    expect(measure.x * 2 + measure.width).toBeCloseTo(720);
    expect(measure.width).toBeCloseTo(336);
    expect(measure.notes[1].x - measure.notes[0].x).toBeCloseTo(84);
    expect(measure.notes[0].y).toBe(narrowMeasure.notes[0].y);
  });

  it('可切换到指定小节，保留变拍，曲尾沿用相同列宽', () => {
    const line = `Q ${FOUR_MEASURES}`;
    const score = parseScore([line, 'Q @3/4@ 1 1 5 | @4/4@ 1 2 3 4 |', ...Array(8).fill(line), 'Q 1 2 3 4 |'].join('\n'));
    for (const desktop of [false, true]) {
      const middle = createPostcardScore(score, 0, desktop, 4);
      expect(middle).toMatchObject({ start: 4, total: 39 });
      expect(middle?.score.metadata.timeSignature.beats).toBe(3);
      const end = createPostcardScore(score, 0, desktop, 34);
      expect(end).toMatchObject({ start: 34, count: 5, total: 39 });
      expect(end?.layout.lines[0].measures[0].measure.number).toBe(35);
      const visibleMeasures = end?.layout.lines.flatMap(row => row.measures);
      expect(visibleMeasures?.[4].measure.number).toBe(39);
    }
  });

  it('选中的小节过宽时不会自动替换成其他小节', () => {
    const score = parseScore(`Q 1 2 3 4 | ${Array(16).fill('#1//').join(' ')} | 4 3 2 1 |`);
    expect(createPostcardScore(score, 0, true, 1)).toBeNull();
    expect(createPostcardScore(score, 0, true, 2)).toMatchObject({ start: 2, count: 1 });
  });
});
