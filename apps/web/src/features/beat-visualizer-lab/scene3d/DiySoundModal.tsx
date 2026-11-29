import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  DIY_ACCENT_SECONDS,
  DIY_MAX_RECORD_SECONDS,
  DIY_WEAK_SECONDS,
  createRecordedAudio,
  decodeWavDataUrl,
  encodeWavDataUrl,
  findSoundBounds,
  trimDiyAudio,
  waveformPeaks,
} from './diyAudio';
import type { DecodedWav, RecordedAudio } from './diyAudio';
import type { DiySaveResult, DiySoundKind, DiyStorageStatus } from './diySoundStorage';
import { useForcedLandscape } from './ForcedLandscapeContext';

interface SideState {
  readonly raw: RecordedAudio | null;
  readonly saved: DecodedWav | null;
  readonly trimStart: number;
  readonly trimLength: number;
  readonly saving: boolean;
  readonly message: string | null;
  readonly messageTone: 'ok' | 'error' | 'info';
  readonly error: string | null;
}

interface WaveformProps {
  readonly samples: Float32Array;
  readonly duration: number;
  /** 当前截取起点（秒）。 */
  readonly start: number;
  /** 当前截取终点（秒）。 */
  readonly end: number;
  readonly minDuration: number;
  readonly maxDuration: number;
  readonly onChange: (start: number, end: number) => void;
  readonly editable?: boolean;
  /** 试听播放线位置（秒）；null 表示不显示。 */
  readonly playhead?: number | null;
  /** 整个三维舞台被 CSS 旋转 90° 时，屏幕坐标需要按本地 Y 轴映射。 */
  readonly rotated?: boolean;
}

const WAVEFORM_WIDTH = 720;
const WAVEFORM_HEIGHT = 180;
const HANDLE_HIT_RADIUS = 18;

const Waveform: React.FC<WaveformProps> = ({
  samples,
  duration,
  start,
  end,
  minDuration,
  maxDuration,
  onChange,
  editable = true,
  playhead = null,
  rotated = false,
}) => {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const dragRef = useRef<'start' | 'end' | null>(null);
  const dragOffsetRef = useRef(0);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const context = canvas.getContext('2d');
    if (!context) return;
    const width = canvas.width;
    const height = canvas.height;
    context.clearRect(0, 0, width, height);

    const background = context.createLinearGradient(0, 0, 0, height);
    background.addColorStop(0, '#fcfaf3');
    background.addColorStop(1, '#f1ecdf');
    context.fillStyle = background;
    context.fillRect(0, 0, width, height);

    const left = duration > 0 ? (start / duration) * width : 0;
    const right = duration > 0 ? (end / duration) * width : width;
    context.fillStyle = 'rgba(76, 107, 82, 0.12)';
    context.fillRect(left, 0, Math.max(0, right - left), height);

    const middle = height / 2;
    context.strokeStyle = 'rgba(68, 64, 60, 0.13)';
    context.lineWidth = 1.5;
    context.beginPath();
    context.moveTo(0, middle);
    context.lineTo(width, middle);
    context.stroke();

    // 一条条竖线更接近真实的音频柱，在大屏上也不会看起来像糊成一块。
    const barStep = 4;
    const barWidth = 1.7;
    const bucketCount = Math.max(1, Math.ceil(width / barStep));
    const peaks = waveformPeaks(samples, bucketCount);
    for (let bucket = 0; bucket < bucketCount; bucket += 1) {
      const x = bucket * barStep + (barStep - barWidth) / 2;
      const active = x + barWidth / 2 >= left && x + barWidth / 2 <= right;
      context.fillStyle = active ? '#44403c' : 'rgba(68, 64, 60, 0.26)';
      const amplitude = Math.max(1.2, peaks[bucket] * (height / 2 - 18));
      context.fillRect(x, middle - amplitude, barWidth, amplitude * 2);
    }

    const handleY = 22;
    const drawHandle = (x: number): void => {
      context.strokeStyle = 'rgba(63, 111, 98, 0.9)';
      context.lineWidth = 2;
      context.beginPath();
      context.moveTo(x, 0);
      context.lineTo(x, height);
      context.stroke();

      context.fillStyle = '#f8f4e9';
      context.strokeStyle = '#3f6f62';
      context.lineWidth = 3;
      context.beginPath();
      context.arc(x, handleY, 12, 0, Math.PI * 2);
      context.fill();
      context.stroke();

      context.fillStyle = '#5f8b5a';
      context.beginPath();
      context.arc(x, handleY, 4, 0, Math.PI * 2);
      context.fill();
    };
    if (editable) {
      drawHandle(left);
      drawHandle(right);
    }

    if (playhead !== null && duration > 0) {
      const x = (Math.min(duration, Math.max(0, playhead)) / duration) * width;
      context.strokeStyle = '#b08a4f';
      context.lineWidth = 3;
      context.beginPath();
      context.moveTo(x, 0);
      context.lineTo(x, height);
      context.stroke();
      context.fillStyle = '#b08a4f';
      context.beginPath();
      context.moveTo(x - 7, 0);
      context.lineTo(x + 7, 0);
      context.lineTo(x, 12);
      context.closePath();
      context.fill();
    }
  }, [samples, duration, start, end, editable, playhead]);

  const timeFromEvent = (event: React.PointerEvent<HTMLCanvasElement>): number => {
    const rect = event.currentTarget.getBoundingClientRect();
    if (duration <= 0) return 0;
    const ratio = rotated
      ? Math.min(1, Math.max(0, (event.clientY - rect.top) / Math.max(1, rect.height)))
      : Math.min(1, Math.max(0, (event.clientX - rect.left) / Math.max(1, rect.width)));
    return ratio * duration;
  };

  const moveHandle = (handle: 'start' | 'end', time: number): void => {
    if (duration <= 0) return;
    const min = Math.max(0, Math.min(minDuration, duration));
    const max = Math.max(min, Math.min(maxDuration, duration));
    if (handle === 'start') {
      // 拖动起点超限时让终点跟随，始终保持合法长度；到音频边界才停止。
      let nextStart = Math.min(Math.max(time, 0), Math.max(0, duration - min));
      let nextEnd = end;
      if (nextEnd - nextStart > max) nextEnd = nextStart + max;
      else if (nextEnd - nextStart < min) nextEnd = nextStart + min;
      nextEnd = Math.min(duration, Math.max(nextStart + min, nextEnd));
      if (nextEnd - nextStart > max) nextStart = Math.max(0, nextEnd - max);
      onChange(nextStart, nextEnd);
      return;
    }
    let nextEnd = Math.min(Math.max(time, min), duration);
    let nextStart = start;
    if (nextEnd - nextStart > max) nextStart = nextEnd - max;
    else if (nextEnd - nextStart < min) nextStart = nextEnd - min;
    nextStart = Math.max(0, Math.min(nextStart, nextEnd - min));
    if (nextEnd - nextStart > max) nextEnd = Math.min(duration, nextStart + max);
    onChange(nextStart, nextEnd);
  };

  const handlePointerDown = (event: React.PointerEvent<HTMLCanvasElement>): void => {
    if (!editable || duration <= 0) return;
    const time = timeFromEvent(event);
    const rect = event.currentTarget.getBoundingClientRect();
    const span = rotated ? rect.height : rect.width;
    const hitSeconds = (HANDLE_HIT_RADIUS / Math.max(1, span)) * duration;
    const startDistance = Math.abs(time - start);
    const endDistance = Math.abs(time - end);
    if (Math.min(startDistance, endDistance) > hitSeconds) return;
    const handle = startDistance <= endDistance ? 'start' : 'end';
    dragRef.current = handle;
    // 保留抓取点与手柄之间的偏移，避免按下瞬间手柄跳到手指位置。
    dragOffsetRef.current = handle === 'start' ? start - time : end - time;
    event.currentTarget.setPointerCapture?.(event.pointerId);
  };

  return (
    <canvas
      ref={canvasRef}
      width={WAVEFORM_WIDTH}
      height={WAVEFORM_HEIGHT}
      aria-label={editable ? '录音波形，拖动两端带柄细线调整截取范围' : '已保存录音波形'}
      className={`h-[92px] w-full rounded-lg border border-stone-300/60 bg-[#f8f5ea] ${
        editable ? 'touch-none cursor-ew-resize' : ''
      }`}
      onPointerDown={handlePointerDown}
      onPointerMove={(event) => {
        if (!dragRef.current) return;
        moveHandle(dragRef.current, timeFromEvent(event) + dragOffsetRef.current);
      }}
      onPointerUp={(event) => {
        dragRef.current = null;
        dragOffsetRef.current = 0;
        event.currentTarget.releasePointerCapture?.(event.pointerId);
      }}
      onPointerCancel={(event) => {
        dragRef.current = null;
        dragOffsetRef.current = 0;
        event.currentTarget.releasePointerCapture?.(event.pointerId);
      }}
    />
  );
};

const targetSeconds = (kind: DiySoundKind): number =>
  kind === 'accent' ? DIY_ACCENT_SECONDS : DIY_WEAK_SECONDS;

const emptySide = (): SideState => ({
  raw: null,
  saved: null,
  trimStart: 0,
  trimLength: 0,
  saving: false,
  message: null,
  messageTone: 'info',
  error: null,
});

const describeMicError = (error: unknown): string => {
  if (!error || typeof error !== 'object') return '录音启动失败，请重试';
  const name = (error as { name?: unknown }).name;
  if (name === 'NotAllowedError' || name === 'SecurityError') return '麦克风权限被拒绝';
  if (name === 'NotFoundError') return '没有找到可用的麦克风';
  if (name === 'NotReadableError') return '麦克风被其他应用占用';
  return '录音启动失败，请重试';
};

const storageNote = (status: DiyStorageStatus): string => {
  if (status === 'loading') return '正在读取云存储…';
  if (status === 'unavailable') return '当前环境不支持云存储；录音仅在本次页面有效。';
  if (status === 'unauthorized') return '云存储未授权；录音仅在本次页面有效。';
  if (status === 'failed') return '云存储暂不可用；录音仅在本次页面有效。';
  return '云存储已同步；再次保存会覆盖同一侧的旧录音。';
};

const saveResultNote = (result: DiySaveResult): string => {
  if (result.ok) return '已保存到云存储，立即生效';
  if (result.reason === 'too-large') return '处理后的音频过大，请重新录制或缩短截取';
  if (result.status === 'unavailable') return '云存储不可用，已用于本次播放';
  if (result.status === 'unauthorized') return '云存储未授权，已用于本次播放';
  return '云存储保存失败，已用于本次播放';
};

export interface DiySoundModalProps {
  readonly open: boolean;
  readonly onClose: () => void;
  readonly accent: string | null;
  readonly weak: string | null;
  readonly storageStatus: DiyStorageStatus;
  readonly onSave: (kind: DiySoundKind, wav: string) => Promise<DiySaveResult>;
}

/** DIY 音效录制弹窗：左重拍、右弱拍，按住录音，松开结束。 */
export const DiySoundModal: React.FC<DiySoundModalProps> = ({
  open,
  onClose,
  accent,
  weak,
  storageStatus,
  onSave,
}) => {
  const [sides, setSides] = useState<Record<DiySoundKind, SideState>>({
    accent: emptySide(),
    weak: emptySide(),
  });
  const [recordingSide, setRecordingSide] = useState<DiySoundKind | null>(null);
  const [elapsed, setElapsed] = useState(0);
  const [using, setUsing] = useState(false);
  const [micState, setMicState] = useState<'idle' | 'requesting' | 'ready' | 'error'>('idle');
  const [micError, setMicError] = useState<string | null>(null);

  const audioContextRef = useRef<AudioContext | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const sourceRef = useRef<MediaStreamAudioSourceNode | null>(null);
  const processorRef = useRef<ScriptProcessorNode | null>(null);
  const silentGainRef = useRef<GainNode | null>(null);
  const chunksRef = useRef<Float32Array[]>([]);
  const recordingSideRef = useRef<DiySoundKind | null>(null);
  const pointerHeldRef = useRef(false);
  const startingRef = useRef(false);
  const stopTimerRef = useRef<number | null>(null);
  const elapsedTimerRef = useRef<number | null>(null);
  const previewSourceRef = useRef<AudioBufferSourceNode | null>(null);
  const previewRafRef = useRef<number | null>(null);
  const forcedLandscape = useForcedLandscape();
  const [previewState, setPreviewState] = useState<{ kind: DiySoundKind; progress: number } | null>(null);
  const openRef = useRef(open);
  openRef.current = open;

  const updateSide = useCallback((kind: DiySoundKind, patch: Partial<SideState>): void => {
    setSides((current) => ({
      ...current,
      [kind]: { ...current[kind], ...patch },
    }));
  }, []);

  const stopPreview = useCallback((): void => {
    if (previewRafRef.current !== null) {
      window.cancelAnimationFrame(previewRafRef.current);
      previewRafRef.current = null;
    }
    setPreviewState(null);
    try {
      previewSourceRef.current?.stop();
    } catch {
      // 已经结束的预览音源忽略。
    }
    previewSourceRef.current = null;
  }, []);

  const clearTimers = useCallback((): void => {
    if (stopTimerRef.current !== null) {
      window.clearTimeout(stopTimerRef.current);
      stopTimerRef.current = null;
    }
    if (elapsedTimerRef.current !== null) {
      window.clearInterval(elapsedTimerRef.current);
      elapsedTimerRef.current = null;
    }
  }, []);

  const disconnectRecording = useCallback((): void => {
    if (processorRef.current) {
      processorRef.current.onaudioprocess = null;
      processorRef.current.disconnect();
      processorRef.current = null;
    }
    sourceRef.current?.disconnect();
    sourceRef.current = null;
    silentGainRef.current?.disconnect();
    silentGainRef.current = null;
  }, []);

  const cleanup = useCallback((): void => {
    pointerHeldRef.current = false;
    recordingSideRef.current = null;
    setRecordingSide(null);
    clearTimers();
    disconnectRecording();
    chunksRef.current = [];
    streamRef.current?.getTracks().forEach((track) => track.stop());
    streamRef.current = null;
    stopPreview();
    const context = audioContextRef.current;
    audioContextRef.current = null;
    if (context) void context.close().catch(() => undefined);
  }, [clearTimers, disconnectRecording, stopPreview]);

  useEffect(() => {
    if (!open) return;
    setSides((current) => ({
      accent: {
        ...current.accent,
        saved: accent ? decodeWavDataUrl(accent) : null,
      },
      weak: {
        ...current.weak,
        saved: weak ? decodeWavDataUrl(weak) : null,
      },
    }));
  }, [open, accent, weak]);

  useEffect(() => {
    if (open) return;
    cleanup();
    setSides({ accent: emptySide(), weak: emptySide() });
    setMicState('idle');
    setMicError(null);
    setElapsed(0);
  }, [open, cleanup]);

  useEffect(() => () => cleanup(), [cleanup]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  const getAudioContext = useCallback(async (): Promise<AudioContext | null> => {
    if (audioContextRef.current) {
      if (audioContextRef.current.state === 'suspended') {
        try {
          await audioContextRef.current.resume();
        } catch {
          return null;
        }
      }
      return audioContextRef.current;
    }
    const globalWindow = window as Window & {
      webkitAudioContext?: typeof AudioContext;
    };
    const Constructor = window.AudioContext ?? globalWindow.webkitAudioContext;
    if (!Constructor) {
      setMicState('error');
      setMicError('当前环境不支持音频录制');
      return null;
    }
    const context = new Constructor();
    audioContextRef.current = context;
    if (context.state === 'suspended') {
      try {
        await context.resume();
      } catch {
        // 用户手势之外的恢复失败时，后续按下录音会再次尝试。
      }
    }
    return context;
  }, []);

  const getMicrophone = useCallback(async (): Promise<MediaStream | null> => {
    if (streamRef.current) return streamRef.current;
    setMicState('requesting');
    setMicError(null);
    try {
      const mediaDevices = navigator.mediaDevices;
      if (mediaDevices && typeof mediaDevices.getUserMedia === 'function') {
        const stream = await mediaDevices.getUserMedia({
          audio: {
            channelCount: 1,
            echoCancellation: false,
            noiseSuppression: false,
            autoGainControl: false,
          },
        });
        if (!openRef.current) {
          stream.getTracks().forEach((track) => track.stop());
          return null;
        }
        streamRef.current = stream;
        setMicState('ready');
        return stream;
      }
      const legacy = (navigator as Navigator & {
        webkitGetUserMedia?: (
          constraints: MediaStreamConstraints,
          success: (stream: MediaStream) => void,
          failure: (error: unknown) => void,
        ) => void;
      }).webkitGetUserMedia;
      if (!legacy) throw new Error('unsupported');
      const stream = await new Promise<MediaStream>((resolve, reject) => {
        legacy.call(navigator, { audio: true }, resolve, reject);
      });
      if (!openRef.current) {
        stream.getTracks().forEach((track) => track.stop());
        return null;
      }
      streamRef.current = stream;
      setMicState('ready');
      return stream;
    } catch (error) {
      setMicState('error');
      setMicError(describeMicError(error));
      return null;
    }
  }, []);

  const stopRecording = useCallback((): void => {
    const kind = recordingSideRef.current;
    if (!kind) return;
    recordingSideRef.current = null;
    setRecordingSide(null);
    clearTimers();
    disconnectRecording();
    const context = audioContextRef.current;
    const chunks = chunksRef.current;
    chunksRef.current = [];
    const received = chunks.reduce((sum, chunk) => sum + chunk.length, 0);
    const maxSamples = context
      ? Math.floor(context.sampleRate * DIY_MAX_RECORD_SECONDS)
      : 0;
    const total = Math.min(received, maxSamples);
    if (!context || total === 0) {
      updateSide(kind, { error: '没有录到声音，请重新按住录音' });
      return;
    }
    const samples = new Float32Array(total);
    let offset = 0;
    for (const chunk of chunks) {
      if (offset >= total) break;
      const take = Math.min(chunk.length, total - offset);
      samples.set(chunk.subarray(0, take), offset);
      offset += take;
    }
    let peak = 0;
    for (let index = 0; index < samples.length; index += 1) {
      peak = Math.max(peak, Math.abs(samples[index]));
    }
    if (peak < 1e-4) {
      updateSide(kind, { error: '没有录到清晰的声音，请重新录音' });
      return;
    }
    const raw = createRecordedAudio(samples, context.sampleRate);
    const bounds = findSoundBounds(samples, context.sampleRate);
    const target = targetSeconds(kind);
    const maxLength = Math.min(target, raw.duration);
    const minLength = Math.min(0.02, maxLength);
    const soundStart = raw.sampleRate > 0 ? bounds.start / raw.sampleRate : 0;
    const soundEnd = raw.sampleRate > 0 ? bounds.end / raw.sampleRate : 0;
    const soundDuration = Math.max(0, soundEnd - soundStart);
    const availableFromStart = Math.max(0, raw.duration - soundStart);
    const trimLength = Math.min(
      maxLength,
      Math.max(minLength, Math.min(soundDuration, availableFromStart)),
    );
    const trimStart = Math.min(
      Math.max(0, soundStart),
      Math.max(0, raw.duration - trimLength),
    );
    updateSide(kind, {
      raw,
      trimStart,
      trimLength,
      saved: null,
      error: null,
      message: null,
    });
  }, [clearTimers, disconnectRecording, updateSide]);

  const startRecording = useCallback(async (kind: DiySoundKind): Promise<void> => {
    if (startingRef.current || recordingSideRef.current) return;
    startingRef.current = true;
    try {
      // 同时启动上下文和 getUserMedia，确保 getUserMedia 仍在本次 pointerdown 的用户手势内。
      const contextPromise = getAudioContext();
      const streamPromise = getMicrophone();
      const [context, stream] = await Promise.all([contextPromise, streamPromise]);
      if (!context || !stream) return;
      if (!pointerHeldRef.current) return;
      const source = context.createMediaStreamSource(stream);
      const processor = context.createScriptProcessor(4096, 1, 1);
      const silentGain = context.createGain();
      silentGain.gain.value = 0;
      source.connect(processor);
      processor.connect(silentGain);
      silentGain.connect(context.destination);
      chunksRef.current = [];
      processor.onaudioprocess = (event) => {
        if (recordingSideRef.current !== kind) return;
        chunksRef.current.push(new Float32Array(event.inputBuffer.getChannelData(0)));
      };
      sourceRef.current = source;
      processorRef.current = processor;
      silentGainRef.current = silentGain;
      recordingSideRef.current = kind;
      setRecordingSide(kind);
      setElapsed(0);
      const startedAt = performance.now();
      elapsedTimerRef.current = window.setInterval(() => {
        setElapsed(Math.min(DIY_MAX_RECORD_SECONDS, (performance.now() - startedAt) / 1000));
      }, 50);
      stopTimerRef.current = window.setTimeout(() => {
        stopRecording();
      }, DIY_MAX_RECORD_SECONDS * 1000);
    } finally {
      startingRef.current = false;
    }
  }, [getAudioContext, getMicrophone, stopRecording]);

  const handleRecordStart = useCallback((kind: DiySoundKind) => (
    event: React.PointerEvent<HTMLButtonElement>,
  ): void => {
    event.preventDefault();
    if (startingRef.current || recordingSideRef.current) return;
    pointerHeldRef.current = true;
    event.currentTarget.setPointerCapture?.(event.pointerId);
    updateSide(kind, { error: null, message: null });
    void startRecording(kind);
  }, [startRecording, updateSide]);

  const handleRecordEnd = useCallback((): void => {
    pointerHeldRef.current = false;
    if (recordingSideRef.current) stopRecording();
  }, [stopRecording]);

  useEffect(() => {
    if (!open) return;
    window.addEventListener('pointerup', handleRecordEnd);
    window.addEventListener('pointercancel', handleRecordEnd);
    return () => {
      window.removeEventListener('pointerup', handleRecordEnd);
      window.removeEventListener('pointercancel', handleRecordEnd);
    };
  }, [open, handleRecordEnd]);

  const preview = useCallback(async (kind: DiySoundKind): Promise<void> => {
    const side = sides[kind];
    let samples: Float32Array | null = null;
    let sampleRate = 44100;
    if (side.raw) {
      const length = Math.min(
        side.trimLength || targetSeconds(kind),
        targetSeconds(kind),
        side.raw.duration,
      );
      samples = trimDiyAudio(side.raw, side.trimStart, length);
    } else if (side.saved) {
      samples = side.saved.samples;
      sampleRate = side.saved.sampleRate;
    }
    if (!samples || samples.length === 0) return;
    const context = await getAudioContext();
    if (!context) return;
    stopPreview();
    const buffer = context.createBuffer(1, samples.length, sampleRate);
    buffer.getChannelData(0).set(samples);
    const source = context.createBufferSource();
    source.buffer = buffer;
    source.connect(context.destination);
    source.start();
    previewSourceRef.current = source;

    if (previewRafRef.current !== null) {
      window.cancelAnimationFrame(previewRafRef.current);
      previewRafRef.current = null;
    }
    const startedAt = context.currentTime;
    const durationSeconds = samples.length / sampleRate;
    setPreviewState({ kind, progress: 0 });
    const tick = (): void => {
      const progress = Math.min(1, Math.max(0, (context.currentTime - startedAt) / durationSeconds));
      setPreviewState({ kind, progress });
      if (progress < 1) {
        previewRafRef.current = window.requestAnimationFrame(tick);
      } else {
        previewRafRef.current = null;
        setPreviewState(null);
      }
    };
    previewRafRef.current = window.requestAnimationFrame(tick);
  }, [getAudioContext, sides, stopPreview]);

  const save = useCallback(async (kind: DiySoundKind): Promise<void> => {
    const side = sides[kind];
    if (!side.raw || side.saving) return;
    const length = Math.min(
      side.trimLength || targetSeconds(kind),
      targetSeconds(kind),
      side.raw.duration,
    );
    const samples = trimDiyAudio(side.raw, side.trimStart, length);
    if (samples.length === 0) {
      updateSide(kind, { error: '截取范围为空，请调整起点' });
      return;
    }
    const dataUrl = encodeWavDataUrl(samples);
    updateSide(kind, { saving: true, error: null, message: null });
    const result = await onSave(kind, dataUrl);
    updateSide(kind, {
      saving: false,
      raw: null,
      saved: decodeWavDataUrl(dataUrl),
      trimStart: 0,
      trimLength: 0,
      message: saveResultNote(result),
      messageTone: result.ok ? 'ok' : (result.status === 'failed' ? 'error' : 'info'),
    });
  }, [onSave, sides, updateSide]);

  const handleUse = useCallback(async (): Promise<void> => {
    if (using) return;
    const pending = (['accent', 'weak'] as const).filter((kind) => (
      sides[kind].raw && !sides[kind].saving
    ));
    if (pending.length === 0) {
      onClose();
      return;
    }
    setUsing(true);
    for (const kind of pending) {
      await save(kind);
    }
    setUsing(false);
    onClose();
  }, [onClose, save, sides, using]);

  if (!open) return null;

  const handleBackdrop = (event: React.MouseEvent<HTMLDivElement>): void => {
    if (event.target === event.currentTarget && !recordingSideRef.current) onClose();
  };

  const renderSide = (kind: DiySoundKind): React.ReactNode => {
    const side = sides[kind];
    const target = targetSeconds(kind);
    const samples = side.raw?.samples ?? side.saved?.samples ?? null;
    const duration = side.raw?.duration ?? (side.saved
      ? side.saved.samples.length / side.saved.sampleRate
      : 0);
    const editable = side.raw !== null;
    const maxLength = editable ? Math.min(target, duration) : duration;
    const minLength = editable ? Math.min(0.02, maxLength) : duration;
    const windowSeconds = editable
      ? Math.min(Math.max(minLength, side.trimLength || maxLength), maxLength)
      : duration;
    const windowStart = editable
      ? Math.min(side.trimStart, Math.max(0, duration - windowSeconds))
      : 0;
    const windowEnd = windowStart + windowSeconds;
    const previewProgress = previewState?.kind === kind ? previewState.progress : null;
    const playhead = previewProgress === null
      ? null
      : editable
        ? windowStart + previewProgress * windowSeconds
        : previewProgress * duration;
    const isRecording = recordingSide === kind;
    const isBusy = recordingSide !== null && recordingSide !== kind;
    const title = kind === 'accent' ? '重拍' : '弱拍';
    const subtitle = kind === 'accent' ? '上限 0.4 秒' : '上限 0.3 秒';

    return (
      <section className="flex min-w-0 flex-col rounded-2xl border border-stone-300/70 bg-white/55 p-2.5 sm:p-3">
        <div className="flex items-center justify-between gap-2">
          <div className="flex min-w-0 items-baseline gap-2">
            <h3 className="text-sm font-semibold text-stone-700">{title}</h3>
            <span className="text-[9px] text-stone-400">{subtitle}</span>
          </div>
          <button
            type="button"
            disabled={!samples}
            onClick={() => void preview(kind)}
            className="h-7 shrink-0 rounded-full border border-stone-300/80 bg-white/75 px-2.5 text-[10px] font-medium text-stone-600 transition hover:bg-white disabled:cursor-default disabled:opacity-40"
          >
            试听
          </button>
        </div>

        <button
          type="button"
          disabled={isBusy}
          onPointerDown={handleRecordStart(kind)}
          onPointerUp={handleRecordEnd}
          onPointerCancel={handleRecordEnd}
          onContextMenu={(event) => event.preventDefault()}
          className={`mt-2 flex h-10 touch-none select-none items-center justify-center gap-2 rounded-xl border text-[11px] font-semibold transition active:scale-[0.99] disabled:cursor-default disabled:opacity-40 ${
            isRecording
              ? 'border-[#c65f43] bg-[#e2785c] text-white'
              : 'border-stone-300/80 bg-white/85 text-stone-600 hover:bg-white'
          }`}
        >
          <span
            className={`h-2 w-2 rounded-full ${
              isRecording ? 'animate-pulse bg-white' : 'bg-[#e2785c]'
            }`}
            aria-hidden="true"
          />
          {isRecording
            ? `松开结束 · ${elapsed.toFixed(2)}s`
            : micState === 'requesting'
              ? '请允许麦克风…'
              : '按住录音'}
        </button>

        {samples && duration > 0 ? (
          <div className="mt-2">
            <Waveform
              samples={samples}
              duration={duration}
              start={windowStart}
              end={windowEnd}
              minDuration={minLength}
              maxDuration={maxLength}
              editable={editable}
              playhead={playhead}
              rotated={forcedLandscape}
              onChange={(nextStart, nextEnd) => updateSide(kind, {
                trimStart: nextStart,
                trimLength: Math.max(0, nextEnd - nextStart),
              })}
            />
            <p className="mt-1.5 text-[9px] leading-3 text-stone-400">
              {editable
                ? '建议初始位置紧贴发音点，避免开头留白；拖动两端带柄细线微调。'
                : '已保存样本；重新录音可以再次调整截取。'}
            </p>
            <div className="mt-1 flex items-center justify-between text-[9px] text-stone-400">
              <span>{editable ? `当前 ${windowSeconds.toFixed(2)}s` : '已保存'}</span>
              <span className="font-mono">
                {editable
                  ? `${windowStart.toFixed(2)}–${windowEnd.toFixed(2)}s · 上限 ${maxLength.toFixed(2)}s`
                  : `${duration.toFixed(2)}s`}
              </span>
            </div>
          </div>
        ) : (
          <div className="mt-2 grid h-[92px] place-items-center rounded-lg border border-dashed border-stone-300/70 bg-[#f3f1e6] text-[10px] text-stone-400">
            还没有录音
          </div>
        )}

        {side.error && (
          <p className="mt-1.5 text-[9px] leading-3 text-[#b4523a]">{side.error}</p>
        )}
        {side.message && (
          <p
            className={`mt-1.5 text-[9px] leading-3 ${
              side.messageTone === 'ok'
                ? 'text-[#4f7a52]'
                : side.messageTone === 'error'
                  ? 'text-[#b4523a]'
                  : 'text-stone-500'
            }`}
          >
            {side.message}
          </p>
        )}
      </section>
    );
  };

  return (
    <div
      className="absolute inset-0 z-50 flex items-center justify-center bg-stone-900/40 p-10"
      onMouseDown={handleBackdrop}
    >
      <section
        role="dialog"
        aria-modal="true"
        aria-label="DIY 音效录制"
        className="flex max-h-full w-full max-w-2xl flex-col overflow-hidden rounded-2xl border border-white/80 bg-[#f8f4e9] shadow-[0_24px_70px_-30px_rgba(40,45,35,0.7)]"
      >
        <header className="flex items-start justify-between gap-2 border-b border-stone-300/60 px-3 py-2.5 sm:px-4">
          <div>
            <h2 className="text-sm font-semibold text-stone-700">DIY 音效</h2>
            <p className="mt-0.5 text-[10px] leading-4 text-stone-500">
              左重拍、右弱拍；按住录音，松开结束。录音结束后自动裁到声音前后；截取长度以 0.4 / 0.3 秒为上限，保存会覆盖旧录音。
            </p>
          </div>
          <button
            type="button"
            onClick={() => void handleUse()}
            disabled={using || recordingSide !== null}
            aria-label="使用并关闭 DIY 音效"
            className="h-8 shrink-0 rounded-full bg-[#4c6b52] px-3.5 text-[11px] font-semibold text-white transition hover:bg-[#3f5b45] active:scale-95 disabled:opacity-50"
          >
            {using ? '使用中…' : '使用'}
          </button>
        </header>

        <div className="grid min-h-0 flex-1 grid-cols-2 gap-2 overflow-y-auto p-2 sm:gap-3 sm:p-3">
          {renderSide('accent')}
          {renderSide('weak')}
        </div>

        <footer className="border-t border-stone-300/60 px-3 py-2 sm:px-4">
          <p className="text-[9px] leading-3 text-stone-400">{storageNote(storageStatus)}</p>
          <p className="mt-0.5 text-[9px] leading-3 text-stone-400">
            未录制的一侧会暂时使用内置“咚 / 哒”作为兜底。
          </p>
          {micError && (
            <p className="mt-1 text-[9px] leading-3 text-[#b4523a]">{micError}</p>
          )}
        </footer>
      </section>
    </div>
  );
};
