import { type Project } from '@hh-jianpu/video-core';
import { allFiles, download } from './storage';
export async function exportMovie(
  p: Project,
  onProgress: (v: number) => void,
  signal: AbortSignal,
) {
  const files = await allFiles(p);
  const dir = await (
    await navigator.storage.getDirectory()
  ).getDirectoryHandle('hh-export', { create: true });
  const key = crypto.randomUUID();
  const handle = await dir.getFileHandle(key, { create: true });
  const worker = new Worker(new URL('./export.worker.ts', import.meta.url), {
    type: 'module',
  });
  let success = false;
  try {
    await new Promise<void>((resolve, reject) => {
      signal.throwIfAborted();
      signal.addEventListener(
        'abort',
        () => reject(Error('导出已取消，草稿保留')),
        { once: true },
      );
      worker.onerror = (e) =>
        reject(Error(e.message || '编码失败，请检查浏览器支持及磁盘空间'));
      worker.onmessage = (e) => {
        if (e.data.error) reject(Error(e.data.error));
        else if (e.data.done) resolve();
        else onProgress(e.data.progress);
      };
      worker.postMessage({ p, files, handle });
    });
    const file = await handle.getFile();
    download(file, p.name + '.mp4');
    success = true;
  } finally {
    worker.terminate();
    setTimeout(
      () => {
        void dir.removeEntry(key).catch(() => {});
      },
      success ? 90000 : 500,
    );
  }
}
