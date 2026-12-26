/** 局部高频读数使用的极简外部 store，避免实时音高触发整页重渲染。 */
export interface LiveStore<T> {
  getSnapshot(): T;
  set(value: T): void;
  subscribe(listener: () => void): () => void;
}

export function createLiveStore<T>(initial: T): LiveStore<T> {
  let value = initial;
  const listeners = new Set<() => void>();
  return {
    getSnapshot: () => value,
    set: next => {
      value = next;
      listeners.forEach(listener => listener());
    },
    subscribe: listener => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
}
