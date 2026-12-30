import { useEffect, useRef, useState } from 'react';

export function useRecorder(onFile: (file: File) => void, fail: (message: string) => void) {
  const [seconds, setSeconds] = useState<number>();
  const cancel = useRef<() => void>();
  const stop = useRef<() => void>();
  useEffect(() => () => cancel.current?.(), []);
  async function start() {
    cancel.current?.();
    let stale = false;
    let stream: MediaStream | undefined;
    let timer: number | undefined;
    let recorder: MediaRecorder | undefined;
    function release() {
      window.clearInterval(timer);
      stream?.getTracks().forEach((t) => t.stop());
    }
    cancel.current = () => {
      stale = true;
      if (recorder?.state === 'recording') recorder.stop();
      release();
    };
    stop.current = () => {
      cancel.current?.();
      setSeconds(undefined);
    };
    setSeconds(-1);
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      if (stale) return release();
      recorder = new MediaRecorder(stream);
      const chunks: Blob[] = [];
      recorder.ondataavailable = (e) => chunks.push(e.data);
      recorder.onerror = () => {
        if (!stale) {
          cancel.current?.();
          setSeconds(undefined);
          fail('录音失败，请重试或选择文件。');
        }
      };
      recorder.onstop = () => {
        release();
        if (stale) return;
        setSeconds(undefined);
        const type = recorder!.mimeType;
        onFile(new File(chunks, '我的录音.' + (type.includes('mp4') ? 'm4a' : 'webm'), { type }));
      };
      recorder.start();
      const began = performance.now();
      setSeconds(0);
      stop.current = () => {
        if (recorder?.state === 'recording') recorder.stop();
        release();
      };
      timer = window.setInterval(() => {
        const elapsed = (performance.now() - began) / 1000;
        setSeconds(elapsed);
      }, 100);
    } catch {
      release();
      if (!stale) {
        setSeconds(undefined);
        fail('麦克风不可用，请允许录音权限或选择音频文件。');
      }
    }
  }
  return {
    seconds,
    start,
    stop: () => stop.current?.(),
    cancel: () => {
      cancel.current?.();
      setSeconds(undefined);
    },
  };
}
