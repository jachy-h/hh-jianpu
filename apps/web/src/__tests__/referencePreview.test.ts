import { afterEach, expect, it, vi } from 'vitest';
import { createReferencePreview, referenceTimbre } from '../services/referencePreview';
import { extraInstruments } from '../services/recordingInstruments';
import { PIANO } from '../services/timbres';

vi.mock('tone', () => ({
  start: async () => {}, immediate: () => 5,
  Gain: class { toDestination() { return this; } dispose() {} },
}));

afterEach(() => {
  vi.restoreAllMocks();
  vi.useRealTimers();
});

it.each(extraInstruments)('$label 使用对应音色', ({ id }) => {
  const voice = referenceTimbre(id);
  if (id === 'natural-piano') expect(voice).toBe(PIANO);
  else expect(voice).not.toBe(PIANO);
});

it('四种中音试听匹配乐器，缺失音色回退钢琴', () => {
  expect(referenceTimbre('whistle').label).toBe('Whistle');
  for (const id of ['dizi', 'xiao', 'harmonica'] as const) expect(referenceTimbre(id).id).toBe(id);
  expect(referenceTimbre('missing' as never)).toBe(PIANO);
});

function mockBank() {
  const createVoice = vi.fn(() => ({
    noteOn: vi.fn(), noteOff: vi.fn(), releaseAll: vi.fn(), dispose: vi.fn(),
  }));
  return { createVoice, dispose: vi.fn() };
}

it('连点使用同一音色，旧音立即淡出后再释放，保留最新音高', async () => {
  vi.useFakeTimers();
  const bank = mockBank();
  const load = vi.spyOn(referenceTimbre('dizi'), 'load').mockResolvedValue(bank);
  const preview = createReferencePreview('dizi');
  await preview.play(60);
  await preview.play(69);
  expect(load).toHaveBeenCalledTimes(1);
  const [first, second] = bank.createVoice.mock.results.map(result => result.value);
  expect(first.releaseAll).toHaveBeenCalledWith(5);
  expect(first.dispose).not.toHaveBeenCalled();
  expect(second.noteOn).toHaveBeenCalledWith(expect.objectContaining({ frequency: 440 }), 5);
  vi.advanceTimersByTime(220);
  expect(first.dispose).toHaveBeenCalledOnce();
  expect(second.dispose).not.toHaveBeenCalled();
  preview.dispose();
  await vi.runAllTimersAsync();
  expect(second.dispose).toHaveBeenCalledOnce();
  expect(bank.dispose).toHaveBeenCalledOnce();
});

it('加载失败回退钢琴，关闭后不补播', async () => {
  const bank = mockBank();
  vi.spyOn(referenceTimbre('xiao'), 'load').mockRejectedValue(new Error('offline'));
  vi.spyOn(PIANO, 'load').mockResolvedValue(bank);
  const preview = createReferencePreview('xiao');
  await preview.play(60);
  const pending = preview.play(70);
  preview.dispose();
  await pending;
  expect(bank.createVoice).toHaveBeenCalledOnce();
});
