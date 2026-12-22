import { useSyncExternalStore } from 'react';
import {
  getPersonalPracticeState,
  subscribePersonalPractice,
  type PersonalPracticeState,
} from '../services/practicePersonal';

/** 订阅当前账号（或游客）的个人练习视图与同步状态。 */
export function usePersonalPracticeState(): PersonalPracticeState {
  return useSyncExternalStore(
    subscribePersonalPractice,
    getPersonalPracticeState,
    getPersonalPracticeState,
  );
}
