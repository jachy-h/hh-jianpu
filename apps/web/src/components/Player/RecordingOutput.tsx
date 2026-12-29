import React, { useEffect, useState } from 'react';
import { create } from 'zustand';
import { recordingFileExtension } from '../../services/recordings';

const KEY = 'hh-recording-enhancement';
function readChoice() {
  try { return localStorage.getItem(KEY) === '1'; } catch { return false; }
}

/** 录音设置、试听和下载共用同一个本地偏好。 */
export const useEnhancement = create<{ enabled: boolean; change: (enabled: boolean) => void }>(set => ({
  enabled: readChoice(),
  change(enabled) {
    set({ enabled });
    try { localStorage.setItem(KEY, enabled ? '1' : '0'); } catch { /* 仅本次会话生效 */ }
  },
}));

interface Source { readonly blob: Blob; readonly url: string; readonly id: string }

async function processBlob(blob: Blob) {
  const context = new OfflineAudioContext(1, 1, 48000);
  const audio = await context.decodeAudioData(await blob.arrayBuffer());
  const channels = Array.from({ length: audio.numberOfChannels }, (_, i) => audio.getChannelData(i));
  const worker = new Worker(new URL('../../services/recordingEnhancement.worker.ts', import.meta.url), { type: 'module' });
  try {
    return await new Promise<Blob>((resolve, reject) => {
      worker.onmessage = (event: MessageEvent<ArrayBuffer>) => resolve(new Blob([event.data], { type: 'audio/wav' }));
      worker.onerror = reject;
      worker.onmessageerror = reject;
      worker.postMessage({ channels, rate: audio.sampleRate }, channels.map(channel => channel.buffer));
    });
  } finally {
    worker.terminate();
  }
}

// 结果页与播放栏共享任务，串行解码，避免同时展开多条长录音。
const cache = new Map<Blob, Promise<Blob>>();
let queue = Promise.resolve();
export function enhancedBlob(blob: Blob): Promise<Blob> {
  const existing = cache.get(blob);
  if (existing) return existing;
  const job = queue.then(() => processBlob(blob));
  queue = job.then(() => {}, () => { if (cache.get(blob) === job) cache.delete(blob); });
  cache.set(blob, job);
  if (cache.size > 3) cache.delete(cache.keys().next().value!);
  return job;
}

export function audioName(source: Source, enabled: boolean) {
  return source.id + (enabled ? '-美化.wav' : '.' + recordingFileExtension(source.blob.type));
}

/** 仅当前录音和当前开关对应的结果可以进入播放器。 */
export function useRecordingOutput(source?: Source) {
  const enabled = useEnhancement(state => state.enabled);
  const blob = enabled ? source?.blob : undefined;
  const [result, setResult] = useState<{ blob: Blob; url?: string }>();
  useEffect(() => {
    setResult(undefined);
    if (!blob) return;
    let disposed = false;
    let url: string | undefined;
    void enhancedBlob(blob).then(output => {
      if (disposed) return;
      url = URL.createObjectURL(output);
      setResult({ blob, url });
    }).catch(() => { if (!disposed) setResult({ blob }); });
    return () => {
      disposed = true;
      if (url) URL.revokeObjectURL(url);
    };
  }, [blob]);
  const ready = blob && result?.blob === blob;
  const url = blob ? (ready ? result.url : undefined) : source?.url;
  const failed = ready && !url;
  return {
    url: failed ? source?.url : url,
    download: url && source
      ? <a className="shrink-0 text-xs font-medium underline underline-offset-2" href={url} download={audioName(source, enabled)}>下载录音</a>
      : <span className="text-xs" role="status">{failed ? '美化失败' : '美化中…'}</span>,
  };
}
