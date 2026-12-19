import { describe, expect, it } from 'vitest';
import { parse } from '@hh-jianpu/core';
import { isPartialRecording, scoreRecording } from '../services/recordingScore';
import {
  MIN_RECORDING_COMPLETENESS,
  RECORDING_TOO_SHORT_COPY,
  formatRecordingCompleteness,
  isRecordingTooShort,
  recordingCompletenessLabel,
} from '../services/recordingScoreConfig';
import type { PitchSample } from '@hh-jianpu/score-view';

const score = parse('---\n标题：评分测试\n调号：C\n拍号：4/4\n速度：120\n---\nQ 1 2 3 4 |').score!;
const sample = (n: number, m: number): PitchSample => ({ t: n * 0.1, m, b: n, n });

describe('录音评分', () => {
  it('偏差半个音以内计为优秀，半个音到 1.5 个半音计为良好', () => {
    const result = scoreRecording(score, [
      sample(0, 60),
      sample(1, 62.5),
      sample(2, 64.6),
      sample(3, 65.2),
    ])!;
    expect(result.excellentCount).toBe(3);
    expect(result.goodCount).toBe(1);
    expect(result.wrongCount).toBe(0);
    expect(result.excellentPercent).toBe(75);
    expect(result.goodPercent).toBe(25);
    expect(result.wrongPercent).toBe(0);
    expect(result.pitchScore).toBe(93);
    expect(result.total).toBe(93);
    expect(result.grade).toBe('great');
  });

  it('按 0.5 与 1.5 个半音分界统计三档', () => {
    const result = scoreRecording(score, [
      sample(0, 60),
      sample(1, 62.6),
      sample(2, 65.5),
      sample(3, 66.6),
    ])!;
    expect(result.excellentCount).toBe(1);
    expect(result.goodCount).toBe(2);
    expect(result.wrongCount).toBe(1);
    expect(result.excellentPercent).toBe(25);
    expect(result.goodPercent).toBe(50);
    expect(result.wrongPercent).toBe(25);
    expect(result.total).toBe(70);
    expect(result.grade).toBe('good');
  });

  it('全部优秀时总分 100 并给出 Perfect', () => {
    const result = scoreRecording(score, [sample(0, 60), sample(1, 62.4), sample(2, 63.6), sample(3, 65)])!;
    expect(result.excellentPercent).toBe(100);
    expect(result.goodPercent).toBe(0);
    expect(result.wrongPercent).toBe(0);
    expect(result.total).toBe(100);
    expect(result.practicedNoteCount).toBe(4);
    expect(result.totalNoteCount).toBe(4);
    expect(result.grade).toBe('perfect');
    expect(result.headline).toBe('PERFECT');
  });

  it('全良好按 70 分、全偏差按 40 分加权', () => {
    const good = scoreRecording(score, [sample(0, 60.6), sample(1, 62.6), sample(2, 64.6), sample(3, 65.6)])!;
    expect(good.goodPercent).toBe(100);
    expect(good.total).toBe(70);
    expect(good.grade).toBe('good');

    const wrong = scoreRecording(score, [sample(0, 62), sample(1, 64), sample(2, 66), sample(3, 67)])!;
    expect(wrong.wrongPercent).toBe(100);
    expect(wrong.total).toBe(40);
    expect(wrong.grade).toBe('keep-going');
  });

  it('旧录音缺少进度时沿用音准分', () => {
    const result = scoreRecording(score, [sample(0, 60), sample(1, 62)])!;
    expect(result.practicedNoteCount).toBe(2);
    expect(result.totalNoteCount).toBe(4);
    expect(result.excellentPercent).toBe(100);
    expect(result.pitchScore).toBe(100);
    expect(result.total).toBe(100);
    expect(result.completeness).toBeUndefined();
  });

  it('按录音进度折算音准分，三档比例仍反映有效采样', () => {
    const result = scoreRecording(score, [sample(0, 60), sample(1, 62)], 0.2)!;
    expect(result).toMatchObject({ pitchScore: 100, total: 20, completeness: 0.2, excellentPercent: 100, grade: 'keep-going' });
    expect(isPartialRecording(result)).toBe(true);
    const full = scoreRecording(score, [sample(0, 60), sample(1, 62)], 1)!;
    expect(full.total).toBe(100);
    expect(isPartialRecording(full)).toBe(false);
  });

  it('音准加权后先乘进度，再取整一次', () => {
    const samples = [sample(0, 60), sample(1, 62), sample(2, 64), sample(3, 66)];
    expect(scoreRecording(score, samples, 0.8)).toMatchObject({ pitchScore: 93, completeness: 0.8, total: 74 });
    expect(scoreRecording(score, samples, 0)?.total).toBe(0);
    expect(scoreRecording(score, samples, 2)?.total).toBe(93);
  });

  it('完成度严格低于 20% 时丢弃，正好 20% 仍保留', () => {
    expect(MIN_RECORDING_COMPLETENESS).toBe(0.2);
    expect(isRecordingTooShort(undefined)).toBe(false);
    expect(isRecordingTooShort(0)).toBe(true);
    expect(isRecordingTooShort(0.199)).toBe(true);
    expect(isRecordingTooShort(0.2)).toBe(false);
    expect(isRecordingTooShort(1)).toBe(false);
    expect(formatRecordingCompleteness(1)).toBe('100%');
    expect(formatRecordingCompleteness(0.996)).toBe('99%');
    expect(recordingCompletenessLabel(0.2)).toBe('完整度 20%');
    expect(RECORDING_TOO_SHORT_COPY.title).toBe('本次录音暂不计分');
    expect(RECORDING_TOO_SHORT_COPY.body(0.196)).toContain('19%');
    expect(RECORDING_TOO_SHORT_COPY.body(0.196)).toContain('20%');
    expect(RECORDING_TOO_SHORT_COPY.keyHint).toBe('回车 / 空格');
  });

  it('没有有效音高采样或双声部时不返回评分', () => {
    expect(scoreRecording(score, [])).toBeNull();
    expect(scoreRecording(score, [{ t: 0, m: 60, b: 0 }])).toBeNull();
    const duet = parse('Q[upper] 1 2 3 4 |\nQ[lower] 1 0 0 1 |').score!;
    expect(scoreRecording(duet, [sample(0, 60)])).toBeNull();
  });
});
