import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  DEFAULT_PRACTICE_INSTRUMENT,
  PRACTICE_INSTRUMENT_CHANGE_EVENT,
  PRACTICE_INSTRUMENT_STORAGE_KEY,
  isPracticeInstrument,
  loadPracticeInstrument,
  savePracticeInstrument,
} from '../services/practiceInstrument';

const createStorage = () => {
  const data = new Map<string, string>();
  return {
    getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, value: string) => { data.set(key, value); },
    removeItem: (key: string) => { data.delete(key); },
    clear: () => { data.clear(); },
  };
};

describe('常用练习乐器偏好', () => {
  let storage: ReturnType<typeof createStorage>;
  const dispatchEvent = vi.fn();

  beforeEach(() => {
    storage = createStorage();
    dispatchEvent.mockReset();
    vi.stubGlobal('localStorage', storage);
    vi.stubGlobal('window', { dispatchEvent });
  });

  it('默认洞箫，只接受洞箫与口琴', () => {
    expect(DEFAULT_PRACTICE_INSTRUMENT).toBe('xiao');
    expect(loadPracticeInstrument()).toBe('xiao');
    expect(isPracticeInstrument('xiao')).toBe(true);
    expect(isPracticeInstrument('harmonica')).toBe(true);
    expect(isPracticeInstrument('piano')).toBe(false);
    storage.setItem(PRACTICE_INSTRUMENT_STORAGE_KEY, 'unknown');
    expect(loadPracticeInstrument()).toBe('xiao');
  });

  it('保存后读取新乐器并广播切换事件', () => {
    savePracticeInstrument('harmonica');
    expect(storage.getItem(PRACTICE_INSTRUMENT_STORAGE_KEY)).toBe('harmonica');
    expect(loadPracticeInstrument()).toBe('harmonica');
    expect(dispatchEvent).toHaveBeenCalledTimes(1);
    expect(dispatchEvent.mock.calls[0][0]).toBeInstanceOf(Event);
    expect((dispatchEvent.mock.calls[0][0] as Event).type).toBe(PRACTICE_INSTRUMENT_CHANGE_EVENT);
  });
});
