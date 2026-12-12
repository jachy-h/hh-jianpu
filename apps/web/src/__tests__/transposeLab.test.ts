import { describe, expect, it } from 'vitest';
import { getScoreVoices, KEY_SEMITONE_OFFSET, noteToAbsoluteMidi, parse, type KeyName, type Score } from '@hh-jianpu/core';
import { createTransposeLabPreview, getTransposeDistances, parseTransposeLabScore } from '../utils/transposeLab';

function scoreFrom(source: string): Score {
  const result = parse(source);
  expect(result.errors).toEqual([]);
  if (!result.score) throw new Error('测试曲谱无法解析');
  return result.score;
}

const score = scoreFrom(`---
标题：双声部测试
调号：C
拍号：4/4
---

Q[upper] 1 2 #3 5 ||
Q[lower] 1, 0 5/6/ 1' ||`);

function pitches(preview: Score) {
  const offset = KEY_SEMITONE_OFFSET[preview.metadata.key];
  return getScoreVoices(preview).map(voice => voice.measures.flatMap(measure =>
    measure.notes.flatMap(note => note.type === 'note' ? [noteToAbsoluteMidi(note, offset)] : [])));
}

describe('移调与调号转换', () => {
  it('为相同的目标允许两个移调方向，默认取绝对值较小的方向', () => {
    expect(getTransposeDistances('C', 'D')).toEqual({ up: 2, down: -10, preferred: 'up' });
    expect(getTransposeDistances('C', 'Bb')).toEqual({ up: 10, down: -2, preferred: 'down' });
    expect(getTransposeDistances('C', 'F#')).toEqual({ up: 6, down: -6, preferred: 'up' });
    expect(getTransposeDistances('Db', 'C#')).toEqual({ up: 0, down: 0, preferred: 'up' });
    expect(getTransposeDistances('C', 'C')).toEqual({ up: 0, down: 0, preferred: 'up' });
  });

  it('从 C 到 D 的升调与降调到达同名调号但相差一个八度', () => {
    const higher = createTransposeLabPreview(score, 'D', 'transpose', 'up');
    const lower = createTransposeLabPreview(score, 'D', 'transpose', 'down');
    expect(pitches(higher)[0]?.slice(0, 2)).toEqual([62, 64]);
    expect(pitches(lower)[0]?.slice(0, 2)).toEqual([50, 52]);
    expect(higher.metadata.key).toBe('D');
    expect(lower.metadata.key).toBe('D');
    expect(higher.measures[0]?.notes[0]).toMatchObject({ pitch: 1, octave: 0 });
    expect(lower.measures[0]?.notes[0]).toMatchObject({ pitch: 1, octave: -1 });
  });

  it('C 降至 B♭ 保留目标调号拼写，首音是 B♭3；等音换写不移调', () => {
    const lower = createTransposeLabPreview(score, 'Bb', 'transpose', 'down');
    expect(lower.metadata.key).toBe('Bb');
    expect(pitches(lower)[0]?.[0]).toBe(58);
    const enharmonic = createTransposeLabPreview(lower, 'A#', 'transpose', 'up');
    expect(enharmonic.metadata.key).toBe('A#');
    expect(pitches(enharmonic)).toEqual(pitches(lower));
  });

  it('保持音高时把 C 调的 1、2 记成 D 调的低音 ♭7、1，不改变原谱', () => {
    const before = JSON.stringify(score);
    const preview = createTransposeLabPreview(score, 'D', 'rewrite-key', 'down');
    expect(preview.measures[0]?.notes[0]).toMatchObject({ pitch: 7, octave: -1, accidental: 'flat' });
    expect(preview.measures[0]?.notes[1]).toMatchObject({ pitch: 1, octave: 0 });
    expect(pitches(preview)).toEqual(pitches(score));
    expect(JSON.stringify(score)).toBe(before);
  });

  it('所有调号和方向都保持两声部的节奏、小节与非音符元素', () => {
    const rhythm = (data: Score) => getScoreVoices(data).map(voice => voice.measures.map(measure => ({
      ...measure,
      notes: measure.notes.map(note => note.type === 'note' ? {
        type: note.type, duration: note.duration, hasSpaceBefore: note.hasSpaceBefore,
      } : note),
    })));
    for (const key of Object.keys(KEY_SEMITONE_OFFSET) as KeyName[]) {
      const distances = getTransposeDistances(score.metadata.key, key);
      for (const direction of ['up', 'down'] as const) {
        const shifted = createTransposeLabPreview(score, key, 'transpose', direction);
        expect(shifted.metadata.key).toBe(key);
        expect(pitches(shifted)).toEqual(pitches(score).map(voice => voice.map(midi => midi + distances[direction])));
        expect(rhythm(shifted)).toEqual(rhythm(score));

        const rewritten = createTransposeLabPreview(shifted, 'Db', 'rewrite-key', direction);
        expect(rewritten.metadata.key).toBe('Db');
        expect(pitches(rewritten)).toEqual(pitches(shifted));
        expect(rhythm(rewritten)).toEqual(rhythm(score));
      }
    }
  });
});

describe('所选曲谱的只读预览', () => {
  it('两份原调不同的谱共用目标调号和方向，但分别计算音高', () => {
    const chosen = scoreFrom('调号：A\n拍号：4/4\nQ 1 2 3 5 ||');
    const exampleDown = createTransposeLabPreview(score, 'D', 'transpose', 'down');
    const chosenDown = createTransposeLabPreview(chosen, 'D', 'transpose', 'down');
    expect(pitches(exampleDown)[0]?.[0]).toBe(50); // C4 - 10
    expect(pitches(chosenDown)[0]?.[0]).toBe(62); // A4 - 7
    expect(pitches(createTransposeLabPreview(chosen, 'D', 'transpose', 'up'))[0]?.[0]).toBe(74); // A4 + 5
    expect(pitches(createTransposeLabPreview(chosen, 'D', 'rewrite-key', 'up'))).toEqual(pitches(chosen));
    expect(pitches(createTransposeLabPreview(score, 'D', 'rewrite-key', 'up'))).toEqual(pitches(score));
  });

  it('空谱和全休止谱给出提示，有效源谱保留其原调', () => {
    for (const source of ['', 'Q 0 0 0 0 ||']) {
      expect(parseTransposeLabScore(source)).toMatchObject({ score: null, error: expect.any(String) });
    }
    expect(parseTransposeLabScore('调号：G\nQ 1 2 3 4 ||')).toMatchObject({ score: { metadata: { key: 'G' } }, error: null });
  });
});
