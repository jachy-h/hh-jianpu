import { describe, expect, it } from 'vitest';
import { readStaffModel } from './model';
import { parse } from '@hh-jianpu/core';

describe('正式播放页五线谱', () => {
  it('为正式页已解析曲谱生成同一份五线谱模型', () => {
    const { score } = parse('调号: C\n拍号: 4/4\nQ 1 1 5 5 | 6 6 5 - |');
    expect(score).not.toBeNull();
    const { model, problem } = readStaffModel(score!);
    expect(problem).toBeUndefined();
    expect(model?.measures).toHaveLength(2);
    expect(model?.measures[0].notes[0].pitch?.key).toBe('c/4');
  });

  it('双声部继续使用简谱并给出原因', () => {
    const { score } = parse('Q[upper] 1 2 3 4 |\nQ[lower] 1 2 3 4 |');
    expect(score?.secondaryVoice).toBeDefined();
    expect(readStaffModel(score!).problem).toContain('双声部');
  });
});
