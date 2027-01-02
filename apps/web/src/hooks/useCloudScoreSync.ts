import { useSyncExternalStore } from 'react';
import {
  getCloudScoreSyncState,
  subscribeCloudScoreSync,
  type CloudScoreSyncState,
} from '../services/cloudScoreSync';

/** 订阅当前社区账号的云同步状态、额度与各曲谱状态。 */
export function useCloudScoreSync(): CloudScoreSyncState {
  return useSyncExternalStore(
    subscribeCloudScoreSync,
    getCloudScoreSyncState,
    getCloudScoreSyncState,
  );
}
