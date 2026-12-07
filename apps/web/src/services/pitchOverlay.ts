import type { PitchOverlaySnapshot, PitchOverlaySource } from '@hh-jianpu/score-view';

const EMPTY: PitchOverlaySnapshot = { active: false, samples: [], revealTime: null };

export interface PitchOverlayStore extends PitchOverlaySource {
  set(snapshot: PitchOverlaySnapshot): void;
  reset(): void;
}

let sharedStore: PitchOverlayStore | null = null;

/** 播放页共享的音高叠加层 store；只有叠加层订阅，避免 20Hz 更新重绘整张谱。 */
export function getPitchOverlayStore(): PitchOverlayStore {
  if (!sharedStore) sharedStore = createPitchOverlayStore();
  return sharedStore;
}

/** 录音音高叠加层的轻量外部 store：20Hz 追加采样时只重绘谱面叠加层。 */
export function createPitchOverlayStore(): PitchOverlayStore {
  let snapshot: PitchOverlaySnapshot = EMPTY;
  const listeners = new Set<() => void>();
  const notify = () => { for (const listener of listeners) listener(); };

  return {
    subscribe(listener) {
      listeners.add(listener);
      return () => { listeners.delete(listener); };
    },
    getSnapshot() {
      return snapshot;
    },
    set(next) {
      snapshot = next;
      notify();
    },
    reset() {
      if (snapshot === EMPTY) return;
      snapshot = EMPTY;
      notify();
    },
  };
}
