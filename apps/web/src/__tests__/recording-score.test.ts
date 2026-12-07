import { describe, expect, it } from 'vitest';
import { parse } from '@hh-jianpu/core';
import { scoreRecording } from '../services/recordingScore';
import type { PitchSample } from '@hh-jianpu/score-view';

const score = parse('---\n标题：评分测试\n调号：C\n拍号：4/4\n速度：120\n---\nQ 1 2 3 4 |').score!;
const sample = (n: number, m: number): PitchSample => ({ t: n * 0.1, m, b: n, n });

describe('录音评分', () => {
  it('偏差半个音以内计为优秀，超过则计为有点偏', () => {
    const result = scoreRecording(score, [
      sample(0, 60),
      sample(1, 62.5),
      sample(2, 64.6),
      sample(3, 65.2),
    ])!;
    expect(result.excellentCount).toBe(3);
    expect(result.offCount).toBe(1);
    expect(result.excellentPercent).toBe(75);
    expect(result.offPercent).toBe(25);
    expect(result.total).toBe(90);
    expect(result.grade).toBe('great');
  });

  it('全部优秀时总分 100 并给出 Perfect', () => {
    const result = scoreRecording(score, [sample(0, 60), sample(1, 62.4), sample(2, 63.6), sample(3, 65)])!;
    expect(result.excellentPercent).toBe(100);
    expect(result.offPercent).toBe(0);
    expect(result.total).toBe(100);
    expect(result.practicedNoteCount).toBe(4);
    expect(result.totalNoteCount).toBe(4);
    expect(result.grade).toBe('perfect');
    expect(result.spoken).toBe('Perfect');
  });

  it('中途停止只按已经练习的音计算，不把后半段计入分母', () => {
    // 曲谱有 4 个音，只练了前 2 个；两个都准，应得到满分而不是 50%。
    const result = scoreRecording(score, [sample(0, 60), sample(1, 62)])!;
    expect(result.practicedNoteCount).toBe(2);
    expect(result.totalNoteCount).toBe(4);
    expect(result.excellentPercent).toBe(100);
    expect(result.total).toBe(100);
  });

  it('没有有效音高采样或双声部时不返回评分', () => {
    expect(scoreRecording(score, [])).toBeNull();
    expect(scoreRecording(score, [{ t: 0, m: 60, b: 0 }])).toBeNull();
    const duet = parse('Q[upper] 1 2 3 4 |\nQ[lower] 1 0 0 1 |').score!;
    expect(scoreRecording(duet, [sample(0, 60)])).toBeNull();
  });
});
