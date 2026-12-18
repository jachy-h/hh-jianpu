import { useCallback, useEffect, useState } from 'react';
import type { DifficultyInstrument } from '@hh-jianpu/core';
import {
  PRACTICE_INSTRUMENT_CHANGE_EVENT,
  loadPracticeInstrument,
  savePracticeInstrument,
} from '../services/practiceInstrument';

/** 订阅常用乐器偏好；切换后同步更新本页使用方。 */
export function usePracticeInstrument(): readonly [
  DifficultyInstrument,
  (instrument: DifficultyInstrument) => void,
] {
  const [instrument, setInstrument] = useState(loadPracticeInstrument);

  useEffect(() => {
    const refresh = () => setInstrument(loadPracticeInstrument());
    window.addEventListener(PRACTICE_INSTRUMENT_CHANGE_EVENT, refresh);
    window.addEventListener('storage', refresh);
    return () => {
      window.removeEventListener(PRACTICE_INSTRUMENT_CHANGE_EVENT, refresh);
      window.removeEventListener('storage', refresh);
    };
  }, []);

  const update = useCallback((next: DifficultyInstrument) => {
    savePracticeInstrument(next);
    setInstrument(next);
  }, []);

  return [instrument, update] as const;
}
