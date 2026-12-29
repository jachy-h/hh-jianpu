import { extractWebMAudio, isWebM } from './webm';
import type { Track } from './track';
type Report = { before: Track; after: Track };
type Output = Report & { audio: Blob; preview?: Blob };
import React, { useEffect, useState } from 'react';
import { create } from 'zustand';
import { recordingFileExtension } from '../../services/recordings';

const KEY = 'hh-labs-recording-enhancement';
function readChoice() {
  try { return localStorage.getItem(KEY) === '1'; } catch { return false; }
}

/** 实验室试听和下载共用同一个本地偏好。 */
export const useEnhancement = create<{ enabled: boolean; change: (enabled: boolean) => void }>(set => ({
  enabled: readChoice(),
  change(enabled) {
    set({ enabled });
    try { localStorage.setItem(KEY, enabled ? '1' : '0'); } catch { /* 仅本次会话生效 */ }
  },
}));

interface Source { readonly fileName?: string; readonly blob: Blob; readonly url: string; readonly id: string }

async function processBlob(blob: Blob) {
  const context = new OfflineAudioContext(1, 1, 48000);
  // 部分浏览器支持原生 WebM 解码，但没有 WebCodecs。
  const preview = isWebM(blob) ? await extractWebMAudio(blob).catch(() => undefined) : undefined;
  const audio = await context.decodeAudioData(await (preview ?? blob).arrayBuffer());
  const channels = Array.from({ length: audio.numberOfChannels }, (_, i) => audio.getChannelData(i));
  const worker = new Worker(new URL('./recordingEnhancement.worker.ts', import.meta.url), { type: 'module' });
  try {
    return await new Promise<Output>((resolve, reject) => {
      worker.onmessage = ({ data }: MessageEvent<Report & { wav: ArrayBuffer }>) =>
        resolve({ preview, before: data.before, after: data.after, audio: new Blob([data.wav], { type: 'audio/wav' }) });
      worker.onerror = reject;
      worker.onmessageerror = reject;
      worker.postMessage({ channels, rate: audio.sampleRate }, channels.map(channel => channel.buffer));
    });
  } finally {
    worker.terminate();
  }
}

// 切换原声时复用任务，串行解码，避免同时展开多条长录音。
const cache = new Map<Blob, Promise<Output>>();
let queue = Promise.resolve();
export function enhancedBlob(blob: Blob): Promise<Output> {
  const existing = cache.get(blob);
  if (existing) return existing;
  const job = queue.then(() => processBlob(blob));
  queue = job.then(() => {}, () => { if (cache.get(blob) === job) cache.delete(blob); });
  cache.set(blob, job);
  if (cache.size > 3) cache.delete(cache.keys().next().value!);
  return job;
}

export function audioName(source: Source, enabled: boolean) {
  if (source.fileName) {
    return enabled ? source.fileName.replace(/\.[^.]+$/, '') + '-美化.wav' : source.fileName;
  }
  return source.id + (enabled ? '-美化.wav' : '.' + recordingFileExtension(source.blob.type));
}

/** 仅当前录音和当前开关对应的结果可以进入播放器。 */
export function useRecordingOutput(source?: Source) {
  const enabled = useEnhancement(state => state.enabled);
  const blob = source?.blob;
  const [result, setResult] = useState<{ blob: Blob; url?: string; previewUrl?: string; report?: Report }>();
  useEffect(() => {
    setResult(undefined);
    if (!blob) return;
    let disposed = false;
    let url: string | undefined;
    let previewUrl: string | undefined;
    void enhancedBlob(blob).then(output => {
      if (disposed) return;
      url = URL.createObjectURL(output.audio);
      if (output.preview) previewUrl = URL.createObjectURL(output.preview);
      setResult({ blob, url, previewUrl, report: { before: output.before, after: output.after } });
    }).catch(() => { if (!disposed) setResult({ blob }); });
    return () => {
      disposed = true;
      if (url) URL.revokeObjectURL(url);
      if (previewUrl) URL.revokeObjectURL(previewUrl);
    };
  }, [blob]);
  const ready = blob && result?.blob === blob;
  const enhanced = ready ? result.url : undefined;
  const url = enabled ? enhanced : source?.url;
  return {
    enhanced,
    previewUrl: ready ? result.previewUrl : undefined,
    report: ready ? result.report : undefined,
    failed: ready && !enhanced,
    download: url && source && (
      <a className="text-sm text-link underline underline-offset-2" href={url} download={audioName(source, enabled)}>
        下载{enabled ? '增强版 WAV' : '原声'}
      </a>
    ),
  };
}
