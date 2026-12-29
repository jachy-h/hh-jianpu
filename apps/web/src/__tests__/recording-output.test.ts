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
    const { useEnhancement } = await import('../components/Player/RecordingOutput');
    expect(useEnhancement.getState().enabled).toBe(enabled);
    useEnhancement.getState().change(!enabled);
  }
});

it('保留原始容器扩展名，美化后导出 WAV', async () => {
  const { audioName } = await import('../components/Player/RecordingOutput');
  const clip = { id: 'clip', url: '', blob: new Blob([], { type: 'audio/mp4' }) };
  expect(audioName(clip, false)).toBe('clip.m4a');
  expect(audioName(clip, true)).toBe('clip-美化.wav');
});
