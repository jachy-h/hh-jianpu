import { describe, expect, it, vi } from 'vitest';
import {
  notifyPracticeRecordsChanged,
  subscribePracticeRecordsChanged,
} from '../services/practiceRecordsEvents';

describe('练习记录变更事件', () => {
  it('通知与订阅配对，取消订阅后不再触发', () => {
    const target = new EventTarget();
    vi.stubGlobal('window', target);
    try {
      let count = 0;
      const unsubscribe = subscribePracticeRecordsChanged(() => { count += 1; });
      notifyPracticeRecordsChanged();
      expect(count).toBe(1);
      unsubscribe();
      notifyPracticeRecordsChanged();
      expect(count).toBe(1);
    } finally {
      vi.unstubAllGlobals();
    }
  });
});
