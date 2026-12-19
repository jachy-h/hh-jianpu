/** 跨标签页串行化首次生成与事件上报，避免并发重复。 */
const chains = new Map<string, Promise<unknown>>();

type LockManagerLike = {
  request: <T>(name: string, callback: () => Promise<T>) => Promise<T>;
};

export async function withBrowserLock<T>(name: string, task: () => Promise<T>): Promise<T> {
  const lockManager = typeof navigator !== 'undefined'
    ? (navigator as Navigator & { readonly locks?: LockManagerLike }).locks
    : undefined;
  if (lockManager && typeof lockManager.request === 'function') {
    return lockManager.request(`hh-jianpu:${name}`, task);
  }
  const previous = chains.get(name) ?? Promise.resolve();
  const next = previous.catch(() => undefined).then(task);
  chains.set(name, next);
  try {
    return await next;
  } finally {
    if (chains.get(name) === next) chains.delete(name);
  }
}
