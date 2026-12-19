import { parse, scheduleNotes, type PlaybackStatus, type Score } from '@hh-jianpu/core';
import { describe, expect, it, vi } from 'vitest';
import { createTransposeAudition, getTransposeAuditionScore, type AuditionState } from '../utils/transposeAudition';
import { createTransposeLabPreview } from '../utils/transposeLab';

const fixture = (notes = '1 2 3 5') => {
  const parsed = parse(`调号：C\n拍号：4/4\n速度：120\nQ ${notes} ||`);
  expect(parsed.errors).toEqual([]);
  if (!parsed.score) throw new Error('测试谱无效');
  return parsed.score;
};
const example = { section: 'example', side: 'original' } as const;
const converted = { section: 'chosen', side: 'converted' } as const;

function fakePlayback() {
  let callback: (status: PlaybackStatus) => void = () => {};
  let highlight: (index: number, activeIndices?: number[]) => void = () => {};
  const player = {
    setMetronomeEnabled: vi.fn(),
    setStatusChangeCallback: vi.fn((next: typeof callback) => { callback = next; }),
    setNoteHighlightCallback: vi.fn((next: typeof highlight) => { highlight = next; }),
    loadScore: vi.fn((_score: Score) => { callback('idle'); }),
    stop: vi.fn(() => { callback('idle'); }),
    dispose: vi.fn(() => { callback('idle'); }),
    play: vi.fn(async () => { callback('playing'); }),
  };
  const report = vi.fn<(state: AuditionState) => void>();
  const make = vi.fn(() => player);
  const audience = createTransposeAudition(make, report);
  return { player, report, make, audience, status: () => callback, highlight: () => highlight };
}

describe('移调试听', () => {
  it('升降使用转换谱的实际音高，同一段的速度与时序不变', () => {
    const source = fixture();
    const original = scheduleNotes(source);
    for (const [direction, semitones] of [['up', 2], ['down', -10]] as const) {
      const preview = createTransposeLabPreview(source, 'D', 'transpose', direction);
      const rendered = scheduleNotes(getTransposeAuditionScore(source, preview, 'transpose', 'converted'));
      rendered.forEach((note, i) => {
        expect(note.frequency).toBeCloseTo(original[i]!.frequency! * 2 ** (semitones / 12), 10);
        expect(note.startTime).toBe(original[i]?.startTime);
        expect(note.duration).toBe(original[i]?.duration);
      });
      expect(getTransposeAuditionScore(source, preview, 'transpose', 'original')).toBe(source);
    }
  });

  it('只换调号时完整保留原声，包括依赖调号的波音', () => {
    const source = fixture('~1 2 3 5');
    const preview = createTransposeLabPreview(source, 'D', 'rewrite-key', 'up');
    const pitched = (score: Score) => scheduleNotes(score).map(note => [note.startTime, note.duration, note.frequency]);
    expect(preview.metadata.key).toBe('D');
    expect(pitched(getTransposeAuditionScore(source, preview, 'rewrite-key', 'converted'))).toEqual(pitched(source));
  });

  it('同一个播放器依次加载原谱和转换后，结束恢复空闲', async () => {
    const { player, report, make, audience, status } = fakePlayback();
    const originalScore = fixture();
    const convertedScore = createTransposeLabPreview(originalScore, 'D', 'transpose', 'up');
    expect(make).not.toHaveBeenCalled();
    for (const [target, score] of [[example, originalScore], [converted, convertedScore]] as const) {
      await audience.play(target, score);
      expect(player.loadScore).toHaveBeenLastCalledWith(score);
      expect(report).toHaveBeenLastCalledWith({ stage: 'playing', target, activeNotes: [] });
    }
    expect(make).toHaveBeenCalledTimes(1);
    expect(player.setMetronomeEnabled).toHaveBeenCalledTimes(1);
    expect(player.setMetronomeEnabled).toHaveBeenCalledWith(false);
    status()('idle');
    expect(report).toHaveBeenLastCalledWith({ stage: 'idle' });
  });

  it('准备中停止或切换后，旧异步回调和旧错误不会覆盖新状态', async () => {
    const { player, report, audience, status, highlight } = fakePlayback();
    let rejectOld: (error: Error) => void = () => {};
    player.play.mockImplementationOnce(() => new Promise((_resolve, reject) => { rejectOld = reject; }));
    const source = fixture();
    const prior = audience.play(example, source);
    const oldStatus = status();
    const oldHighlight = highlight();
    expect(report).toHaveBeenLastCalledWith({ stage: 'preparing', target: example });
    audience.stop();
    expect(player.stop).toHaveBeenCalledTimes(1);
    await audience.play(converted, source);
    oldStatus('idle');
    oldStatus('playing');
    oldHighlight(2);
    rejectOld(new Error('旧请求失败'));
    await prior;
    expect(report).toHaveBeenLastCalledWith({ stage: 'playing', target: converted, activeNotes: [] });
    highlight()(1, [1, 4]);
    expect(report).toHaveBeenLastCalledWith({ stage: 'playing', target: converted, activeNotes: [1, 4] });
    status()('idle');
    highlight()(2);
    expect(report).toHaveBeenLastCalledWith({ stage: 'idle' });
    audience.dispose();
    expect(player.dispose).toHaveBeenCalledTimes(1);
  });

  it('播放失败提示错误，下一次可以重试', async () => {
    const { player, report, audience } = fakePlayback();
    player.play.mockRejectedValueOnce(new Error('无法激活音频'));
    const source = fixture();
    await audience.play(example, source);
    expect(report).toHaveBeenLastCalledWith({ stage: 'error', target: example });
    await audience.play(example, source);
    expect(report).toHaveBeenLastCalledWith({ stage: 'playing', target: example, activeNotes: [] });
  });
});
