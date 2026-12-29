import { afterEach, expect, it, vi } from 'vitest';

afterEach(() => {
  vi.unstubAllGlobals();
  vi.resetModules();
});

it('首次默认关闭，开启和关闭后重新加载均恢复偏好', async () => {
  const saved = new Map<string, string>();
  vi.stubGlobal('localStorage', {
    getItem: (key: string) => saved.get(key),
    setItem: (key: string, value: string) => saved.set(key, value),
  });
  for (const enabled of [false, true, false]) {
    vi.resetModules();
    const { useEnhancement } = await import('../features/recording-enhancement/RecordingOutput');
    expect(useEnhancement.getState().enabled).toBe(enabled);
    useEnhancement.getState().change(!enabled);
  }
});

it('保留原始容器扩展名，美化后导出 WAV', async () => {
  const { audioName } = await import('../features/recording-enhancement/RecordingOutput');
  const clip = { id: 'clip', url: '', blob: new Blob([], { type: 'audio/mp4' }) };
  expect(audioName(clip, false)).toBe('clip.m4a');
  expect(audioName(clip, true)).toBe('clip-美化.wav');
});

it('本地上传保留原文件名，增强后仅替换最后的扩展名', async () => {
  const { audioName } = await import('../features/recording-enhancement/RecordingOutput');
  const source = { id: 'upload', fileName: '练习.第二次.mp3', url: '', blob: new Blob([], { type: 'audio/mpeg' }) };
  expect(audioName(source, false)).toBe('练习.第二次.mp3');
  expect(audioName(source, true)).toBe('练习.第二次-美化.wav');
});

it('识别 WebM 音频、视频及无 MIME 文件，并保留原文件扩展名', async () => {
  const { isWebM } = await import('../features/recording-enhancement/webm');
  const { audioName } = await import('../features/recording-enhancement/RecordingOutput');
  for (const type of ['audio/webm;codecs=opus', 'video/webm']) {
    expect(isWebM(new Blob([], { type }))).toBe(true);
  }
  const blob = Object.assign(new Blob(), { name: '现场.WEBM' });
  expect(isWebM(blob)).toBe(true);
  expect(isWebM(new Blob([], { type: 'audio/wav' }))).toBe(false);
  const source = { id: 'clip', url: '', blob, fileName: blob.name };
  expect(audioName(source, false)).toBe('现场.WEBM');
  expect(audioName(source, true)).toBe('现场-美化.wav');
});
