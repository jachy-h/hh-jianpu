import { describe, it, expect } from 'vitest';
import { tokenize } from '../parser/tokenizer';
import { parse } from '../parser/index';
import { getMeasureTimeSignatures } from '../music';
import type { Measure } from '../types/index';
import { createPlaybackMeasures } from '../player/position';
import { createMetronomeClicks } from '../player/metronome';
import { scoreToSource } from '../parser/transpose';

const source = (body: string, time = '4/4'): string => `---
拍号：${time}
---
${body}`;

describe('变拍号标记', () => {
  it('识别行内 @3/4@ 标记', () => {
    const tokens = tokenize('1 2 3 4 | @3/4@ 1 2 3 |')
      .filter(token => token.type !== 'NEWLINE' && token.type !== 'EOF');
    const marker = tokens.find(token => token.type === 'TIME_SIGNATURE');
    expect(marker?.value).toBe('3/4');
    expect(tokens.filter(token => token.type === 'NOTE')).toHaveLength(7);
  });

  it('标记前后不要求空格，并支持全角斜杠', () => {
    const tokens = tokenize('|@3／4@1 2 3|')
      .filter(token => token.type !== 'NEWLINE' && token.type !== 'EOF');
    expect(tokens.find(token => token.type === 'TIME_SIGNATURE')?.value).toBe('3/4');
  });

  it('@3/4@5 解析为标记后紧跟音符 5', () => {
    const tokens = tokenize('@3/4@5 |')
      .filter(token => token.type !== 'NEWLINE' && token.type !== 'EOF');
    expect(tokens[0].type).toBe('TIME_SIGNATURE');
    expect(tokens[1].type).toBe('NOTE');
    expect(tokens[1].value).toBe('5');
  });

  it('歌词中的 @3/4@ 保持原样', () => {
    const tokens = tokenize('C 唱 @3/4@\n');
    expect(tokens.some(token => token.type === 'TIME_SIGNATURE')).toBe(false);
    expect(tokens.find(token => token.type === 'LYRICS_TEXT')?.value).toContain('@3/4@');
  });
});

describe('变拍号解析与时值校验', () => {
  it('同一首谱子内按小节切换 4/4、3/4、4/4', () => {
    const result = parse(source('Q 1 2 3 4 | @3/4@ 1 2 3 | @4/4@ 1 2 3 4 |'));
    expect(result.errors).toEqual([]);
    expect(result.score?.measures.map(measure => measure.timeSignatureChange)).toEqual([
      undefined,
      { beats: 3, beatValue: 4 },
      { beats: 4, beatValue: 4 },
    ]);
  });

  it('首小节前的标记提升为初始拍号', () => {
    const result = parse(source('@3/4@ 1 2 3 |'));
    expect(result.errors).toEqual([]);
    expect(result.score?.metadata.timeSignature).toEqual({ beats: 3, beatValue: 4 });
    expect(result.score?.measures[0].timeSignatureChange).toBeUndefined();
  });

  it('标记前后无空格也能解析，并支持全角斜杠', () => {
    const result = parse(source('1 2 3 4 |@3／4@1 2 3|'));
    expect(result.errors).toEqual([]);
    expect(result.score?.measures[1].timeSignatureChange).toEqual({ beats: 3, beatValue: 4 });
  });

  it('标记可以写在反复记号之后', () => {
    const result = parse(source('||: 1 2 3 4 :||: @3/4@ 1 2 3 :||'));
    expect(result.errors).toEqual([]);
    expect(result.score?.measures[1].timeSignatureChange).toEqual({ beats: 3, beatValue: 4 });
    expect(result.score?.measures[1].repeatStart).toBe(true);
  });

  it('变拍后按新拍号报告时值错误', () => {
    const result = parse(source('1 2 3 4 | @3/4@ 1 2 3 4 |'));
    expect(result.errors.some(error => error.message.includes('小节 2 时值不符（3/4）'))).toBe(true);
  });

  it('标记本身可以结束上一小节并开始新拍号', () => {
    const result = parse(source('1 2 3 4 @3/4@ 1 2 3 |'));
    expect(result.errors).toEqual([]);
    expect(result.score?.measures).toHaveLength(2);
    expect(result.score?.measures[1].timeSignatureChange).toEqual({ beats: 3, beatValue: 4 });
  });

  it('标记前上一小节不足拍时按原拍号报错', () => {
    const result = parse(source('1 2 @3/4@ 3 4 |'));
    expect(result.errors.some(error => error.message.includes('小节 1 时值不符（4/4）'))).toBe(true);
    expect(result.errors.some(error => error.message.includes('小节 2 时值不符（3/4）'))).toBe(true);
    expect(result.score?.measures[1].timeSignatureChange).toEqual({ beats: 3, beatValue: 4 });
  });

  it('非法拍号值给出明确诊断', () => {
    expect(parse(source('@3/@ 1 2 3 |')).errors.some(error => error.message.includes('拍号格式应为 3/4'))).toBe(true);
    expect(parse(source('@0/4@ 1 2 3 4 |')).errors.some(error => error.message.includes('拍号分子必须大于 0'))).toBe(true);
    expect(parse(source('@3/3@ 1 2 3 |')).errors.some(error => error.message.includes('拍号分母应为 2、4、8 或 16'))).toBe(true);
  });

  it('标记后没有小节时报告诊断', () => {
    const result = parse(source('1 2 3 4 | @3/4@'));
    expect(result.errors.some(error => error.message.includes('变拍号标记后没有小节'))).toBe(true);
  });

  it('双声部各自写标记时保持同步', () => {
    const result = parse(`---
拍号：4/4
---
Q[upper] 1 2 3 4 | @3/4@ 1 2 3 |
Q[lower] 0 0 0 0 | @3/4@ 0 0 0 |`);
    expect(result.errors).toEqual([]);
    expect(result.score?.measures[1].timeSignatureChange).toEqual({ beats: 3, beatValue: 4 });
    expect(result.score?.secondaryVoice?.measures[1].timeSignatureChange).toEqual({ beats: 3, beatValue: 4 });
  });

  it('双声部拍号不一致时报告诊断', () => {
    const result = parse(`---
拍号：4/4
---
Q[upper] 1 2 3 4 | @3/4@ 1 2 3 |
Q[lower] 0 0 0 0 | 0 0 0 0 |`);
    expect(result.errors.some(error => error.message.includes('第 2 小节上下声部拍号必须一致'))).toBe(true);
  });

  it('独立一行的标记同时作用于两个声部', () => {
    const result = parse(`---
拍号：4/4
---
Q[upper] 1 2 3 4 |
Q[lower] 0 0 0 0 |
@3/4@
Q[upper] 1 2 3 |
Q[lower] 0 0 0 |`);
    expect(result.errors).toEqual([]);
    expect(result.score?.measures[1].timeSignatureChange).toEqual({ beats: 3, beatValue: 4 });
    expect(result.score?.secondaryVoice?.measures[1].timeSignatureChange).toEqual({ beats: 3, beatValue: 4 });
  });
});

describe('getMeasureTimeSignatures', () => {
  it('按变化标记继承实际生效的拍号', () => {
    const measures = [
      { number: 1, notes: [], timeSignatureChange: { beats: 3, beatValue: 4 } },
      { number: 2, notes: [] },
      { number: 3, notes: [], timeSignatureChange: { beats: 2, beatValue: 2 } },
    ] as Measure[];
    expect(getMeasureTimeSignatures(measures, { beats: 4, beatValue: 4 })).toEqual([
      { beats: 3, beatValue: 4 },
      { beats: 3, beatValue: 4 },
      { beats: 2, beatValue: 2 },
    ]);
  });

  it('没有变化时全部继承初始拍号', () => {
    const measures = [{ number: 1, notes: [] }, { number: 2, notes: [] }] as Measure[];
    expect(getMeasureTimeSignatures(measures, { beats: 4, beatValue: 4 })).toEqual([
      { beats: 4, beatValue: 4 },
      { beats: 4, beatValue: 4 },
    ]);
  });
});

describe('变拍号节拍器', () => {
  it('按每个小节的实际拍号生成拍点并重置重音', () => {
    const score = parse(source('1 2 3 4 | @3/4@ 1 2 3 | @4/4@ 1 2 3 4 |')).score!;
    const clicks = createMetronomeClicks(score, createPlaybackMeasures(score, null));
    expect(clicks.map(click => click.beat)).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
    expect(clicks.filter(click => click.downbeat).map(click => click.beat)).toEqual([0, 4, 7]);
    expect(clicks.find(click => click.beat === 4)).toMatchObject({
      beatInMeasure: 1,
      beatsPerMeasure: 3,
      downbeat: true,
    });
  });

  it('6/8 每小节生成六个八分音符间隔的拍点', () => {
    const score = parse(source('1/ 2/ 3/ 4/ 5/ 6/ |', '6/8')).score!;
    const clicks = createMetronomeClicks(score, createPlaybackMeasures(score, null));
    expect(clicks.map(click => click.beat)).toEqual([0, 0.5, 1, 1.5, 2, 2.5]);
    expect(clicks.every(click => click.beatsPerMeasure === 6)).toBe(true);
    expect(clicks.filter(click => click.downbeat)).toHaveLength(1);
  });

  it('反复时每个演奏遍次都重置重音', () => {
    const score = parse(source('||: 1 2 3 4 :|| @3/4@ 1 2 3 |')).score!;
    const clicks = createMetronomeClicks(score, createPlaybackMeasures(score, null));
    expect(clicks.filter(click => click.downbeat).map(click => click.beat)).toEqual([0, 4, 8]);
    expect(clicks.find(click => click.beat === 8)).toMatchObject({ beatsPerMeasure: 3, beatInMeasure: 1 });
  });
});

describe('变拍号回写', () => {
  it('单声部往返保留标记且不改变换行', () => {
    const original = source('Q 1 2 3 4 | @3/4@ 1 2 3 | @4/4@ 1 2 3 4 ||');
    const rewritten = scoreToSource(parse(original).score!);
    expect(rewritten).toContain('@3/4@');
    const result = parse(rewritten);
    expect(result.errors).toEqual([]);
    expect(result.score?.measures.map(measure => measure.timeSignatureChange)).toEqual([
      undefined,
      { beats: 3, beatValue: 4 },
      { beats: 4, beatValue: 4 },
    ]);
  });

  it('反复边界回写后仍能解析变拍号', () => {
    const original = source('||: 1 2 3 4 :||: @3/4@ 1 2 3 :||');
    const result = parse(scoreToSource(parse(original).score!));
    expect(result.errors).toEqual([]);
    expect(result.score?.measures[1].timeSignatureChange).toEqual({ beats: 3, beatValue: 4 });
  });

  it('双声部往返保留两侧标记', () => {
    const original = `---
拍号：4/4
---
Q[upper] 1 2 3 4 | @3/4@ 1 2 3 |
Q[lower] 0 0 0 0 | @3/4@ 0 0 0 |`;
    const rewritten = scoreToSource(parse(original).score!);
    const result = parse(rewritten);
    expect(result.errors).toEqual([]);
    expect(result.score?.measures[1].timeSignatureChange).toEqual({ beats: 3, beatValue: 4 });
    expect(result.score?.secondaryVoice?.measures[1].timeSignatureChange).toEqual({ beats: 3, beatValue: 4 });
  });
});
