import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { BeatEngine } from './beatEngine';
import { MetronomeScene } from './scene';
import { PillSelect } from './PillSelect';
import { BPM_MAX, BPM_MIN, DEFAULT_BPM } from './math';
import { METER_IDS, METERS, NOISE_PRESETS, PATH_STYLES, SOUND_OPTIONS } from './types';
import type { BeatSnapshot, MeterId, NoisePreset, PathStyle, PlaybackStatus, SoundId } from './types';

const ACCENT = '#e2785c';
const BEAT_COLOR = '#3f6f62';

const PlayIcon: React.FC = () => (
  <svg viewBox="0 0 24 24" className="h-5 w-5" aria-hidden="true">
    <path d="M8 5.2v13.6L18.8 12 8 5.2Z" fill="currentColor" />
  </svg>
);

const PauseIcon: React.FC = () => (
  <svg viewBox="0 0 24 24" className="h-5 w-5" aria-hidden="true">
    <rect x="7" y="5" width="3.6" height="14" rx="1.2" fill="currentColor" />
    <rect x="13.4" y="5" width="3.6" height="14" rx="1.2" fill="currentColor" />
  </svg>
);

const FullscreenIcon: React.FC<{ exit: boolean }> = ({ exit }) => (
  <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
    {exit ? (
      <>
        <path d="M9 4v5H4M15 4v5h5M9 20v-5H4M15 20v-5h5" strokeLinecap="round" strokeLinejoin="round" />
      </>
    ) : (
      <>
        <path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5" strokeLinecap="round" strokeLinejoin="round" />
      </>
    )}
  </svg>
);

const VolumeIcon: React.FC<{ muted: boolean }> = ({ muted }) => (
  <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
    <path d="M4 10v4h3l4 3.5v-11L7 10H4Z" strokeLinejoin="round" />
    {muted ? (
      <path d="m16 9 5 6M21 9l-5 6" strokeLinecap="round" />
    ) : (
      <>
        <path d="M15.5 9.2a4 4 0 0 1 0 5.6" strokeLinecap="round" />
        <path d="M18 6.8a7.5 7.5 0 0 1 0 10.4" strokeLinecap="round" />
      </>
    )}
  </svg>
);

const initialState = (): BeatSnapshot => {
  const meter = METERS['4/4'];
  return {
    positionBeats: 0,
    bpm: DEFAULT_BPM,
    status: 'stopped',
    meter,
    barIndex: 0,
    beatIndex: 0,
    phase: 0,
    revision: 0,
  };
};

const statusLabel = (status: PlaybackStatus): string => {
  if (status === 'playing') return '播放中';
  if (status === 'paused') return '已暂停';
  return '已停止';
};

export const Metronome3D: React.FC = () => {
  const shellRef = useRef<HTMLDivElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const engineRef = useRef<BeatEngine | null>(null);
  const sceneRef = useRef<MetronomeScene | null>(null);

  const [snapshot, setSnapshot] = useState<BeatSnapshot>(initialState);
  const [bpm, setBpm] = useState(DEFAULT_BPM);
  const [meterId, setMeterId] = useState<MeterId>('4/4');
  const [sound, setSound] = useState<SoundId>('wood');
  const [volume, setVolume] = useState(0.8);
  const [pathStyle, setPathStyle] = useState<PathStyle>('curve');
  const [noisePreset, setNoisePreset] = useState<NoisePreset>('wave');
  const [status, setStatus] = useState<PlaybackStatus>('stopped');
  const [ready, setReady] = useState(false);
  const [failed, setFailed] = useState(false);
  const [fullscreen, setFullscreen] = useState(false);
  const [immersive, setImmersive] = useState(false);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    setFailed(false);
    const engine = new BeatEngine('4/4', DEFAULT_BPM);
    engineRef.current = engine;
    let scene: MetronomeScene | null = null;
    const reduceMotion = typeof window.matchMedia === 'function'
      && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    try {
      scene = new MetronomeScene(container, engine, reduceMotion);
      sceneRef.current = scene;
    } catch {
      setFailed(true);
    }

    const sync = (): void => {
      setSnapshot(engine.read());
      setBpm(engine.bpm);
      setMeterId(engine.meterDefinition.id);
      setStatus(engine.status);
      setSound(engine.sound);
      setVolume(engine.volume);
    };
    const unsubscribe = engine.subscribe(sync);
    const timer = window.setInterval(sync, 80);

    const handleVisibility = (): void => {
      const hidden = document.visibilityState === 'hidden';
      engine.handleVisibility(hidden);
      scene?.setRunning(!hidden);
      sync();
    };
    document.addEventListener('visibilitychange', handleVisibility);
    setReady(true);
    sync();

    return () => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', handleVisibility);
      unsubscribe();
      scene?.dispose();
      engine.dispose();
      sceneRef.current = null;
      engineRef.current = null;
    };
  }, []);

  useEffect(() => {
    const handler = (): void => {
      const active = document.fullscreenElement === shellRef.current;
      setFullscreen(active);
      if (active) setImmersive(false);
    };
    document.addEventListener('fullscreenchange', handler);
    return () => document.removeEventListener('fullscreenchange', handler);
  }, []);

  const handleToggle = useCallback((): void => {
    const engine = engineRef.current;
    if (!engine) return;
    engine.toggle();
    setSnapshot(engine.read());
    setStatus(engine.status);
  }, []);

  const handleBpm = useCallback((value: number): void => {
    const engine = engineRef.current;
    if (!engine) return;
    engine.setBpm(value);
    setBpm(engine.bpm);
  }, []);

  const handleStepBpm = useCallback((delta: number): void => {
    const engine = engineRef.current;
    if (!engine) return;
    engine.setBpm(engine.bpm + delta);
    setBpm(engine.bpm);
  }, []);

  const handleTap = useCallback((): void => {
    const engine = engineRef.current;
    if (!engine) return;
    setBpm(engine.tap());
  }, []);

  const handleStop = useCallback((): void => {
    const engine = engineRef.current;
    if (!engine) return;
    engine.stop();
    setSnapshot(engine.read());
    setStatus(engine.status);
  }, []);

  const handleMeter = useCallback((value: MeterId): void => {
    const engine = engineRef.current;
    if (!engine) return;
    engine.setMeter(value);
    setMeterId(value);
    setSnapshot(engine.read());
    setStatus(engine.status);
  }, []);

  const handleSound = useCallback((value: SoundId): void => {
    engineRef.current?.setSound(value);
    setSound(value);
  }, []);

  const handleVolume = useCallback((value: number): void => {
    engineRef.current?.setVolume(value);
    setVolume(value);
  }, []);

  const handlePath = useCallback((value: PathStyle): void => {
    setPathStyle(value);
    sceneRef.current?.setPathStyle(value);
  }, []);

  const handleNoise = useCallback((value: NoisePreset): void => {
    setNoisePreset(value);
    sceneRef.current?.setNoisePreset(value);
  }, []);

  const handleFullscreen = useCallback((): void => {
    const shell = shellRef.current;
    if (!shell) return;
    if (document.fullscreenElement) {
      void document.exitFullscreen().catch(() => undefined);
      setImmersive(false);
      return;
    }
    if (immersive) {
      setImmersive(false);
      return;
    }

    // 先进入 CSS 全屏作为兜底；原生全屏成功后再交给 Fullscreen API。
    setImmersive(true);
    if (typeof shell.requestFullscreen === 'function') {
      try {
        const request = shell.requestFullscreen();
        if (request) {
          request
            .then(() => {
              if (document.fullscreenElement === shell) setImmersive(false);
            })
            .catch(() => undefined);
        }
      } catch {
        // 保持 CSS 全屏
      }
    }
  }, [immersive]);

  const handleKeyDown = useCallback(
    (event: React.KeyboardEvent<HTMLDivElement>): void => {
      if (event.code === 'Escape' && immersive) {
        setImmersive(false);
        return;
      }
      const target = event.target as HTMLElement;
      if (target.tagName === 'INPUT' || target.tagName === 'SELECT' || target.tagName === 'BUTTON') return;
      if (event.code === 'Space') {
        event.preventDefault();
        handleToggle();
      } else if (event.code === 'ArrowUp') {
        event.preventDefault();
        handleStepBpm(1);
      } else if (event.code === 'ArrowDown') {
        event.preventDefault();
        handleStepBpm(-1);
      }
    },
    [handleStepBpm, handleToggle, immersive],
  );

  useEffect(() => {
    if (!immersive) return;
    const previous = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = previous;
    };
  }, [immersive]);

  const beats = useMemo(() => METERS[meterId].beatsPerBar, [meterId]);
  const accentBeats = METERS[meterId].accentBeats;
  const expanded = fullscreen || immersive;
  const heightStyle = expanded ? { height: '100vh' } : { height: 'min(68vh, 660px)' };

  return (
    <div
      ref={shellRef}
      role="application"
      tabIndex={0}
      aria-label="Low Poly 三维节拍器"
      onKeyDown={handleKeyDown}
      className={`w-full overflow-hidden bg-[#cfe4ea] shadow-[0_24px_60px_-32px_rgba(62,72,55,0.55)] outline-none ring-offset-2 focus-visible:ring-2 focus-visible:ring-[#e2785c] ${
        expanded ? 'fixed inset-0 z-50 rounded-none' : 'relative rounded-[28px] border border-white/60'
      }`}
      style={heightStyle}
    >
      <div ref={containerRef} className="absolute inset-0" aria-hidden="true" />

      {failed && (
        <div className="absolute inset-0 grid place-items-center bg-[#cfe4ea] p-6 text-center">
          <div>
            <p className="text-sm font-semibold text-stone-700">当前浏览器无法创建 WebGL 场景</p>
            <p className="mt-2 text-xs text-stone-500">请尝试更新浏览器或开启硬件加速。节拍音频仍可正常使用。</p>
          </div>
        </div>
      )}

      <div className="pointer-events-none absolute inset-0 flex flex-col justify-between p-2.5 sm:p-5">
        <div className="flex items-start justify-between gap-2 sm:gap-3">
          <div className="pointer-events-auto rounded-2xl border border-white/70 bg-[#f8f4e9]/85 px-3 py-2.5 shadow-[0_12px_30px_-18px_rgba(60,70,55,0.55)] backdrop-blur-md sm:px-4 sm:py-3">
            <div className="hidden items-center gap-2 text-[9px] font-semibold uppercase tracking-[0.3em] text-stone-500 sm:flex">
              <span className="h-1.5 w-1.5 rounded-full" style={{ background: ACCENT }} />
              Low Poly Metronome
            </div>
            <div className="flex items-end gap-2 sm:mt-1.5 sm:gap-3">
              <div>
                <div className="flex items-end gap-1">
                  <span className="font-mono text-3xl leading-none tracking-tight text-stone-800 sm:text-5xl">{bpm}</span>
                  <span className="pb-0.5 text-[9px] font-semibold tracking-[0.2em] text-stone-500 sm:pb-1 sm:text-[10px]">BPM</span>
                </div>
                <input
                  aria-label="BPM"
                  type="range"
                  min={BPM_MIN}
                  max={BPM_MAX}
                  value={bpm}
                  onChange={(event) => handleBpm(Number(event.target.value))}
                  className="mt-1.5 h-1 w-24 cursor-pointer accent-[#e2785c] sm:mt-2 sm:w-40"
                />
              </div>
              <div className="pb-0.5 sm:pb-1">
                <div className="flex items-center gap-1 text-[10px] font-semibold text-stone-600 sm:text-[11px]">
                  <span>{meterId}</span>
                  <span className="text-stone-400">·</span>
                  <span className="font-normal text-stone-500">{statusLabel(status)}</span>
                </div>
                <div className="mt-1 flex items-center gap-1 sm:mt-1.5 sm:gap-1.5" aria-live="polite">
                  {Array.from({ length: beats }, (_, index) => {
                    const active = status !== 'stopped' && snapshot.beatIndex === index;
                    const accent = accentBeats.includes(index);
                    return (
                      <span
                        key={index}
                        className="block rounded-full transition-all duration-150"
                        style={{
                          width: accent ? 8 : 5,
                          height: accent ? 8 : 5,
                          background: active ? (accent ? ACCENT : BEAT_COLOR) : 'rgba(120,113,100,0.25)',
                          transform: active ? 'scale(1.12)' : 'scale(1)',
                        }}
                      />
                    );
                  })}
                </div>
              </div>
            </div>
            <div className="mt-1 hidden text-[10px] text-stone-500 sm:block">
              第 {status === 'stopped' ? 1 : snapshot.barIndex + 1} 小节 · 第 {snapshot.beatIndex + 1} 拍
            </div>
          </div>

          <div className="pointer-events-auto flex items-center gap-2">
            <div className="hidden rounded-full border border-white/70 bg-[#f8f4e9]/80 px-3 py-2 text-[10px] font-medium text-stone-500 shadow-sm backdrop-blur-md sm:block">
              空格 播放 / 暂停
            </div>
            <button
              type="button"
              onClick={handleFullscreen}
              aria-label={expanded ? '退出全屏' : '全屏'}
              className="grid h-9 w-9 place-items-center rounded-full border border-white/70 bg-[#f8f4e9]/85 text-stone-600 shadow-sm backdrop-blur-md transition hover:bg-white hover:text-stone-800 sm:h-10 sm:w-10"
            >
              <FullscreenIcon exit={expanded} />
            </button>
          </div>
        </div>

        <div className="pointer-events-auto mx-auto w-full max-w-3xl rounded-2xl border border-white/70 bg-[#f8f4e9]/88 p-2.5 shadow-[0_18px_40px_-24px_rgba(60,70,55,0.6)] backdrop-blur-md sm:p-3">
          <div className="flex flex-wrap items-center justify-center gap-1.5 sm:gap-2">
            <button
              type="button"
              onClick={handleToggle}
              disabled={!ready}
              aria-label={status === 'playing' ? '暂停' : '播放'}
              className="grid h-12 w-12 shrink-0 place-items-center rounded-full text-white shadow-[0_10px_20px_-10px_rgba(226,120,92,0.9)] transition hover:brightness-105 active:scale-95 disabled:opacity-50"
              style={{ background: ACCENT }}
            >
              {status === 'playing' ? <PauseIcon /> : <PlayIcon />}
            </button>

            <div className="flex items-center rounded-full border border-stone-300/80 bg-white/70 p-0.5">
              <button
                type="button"
                onClick={() => handleStepBpm(-1)}
                disabled={!ready}
                aria-label="降低 BPM"
                className="grid h-8 w-8 place-items-center rounded-full text-lg leading-none text-stone-600 transition hover:bg-white disabled:opacity-40"
              >
                −
              </button>
              <span className="min-w-[3.2rem] text-center font-mono text-xs font-semibold text-stone-600">{bpm}</span>
              <button
                type="button"
                onClick={() => handleStepBpm(1)}
                disabled={!ready}
                aria-label="提高 BPM"
                className="grid h-8 w-8 place-items-center rounded-full text-lg leading-none text-stone-600 transition hover:bg-white disabled:opacity-40"
              >
                +
              </button>
            </div>

            <button
              type="button"
              onClick={handleTap}
              disabled={!ready}
              className="h-9 rounded-full border border-stone-300/80 bg-white/80 px-3 text-[10px] font-bold tracking-[0.18em] text-stone-600 transition hover:bg-white disabled:opacity-40"
            >
              TAP
            </button>

            <button
              type="button"
              onClick={handleStop}
              disabled={!ready}
              className="h-9 rounded-full border border-stone-300/80 bg-white/60 px-3 text-[10px] font-medium text-stone-500 transition hover:bg-white disabled:opacity-40"
            >
              停止
            </button>

            <PillSelect<MeterId>
              label="拍号"
              value={meterId}
              options={METER_IDS.map((id) => ({ value: id, label: METERS[id].label }))}
              onChange={handleMeter}
              disabled={!ready}
            />

            <PillSelect<SoundId>
              label="音效"
              value={sound}
              options={SOUND_OPTIONS.map((option) => ({ value: option.id, label: option.label }))}
              onChange={handleSound}
              disabled={!ready}
            />

            <PillSelect<PathStyle>
              label="路径形态"
              value={pathStyle}
              options={PATH_STYLES.map((option) => ({ value: option.id, label: option.label }))}
              onChange={handlePath}
            />

            <PillSelect<NoisePreset>
              label="起伏预设"
              value={noisePreset}
              options={NOISE_PRESETS.map((option) => ({ value: option.id, label: option.label, hint: option.hint }))}
              onChange={handleNoise}
              align="right"
            />

            <div className="flex items-center gap-1.5 rounded-full border border-stone-300/80 bg-white/70 px-2 py-1 sm:px-2.5">
              <span className="text-stone-500">
                <VolumeIcon muted={volume <= 0.01} />
              </span>
              <input
                aria-label="音量"
                type="range"
                min={0}
                max={1}
                step={0.01}
                value={volume}
                onChange={(event) => handleVolume(Number(event.target.value))}
                className="h-1 w-14 cursor-pointer accent-[#e2785c] sm:w-24"
              />
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

export default Metronome3D;
