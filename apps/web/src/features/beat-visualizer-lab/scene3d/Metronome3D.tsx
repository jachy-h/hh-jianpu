import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { BeatEngine } from './beatEngine';
import { BeatNoteSelect } from './BeatNoteSelect';
import { loadIslandModels } from './islandModels';
import type { IslandModelLibrary } from './islandModels';
import { MetronomeScene } from './scene';
import {
  CAMERA_TUNING_LIMITS,
  DEFAULT_CAMERA_TUNING,
  cameraPitchDegrees,
  defaultCameraTuningFor,
  isCompactViewport,
} from './camera';
import type { CameraTuning } from './camera';
import {
  CAMERA_DEBUG_RULE_TEXT,
  registerCameraDebugTap,
} from './cameraDebug';
import { useForcedLandscape } from './ForcedLandscapeContext';
import { LeaderboardPanel } from './LeaderboardPanel';
import { DiySoundModal } from './DiySoundModal';
import { useDiySounds } from './useDiySounds';
import { updateKeepScreenOn } from './minitool';
import { formatBeatCount } from './practice';
import { usePracticeBeats } from './usePracticeBeats';
import { usePracticeLeaderboard } from './usePracticeLeaderboard';
import { PillSelect } from './PillSelect';
import { VolumeControl } from './VolumeControl';
import { BPM_MAX, BPM_MIN, DEFAULT_BPM } from './math';
import {
  METER_IDS,
  METERS,
  NOISE_PRESETS,
  SOUND_OPTIONS,
} from './types';
import type { BeatNote, BeatSnapshot, MeterId, NoisePreset, PlaybackStatus, SoundId } from './types';
import './metronome3d.css';

const ACCENT = '#e2785c';
const BEAT_COLOR = '#3f6f62';

/** 规则只在模块初始化时打印一次，避免 StrictMode 重复输出。 */
let cameraDebugRuleLogged = false;

interface TuningFieldProps {
  label: string;
  hint: string;
  value: number;
  min: number;
  max: number;
  step: number;
  onChange: (value: number) => void;
}

const TuningField: React.FC<TuningFieldProps> = ({
  label,
  hint,
  value,
  min,
  max,
  step,
  onChange,
}) => {
  const clamp = (next: number): number => {
    if (!Number.isFinite(next)) return min;
    const stepped = Math.round(next / step) * step;
    const bounded = Math.min(max, Math.max(min, stepped));
    return Number(bounded.toFixed(4));
  };
  return (
    <label className="block">
      <span className="flex items-center justify-between gap-2 text-[10px] font-medium text-stone-600">
        <span>{label}</span>
        <input
          type="number"
          min={min}
          max={max}
          step={step}
          value={value}
          aria-label={label}
          onChange={(event) => onChange(clamp(Number(event.target.value)))}
          className="w-16 rounded-md border border-stone-300/80 bg-white/80 px-1.5 py-0.5 text-right font-mono text-[11px] text-stone-700 outline-none focus:border-[#e2785c]"
        />
      </span>
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        aria-label={`${label}滑杆`}
        onChange={(event) => onChange(clamp(Number(event.target.value)))}
        className="mt-1.5 h-1 w-full cursor-pointer accent-[#e2785c]"
      />
      <span className="mt-1 block text-[9px] leading-3 text-stone-400">{hint}</span>
    </label>
  );
};

interface CameraTuningPanelProps {
  value: CameraTuning;
  onChange: (patch: Partial<CameraTuning>) => void;
  onReset: () => void;
  onClose?: () => void;
}

const CameraTuningPanel: React.FC<CameraTuningPanelProps> = ({
  value,
  onChange,
  onReset,
  onClose,
}) => {
  const pitch = cameraPitchDegrees(value);

  return (
    <div className="rounded-2xl border border-stone-300/70 bg-[#f8f4e9]/95 p-3 shadow-[0_12px_30px_-24px_rgba(60,70,55,0.5)] backdrop-blur-sm sm:p-4">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <p className="text-xs font-semibold text-stone-700">镜头与运动调试</p>
          <p className="mt-0.5 text-[10px] leading-4 text-stone-500">
            俯角越小，下坡越明显。降到约 10° 以下时会看到连续下降段；接近 0° 最像侧视，20° 以上会重新变成逐级上升的台阶。
          </p>
        </div>
        <div className="flex items-center gap-1.5">
          <span className="rounded-full border border-[#e2785c]/40 bg-[#e2785c]/10 px-2 py-0.5 font-mono text-[10px] font-semibold text-[#a94f36]">
            俯角 {pitch.toFixed(1)}°
          </span>
          <button
            type="button"
            onClick={onReset}
            className="rounded-full border border-stone-300/80 bg-white/70 px-2.5 py-1 text-[10px] font-medium text-stone-500 transition hover:bg-white hover:text-stone-700"
          >
            重置
          </button>
          {onClose && (
            <button
              type="button"
              onClick={onClose}
              aria-label="关闭镜头调试"
              className="grid h-7 w-7 place-items-center rounded-full border border-stone-300/80 bg-white/70 text-sm leading-none text-stone-500 transition hover:bg-white hover:text-stone-700"
            >
              ×
            </button>
          )}
        </div>
      </div>

      <p className="mt-2 font-mono text-[10px] text-stone-500">
        高度 {value.height.toFixed(1)} · 侧向 {value.lateral.toFixed(1)} · 后退 {value.back.toFixed(1)}
      </p>

      <div className="mt-3 grid gap-3 sm:grid-cols-3">
        <TuningField
          label="镜头高度"
          hint="越低越接近侧视，下坡越明显"
          value={value.height}
          min={CAMERA_TUNING_LIMITS.height.min}
          max={CAMERA_TUNING_LIMITS.height.max}
          step={0.1}
          onChange={(height) => onChange({ height })}
        />
        <TuningField
          label="镜头侧向"
          hint="越大越从侧面看路径"
          value={value.lateral}
          min={CAMERA_TUNING_LIMITS.lateral.min}
          max={CAMERA_TUNING_LIMITS.lateral.max}
          step={0.5}
          onChange={(lateral) => onChange({ lateral })}
        />
        <TuningField
          label="镜头后退"
          hint="越大越像远眺，画面更平"
          value={value.back}
          min={CAMERA_TUNING_LIMITS.back.min}
          max={CAMERA_TUNING_LIMITS.back.max}
          step={0.5}
          onChange={(back) => onChange({ back })}
        />
      </div>

      <div className="mt-3 border-t border-stone-300/60 pt-2 text-[10px] font-medium text-stone-500">
        前进跟随（Z）
      </div>
      <div className="mt-2 grid gap-3 sm:grid-cols-3">
        <TuningField
          label="镜头跟随"
          hint="0 = 岛匀速 / 1 = 紧跟球（Z）"
          value={value.follow}
          min={0}
          max={1}
          step={0.05}
          onChange={(follow) => onChange({ follow })}
        />
        <TuningField
          label="跟随阻尼"
          hint="越大，镜头跟得越紧"
          value={value.lambda}
          min={1}
          max={12}
          step={0.5}
          onChange={(lambda) => onChange({ lambda })}
        />
        <TuningField
          label="最大落后"
          hint="镜头最多落后球的距离"
          value={value.maxLag}
          min={2}
          max={12}
          step={0.5}
          onChange={(maxLag) => onChange({ maxLag })}
        />
      </div>
    </div>
  );
};

const initialState = (): BeatSnapshot => {
  const meter = METERS['4/4'];
  return {
    positionBeats: 0,
    bpm: DEFAULT_BPM,
    status: 'stopped',
    meter,
    barIndex: 0,
    beatIndex: 0,
    accentBeats: meter.accentBeats,
    phase: 0,
    beatNote: 1,
    noteIndex: 0,
    notePhase: 0,
    absoluteNote: 0,
    revision: 0,
  };
};

const statusLabel = (status: PlaybackStatus): string => {
  if (status === 'playing') return '播放中';
  if (status === 'paused') return '已暂停';
  return '已停止';
};

export interface Metronome3DProps {
  /** 让场景填满父容器，而不是固定为 68vh 卡片高度。 */
  readonly fill?: boolean;
  /** 是否显示镜头调试入口；fill 模式下是工具栏按钮 + 右侧浮层，否则在画布下方。 */
  readonly showCameraTuning?: boolean;
}

export const Metronome3D: React.FC<Metronome3DProps> = ({
  fill = false,
  showCameraTuning = true,
}) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const engineRef = useRef<BeatEngine | null>(null);
  const sceneRef = useRef<MetronomeScene | null>(null);
  const introStartingRef = useRef(false);

  const [snapshot, setSnapshot] = useState<BeatSnapshot>(initialState);
  const [bpm, setBpm] = useState(DEFAULT_BPM);
  const [meterId, setMeterId] = useState<MeterId>('4/4');
  const [accentBeats, setAccentBeats] = useState<readonly number[]>(METERS['4/4'].accentBeats);
  const [beatNotes, setBeatNotes] = useState<readonly BeatNote[]>(
    Array.from({ length: METERS['4/4'].beatsPerBar }, () => 1 as BeatNote),
  );
  const [sound, setSound] = useState<SoundId>('wood');
  const diySounds = useDiySounds();
  const diySoundsRef = useRef(diySounds);
  diySoundsRef.current = diySounds;
  const [diyModalOpen, setDiyModalOpen] = useState(false);
  const [volume, setVolume] = useState(0.8);
  const [noisePreset, setNoisePreset] = useState<NoisePreset>('wave');
  const [defaultCameraTuning] = useState<CameraTuning>(() => (
    typeof window === 'undefined'
      ? { ...DEFAULT_CAMERA_TUNING }
      : defaultCameraTuningFor(isCompactViewport(window.innerWidth))
  ));
  const [cameraTuning, setCameraTuning] = useState<CameraTuning>(defaultCameraTuning);
  const [cameraPanelOpen, setCameraPanelOpen] = useState(false);
  const [cameraDebugVisible, setCameraDebugVisible] = useState(false);
  const cameraDebugTapsRef = useRef<number[]>([]);
  const cameraTuningRef = useRef(cameraTuning);
  cameraTuningRef.current = cameraTuning;
  const [status, setStatus] = useState<PlaybackStatus>('stopped');
  const [ready, setReady] = useState(false);
  const [failed, setFailed] = useState(false);
  const [contextLost, setContextLost] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [bpmDraft, setBpmDraft] = useState<string | null>(null);
  const [leaderboardOpen, setLeaderboardOpen] = useState(false);
  const bpmInputRef = useRef<HTMLInputElement>(null);
  const bpmEditStartRef = useRef(bpm);
  const editingBpm = bpmDraft !== null;
  // CSS 旋转的强制横屏下，系统数字键盘仍会按竖屏弹出；
  // 此时改用场景内的自制数字键盘，避免键盘方向错误和遮挡。
  const forcedLandscape = useForcedLandscape();
  const useCustomBpmKeypad = forcedLandscape;
  const {
    totalBeats,
    sessionBeats,
    storageStatus,
    getStats,
    flush,
    resetSession,
  } = usePracticeBeats(snapshot.positionBeats);
  const {
    availability: leaderboardAvailability,
    reportProgress,
  } = usePracticeLeaderboard();

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    setFailed(false);
    setContextLost(false);
    const engine = new BeatEngine('4/4', DEFAULT_BPM);
    engineRef.current = engine;
    engine.setDiySamples(diySoundsRef.current.accent, diySoundsRef.current.weak);
    let scene: MetronomeScene | null = null;
    let models: IslandModelLibrary | null = null;
    let cancelled = false;
    const reduceMotion = typeof window.matchMedia === 'function'
      && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    const sync = (): void => {
      setSnapshot(engine.read());
      setBpm(engine.bpm);
      setMeterId(engine.meterDefinition.id);
      setAccentBeats(engine.accentBeats);
      setBeatNotes(engine.beatNotes);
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

    const boot = async (): Promise<void> => {
      try {
        const loaded = await loadIslandModels();
        if (cancelled) {
          loaded.dispose();
          return;
        }
        models = loaded;
        scene = new MetronomeScene(
          container,
          engine,
          reduceMotion,
          loaded,
          () => {
            if (!cancelled) setContextLost(true);
          },
        );
        scene.setCameraTuning(cameraTuningRef.current);
        sceneRef.current = scene;
        if (document.visibilityState === 'hidden') scene.setRunning(false);
      } catch {
        models?.dispose();
        models = null;
        if (!cancelled) setFailed(true);
      }
    };
    void boot();

    return () => {
      cancelled = true;
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', handleVisibility);
      unsubscribe();
      if (scene) {
        scene.dispose();
      } else {
        models?.dispose();
      }
      scene = null;
      models = null;
      sceneRef.current = null;
      engineRef.current = null;
      engine.dispose();
    };
  }, [attempt]);

  useEffect(() => {
    sceneRef.current?.setCameraTuning(cameraTuning);
  }, [cameraTuning]);

  useEffect(() => {
    engineRef.current?.setDiySamples(diySounds.accent, diySounds.weak);
  }, [diySounds.accent, diySounds.weak]);

  // 隐藏入口的规则只在初始化时打印一次，方便调试时想起这个手势。
  useEffect(() => {
    if (!showCameraTuning || cameraDebugRuleLogged) return;
    cameraDebugRuleLogged = true;
    console.info(CAMERA_DEBUG_RULE_TEXT);
  }, [showCameraTuning]);

  // 离开暂停状态后作废未完成的连续点击，避免下次暂停时误触发。
  useEffect(() => {
    if (status !== 'paused') cameraDebugTapsRef.current = [];
  }, [status]);

  useEffect(() => {
    if (!editingBpm || useCustomBpmKeypad) return;
    const input = bpmInputRef.current;
    input?.focus();
    input?.select();
  }, [editingBpm, useCustomBpmKeypad]);

  useEffect(() => {
    if (status === 'playing' && bpmDraft !== null) setBpmDraft(null);
  }, [status, bpmDraft]);

  // 播放时底部工具栏收起，镜头调试浮层一并关闭，避免遮挡场景。
  useEffect(() => {
    if (status === 'playing') setCameraPanelOpen(false);
  }, [status]);

  // 暂停时提交一次成绩：此时本次练习拍数是一个稳定的检查点。
  useEffect(() => {
    if (status !== 'paused') return;
    const stats = getStats();
    if (stats.session <= 0) return;
    reportProgress(stats.total, stats.session);
  }, [status, getStats, reportProgress]);

  // 暂停后补一次本地存档，避免练习末尾的几拍只停留在内存里。
  useEffect(() => {
    if (status === 'paused') flush();
  }, [status, flush]);

  // 长时间连续练习时每 60 秒补交一次，避免中途关闭页面丢掉成绩。
  useEffect(() => {
    if (status !== 'playing' || leaderboardAvailability !== 'available') return;
    const timer = window.setInterval(() => {
      const stats = getStats();
      reportProgress(stats.total, stats.session);
    }, 60_000);
    return () => window.clearInterval(timer);
  }, [status, leaderboardAvailability, getStats, reportProgress]);

  // 切后台先落本地存档并上报，容器随后会暂停节拍。
  useEffect(() => {
    const handleHidden = (): void => {
      if (document.visibilityState !== 'hidden') return;
      flush();
      const stats = getStats();
      reportProgress(stats.total, stats.session);
    };
    document.addEventListener('visibilitychange', handleHidden);
    return () => document.removeEventListener('visibilitychange', handleHidden);
  }, [flush, getStats, reportProgress]);

  // 播放时申请屏幕常亮，暂停 / 切后台 / 卸载时撤销；客户端 9.55+ 才生效。
  useEffect(() => {
    if (status !== 'playing') return;
    void updateKeepScreenOn(true);
    return () => {
      void updateKeepScreenOn(false);
    };
  }, [status]);

  const handleRetry = useCallback((): void => {
    setFailed(false);
    setContextLost(false);
    setAttempt((current) => current + 1);
  }, []);

  const handleCameraTuning = useCallback((patch: Partial<CameraTuning>): void => {
    setCameraTuning((current) => ({ ...current, ...patch }));
  }, []);

  const handleResetCameraTuning = useCallback((): void => {
    setCameraTuning({ ...defaultCameraTuning });
  }, [defaultCameraTuning]);

  const handleToggleCameraPanel = useCallback((): void => {
    setCameraPanelOpen((current) => !current);
  }, []);

  const handleCloseCameraPanel = useCallback((): void => {
    setCameraPanelOpen(false);
  }, []);

  const handlePauseStatsClick = useCallback((event: React.MouseEvent<HTMLDivElement>): void => {
    event.stopPropagation();
    if (!showCameraTuning || cameraDebugVisible) return;
    const result = registerCameraDebugTap(cameraDebugTapsRef.current, performance.now());
    cameraDebugTapsRef.current = result.timestamps;
    if (!result.triggered) return;
    setCameraDebugVisible(true);
    setCameraPanelOpen(true);
  }, [cameraDebugVisible, showCameraTuning]);

  const handleToggle = useCallback((): void => {
    const engine = engineRef.current;
    if (!engine) return;
    if (engine.status === 'playing') {
      engine.pause();
      setSnapshot(engine.read());
      setStatus(engine.status);
      return;
    }
    if (introStartingRef.current) return;

    // 首次播放：球先落在首座岛上，同时预热音频上下文；
    // 落地那一帧才真正开始第一拍，避免声音被音频启动延迟拖到落地之后。
    if (engine.status === 'stopped' && sceneRef.current) {
      const drop = sceneRef.current.beginIntroDrop(() => {
        introStartingRef.current = false;
        engine.play();
        setSnapshot(engine.read());
        setStatus(engine.status);
      });
      if (drop > 0) {
        introStartingRef.current = true;
        engine.prepareAudio();
        return;
      }
    }

    engine.play();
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

  const handleStartBpmEdit = useCallback((): void => {
    bpmEditStartRef.current = bpm;
    // 打开时先清空，用户可直接输入新速度（原速度在取消或空值确认时恢复）。
    setBpmDraft('');
  }, [bpm]);

  const applyBpmDraftLive = useCallback((digits: string): void => {
    if (digits === '') return;
    const parsed = Number(digits);
    if (parsed >= BPM_MIN && parsed <= BPM_MAX) handleBpm(parsed);
  }, [handleBpm]);

  const handleBpmDraftChange = useCallback((raw: string): void => {
    // 只保留数字，且最多三位（BPM 上限为 240）。
    const digits = raw.replace(/\D/g, '').slice(0, 3);
    setBpmDraft(digits);
    // 输入过程中，区间内即时生效，滑杆与播放速度保持同步。
    applyBpmDraftLive(digits);
  }, [applyBpmDraftLive]);

  const handleBpmDigit = useCallback((digit: string): void => {
    const base = bpmDraft ?? '';
    // 前导 0 直接替换，避免出现 007 这类输入。
    const next = (base === '0' ? digit : `${base}${digit}`).slice(0, 3);
    setBpmDraft(next);
    applyBpmDraftLive(next);
  }, [applyBpmDraftLive, bpmDraft]);

  const handleBpmBackspace = useCallback((): void => {
    const next = (bpmDraft ?? '').slice(0, -1);
    setBpmDraft(next);
    applyBpmDraftLive(next);
  }, [applyBpmDraftLive, bpmDraft]);

  const handleCommitBpmDraft = useCallback((): void => {
    if (bpmDraft === null) return;
    const parsed = Number(bpmDraft);
    // 空值放弃修改；越界值交给引擎按上下限收敛。
    if (bpmDraft !== '' && Number.isFinite(parsed)) handleBpm(parsed);
    else if (bpmDraft === '') handleBpm(bpmEditStartRef.current);
    setBpmDraft(null);
  }, [bpmDraft, handleBpm]);

  const handleCancelBpmEdit = useCallback((): void => {
    if (bpmDraft === null) return;
    handleBpm(bpmEditStartRef.current);
    setBpmDraft(null);
  }, [bpmDraft, handleBpm]);

  useEffect(() => {
    if (!editingBpm || !useCustomBpmKeypad) return;
    const handler = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') {
        event.preventDefault();
        handleCancelBpmEdit();
      }
    };
    document.addEventListener('keydown', handler);
    return () => document.removeEventListener('keydown', handler);
  }, [editingBpm, useCustomBpmKeypad, handleCancelBpmEdit]);

  const handleMeter = useCallback((value: MeterId): void => {
    const engine = engineRef.current;
    if (!engine) return;
    engine.setMeter(value);
    setMeterId(value);
    setAccentBeats(engine.accentBeats);
    setBeatNotes(engine.beatNotes);
    setSnapshot(engine.read());
    setStatus(engine.status);
  }, []);

  const handleAccentToggle = useCallback((beatIndex: number): void => {
    const engine = engineRef.current;
    if (!engine) return;
    const current = engine.accentBeats;
    const next = current.includes(beatIndex)
      ? current.filter((beat) => beat !== beatIndex)
      : [...current, beatIndex];
    engine.setAccentBeats(next);
    setAccentBeats(engine.accentBeats);
    setSnapshot(engine.read());
  }, []);

  const handleBeatNote = useCallback((beatIndex: number, value: BeatNote): void => {
    const engine = engineRef.current;
    if (!engine) return;
    engine.setBeatNote(beatIndex, value);
    setBeatNotes(engine.beatNotes);
    setSnapshot(engine.read());
  }, []);

  const handleSound = useCallback((value: SoundId): void => {
    if (value === 'diy') setDiyModalOpen(true);
    engineRef.current?.setSound(value);
    setSound(value);
  }, []);

  const handleCloseDiyModal = useCallback((): void => {
    setDiyModalOpen(false);
  }, []);

  const handleVolume = useCallback((value: number): void => {
    engineRef.current?.setVolume(value);
    setVolume(value);
  }, []);

  const handleNoise = useCallback((value: NoisePreset): void => {
    setNoisePreset(value);
    sceneRef.current?.setNoisePreset(value);
  }, []);

  const handleOpenLeaderboard = useCallback((): void => {
    // 引导下落期间打开排行榜时取消尚未开始的播放，球回到悬停位。
    if (introStartingRef.current) {
      introStartingRef.current = false;
      sceneRef.current?.cancelIntroDrop();
    }
    const engine = engineRef.current;
    if (engine) {
      engine.pause();
      setSnapshot(engine.read());
      setStatus(engine.status);
    }
    const stats = getStats();
    flush();
    reportProgress(stats.total, stats.session);
    setLeaderboardOpen(true);
  }, [flush, getStats, reportProgress]);

  const handleCloseLeaderboard = useCallback((): void => {
    setLeaderboardOpen(false);
  }, []);

  const handleResetSession = useCallback((): void => {
    introStartingRef.current = false;
    resetSession();
    const engine = engineRef.current;
    if (engine) {
      engine.stop();
      setSnapshot(engine.read());
      setStatus(engine.status);
    }
    sceneRef.current?.reset();
  }, [resetSession]);

  const handleKeyDown = useCallback(
    (event: React.KeyboardEvent<HTMLDivElement>): void => {
      if (diyModalOpen) return;
      if (event.code === 'Escape' && bpmDraft !== null) {
        event.preventDefault();
        handleCancelBpmEdit();
        return;
      }
      if (event.code === 'Escape' && leaderboardOpen) {
        event.preventDefault();
        handleCloseLeaderboard();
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
    [bpmDraft, diyModalOpen, handleCancelBpmEdit, handleCloseLeaderboard, handleStepBpm, handleToggle, leaderboardOpen],
  );

  const beats = useMemo(() => METERS[meterId].beatsPerBar, [meterId]);
  const panelsHidden = status === 'playing';
  const heightStyle = fill ? undefined : { height: 'min(68vh, 660px)' };

  return (
    <div className={fill ? 'h-full w-full' : 'w-full'}>
    <div
      role="application"
      tabIndex={0}
      aria-label="飞岛三维节拍器"
      onKeyDown={handleKeyDown}
      className={`metronome-focus-fallback w-full overflow-hidden bg-[#cfe4ea] outline-none ring-offset-2 focus-visible:ring-2 focus-visible:ring-[#e2785c] ${
        fill
          ? 'relative h-full min-h-0 rounded-none'
          : 'relative rounded-[28px] border border-white/60 shadow-[0_24px_60px_-32px_rgba(62,72,55,0.55)]'
      }`}
      style={heightStyle}
    >
      <div ref={containerRef} className="absolute inset-0" aria-hidden="true" />

      <button
        type="button"
        onClick={handleToggle}
        disabled={!ready}
        tabIndex={-1}
        aria-label={status === 'playing' ? '暂停节拍' : '播放节拍'}
        className="absolute inset-0 z-0 h-full w-full cursor-pointer touch-manipulation appearance-none bg-transparent p-0 focus:outline-none disabled:cursor-default"
      />

      {(failed || contextLost) && (
        <div className="pointer-events-none absolute inset-0 z-10 grid place-items-center bg-[#cfe4ea] p-6 text-center">
          <div className="pointer-events-auto rounded-2xl bg-[#f8f4e9]/95 px-5 py-4 shadow-[0_18px_40px_-24px_rgba(60,70,55,0.6)]">
            <p className="text-sm font-semibold text-stone-700">
              {contextLost ? '三维渲染已停止' : '三维场景加载失败'}
            </p>
            <p className="mt-2 text-xs text-stone-500">
              {contextLost
                ? '图形资源被系统回收，节拍音频仍可正常使用。'
                : '可在本页重试，节拍音频仍可正常使用。'}
            </p>
            <button
              type="button"
              onClick={handleRetry}
              className="mt-3 h-9 rounded-full border border-stone-300/80 bg-white/80 px-4 text-[11px] font-semibold text-stone-600"
            >
              重新加载三维场景
            </button>
          </div>
        </div>
      )}

      <div className="pointer-events-none absolute inset-0 flex flex-col justify-between p-2.5 sm:p-5">
        {/* 左 / 右两列等宽，把速度卡片稳定在屏幕上方正中，避开小工具左上角的悬浮按钮。 */}
        <div className="grid grid-cols-[1fr_auto_1fr] items-start gap-2 sm:gap-3">
          <span aria-hidden="true" />
          <div
            className={`metronome-panel-slide metronome-speed-card rounded-2xl border border-white/70 bg-[#f8f4e9]/85 px-3 py-2.5 shadow-[0_12px_30px_-18px_rgba(60,70,55,0.55)] backdrop-blur-md sm:px-4 sm:py-3 ${
              panelsHidden ? 'pointer-events-none' : 'pointer-events-auto'
            }`}
            data-hidden={panelsHidden}
          >
            <div className="flex items-center justify-between gap-2">
              <div className="hidden items-center gap-2 text-[9px] font-semibold uppercase tracking-[0.3em] text-stone-500 sm:flex">
                <span className="h-1.5 w-1.5 rounded-full" style={{ background: ACCENT }} />
                Flying Island Metronome
              </div>
              <button
                type="button"
                onClick={handleTap}
                disabled={!ready}
                aria-label="Tap-tap 打拍定速"
                className="ml-auto shrink-0 rounded-full border border-stone-300/80 bg-white/80 px-2 py-0.5 text-[9px] font-bold tracking-[0.14em] text-stone-600 shadow-sm outline-none transition hover:bg-white focus-visible:border-stone-400 focus-visible:ring-2 focus-visible:ring-[#e2785c]/40 disabled:cursor-not-allowed disabled:opacity-40 sm:px-2.5 sm:py-1"
              >
                Tap-tap
              </button>
            </div>
            <div className="flex items-end gap-2 sm:mt-1.5 sm:gap-3">
              <div>
                <div className="flex items-end gap-1">
                  {editingBpm ? (
                    useCustomBpmKeypad ? (
                      <span
                        aria-live="polite"
                        aria-label={`输入 BPM：${bpmDraft === '' ? '空' : bpmDraft}`}
                        className="inline-block w-[3.1ch] border-b-2 border-[#e2785c]/70 text-center font-mono text-3xl leading-none tracking-tight text-stone-800 tabular-nums sm:text-5xl"
                      >
                        {bpmDraft === '' ? '–' : bpmDraft}
                      </span>
                    ) : (
                      <input
                        ref={bpmInputRef}
                        type="text"
                        inputMode="numeric"
                        pattern="[0-9]*"
                        maxLength={3}
                        value={bpmDraft ?? ''}
                        onChange={(event) => handleBpmDraftChange(event.target.value)}
                        onBlur={handleCommitBpmDraft}
                        onKeyDown={(event) => {
                          if (event.key === 'Enter') {
                            event.preventDefault();
                            event.currentTarget.blur();
                          }
                        }}
                        aria-label={`输入 BPM（${BPM_MIN}-${BPM_MAX}）`}
                        className="w-[3.1ch] rounded-md border-b-2 border-[#e2785c]/70 bg-transparent p-0 font-mono text-3xl leading-none tracking-tight text-stone-800 outline-none sm:text-5xl"
                      />
                    )
                  ) : (
                    <button
                      type="button"
                      onClick={handleStartBpmEdit}
                      disabled={!ready}
                      aria-label={`BPM ${bpm}，点击输入速度`}
                      className="cursor-text rounded-md border-b-2 border-transparent p-0 font-mono text-3xl leading-none tracking-tight text-stone-800 outline-none transition hover:border-stone-400/40 focus-visible:border-[#e2785c]/70 disabled:cursor-default sm:text-5xl"
                    >
                      {bpm}
                    </button>
                  )}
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
              {status !== 'stopped' && snapshot.beatNote > 1
                ? ` · 第 ${snapshot.noteIndex + 1}/${snapshot.beatNote} 音符`
                : ''}
            </div>
          </div>

          <div className="pointer-events-none flex flex-col items-end">
            <span
              key={totalBeats}
              className="metronome-combo-number mr-3 tabular-nums sm:mr-0"
              aria-label={`累计 ${formatBeatCount(totalBeats)} 拍`}
            >
              {formatBeatCount(totalBeats)}
            </span>
            {status === 'stopped' && (
              <div className="mt-1.5 whitespace-nowrap rounded-full border border-white/70 bg-[#f8f4e9]/80 px-2 py-1 text-[9px] font-medium text-stone-500 shadow-sm backdrop-blur-md sm:px-3 sm:py-2 sm:text-[10px]">
                点击屏幕 播放 / 暂停
              </div>
            )}
          </div>
        </div>

        <div
          className={`metronome-panel-slide metronome-toolbar mx-auto w-full max-w-3xl rounded-2xl border border-white/70 bg-[#f8f4e9]/88 p-2.5 shadow-[0_18px_40px_-24px_rgba(60,70,55,0.6)] backdrop-blur-md sm:p-3 ${
            panelsHidden ? 'pointer-events-none' : 'pointer-events-auto'
          }`}
          data-hidden={panelsHidden}
        >
          <div className="metronome-toolbar-row flex flex-wrap items-center justify-center gap-1.5 sm:gap-2">
            <button
              type="button"
              onClick={handleOpenLeaderboard}
              className="h-9 rounded-full border border-[#c65f43] bg-[#e2785c] px-3 text-[10px] font-semibold text-white transition hover:bg-[#d16b4f] active:scale-95"
            >
              友友练习记录
            </button>

            <PillSelect<MeterId>
              label="拍号"
              value={meterId}
              options={METER_IDS.map((id) => ({ value: id, label: METERS[id].label }))}
              onChange={handleMeter}
              disabled={!ready}
            />

            <BeatNoteSelect
              beats={beats}
              beatNotes={beatNotes}
              accentBeats={accentBeats}
              onAccentToggle={handleAccentToggle}
              onChange={handleBeatNote}
              disabled={!ready}
            />

            <PillSelect<SoundId>
              label="音效"
              value={sound}
              options={SOUND_OPTIONS.map((option) => ({ value: option.id, label: option.label }))}
              onChange={handleSound}
              disabled={!ready}
            />

            <PillSelect<NoisePreset>
              label="起伏预设"
              value={noisePreset}
              options={NOISE_PRESETS.map((option) => ({ value: option.id, label: option.label, hint: option.hint }))}
              onChange={handleNoise}
              align="right"
            />

            <VolumeControl
              value={volume}
              onChange={handleVolume}
              disabled={!ready}
            />

            {showCameraTuning && fill && cameraDebugVisible && (
              <button
                type="button"
                onClick={handleToggleCameraPanel}
                aria-expanded={cameraPanelOpen}
                aria-controls="camera-tuning-panel"
                className="relative h-9 rounded-full border border-stone-300/80 bg-white/70 px-3 text-[10px] font-medium text-stone-600 transition hover:bg-white active:scale-95"
              >
                镜头调试
                <span
                  aria-hidden="true"
                  title="隐藏彩蛋"
                  className="pointer-events-none absolute -right-1 -top-1 grid h-4 w-4 select-none place-items-center rounded-full border border-white/80 bg-[#f8f4e9] text-[10px] leading-none shadow-sm"
                >
                  🫥
                </span>
              </button>
            )}
          </div>
        </div>
      </div>

      {showCameraTuning && fill && cameraDebugVisible && cameraPanelOpen && !panelsHidden && (
        <div
          id="camera-tuning-panel"
          className="absolute bottom-28 right-2 z-40 max-h-[calc(100%-7rem)] w-[24rem] sm:w-[28rem] max-w-[92vw] overflow-y-auto pr-1"
        >
          <CameraTuningPanel
            value={cameraTuning}
            onChange={handleCameraTuning}
            onReset={handleResetCameraTuning}
            onClose={handleCloseCameraPanel}
          />
        </div>
      )}

      {status === 'paused' && (
        <div
          className="metronome-pause-stats pointer-events-auto absolute right-2 top-1/2 z-10 -translate-y-1/2 touch-manipulation select-none rounded-2xl border border-white/70 bg-[#f8f4e9]/90 px-3 py-2 text-right shadow-[0_16px_36px_-22px_rgba(60,70,55,0.65)] backdrop-blur-md sm:right-5 sm:px-4 sm:py-3"
          onClick={handlePauseStatsClick}
        >
          <span className="absolute -right-1.5 -top-1.5 rotate-3 rounded-full border border-[#e2785c]/30 bg-[#f8f4e9] px-1.5 py-0.5 text-[8px] font-bold leading-none tracking-[0.12em] text-[#b4523a] shadow-sm">
            BETA
          </span>
          <p className="text-[10px] font-medium text-stone-500 sm:text-[11px]">
            已练习{' '}
            <span className="font-mono text-base font-semibold text-stone-800 tabular-nums sm:text-lg">
              {formatBeatCount(sessionBeats)}
            </span>
            {' '}拍
          </p>
          <p className="mt-1 text-[10px] font-medium text-stone-500 sm:text-[11px]">
            历史练习{' '}
            <span className="font-mono text-base font-semibold text-[#b4523a] tabular-nums sm:text-lg">
              {formatBeatCount(totalBeats)}
            </span>
            {' '}拍
          </p>
        </div>
      )}

      {editingBpm && useCustomBpmKeypad && (
        <div
          className="absolute inset-0 z-30 grid place-items-center bg-stone-900/20 p-3"
          onClick={handleCancelBpmEdit}
        >
          <div
            role="dialog"
            aria-label="输入 BPM"
            onClick={(event) => event.stopPropagation()}
            className="w-[18rem] max-w-full rounded-2xl border border-white/70 bg-[#f8f4e9] p-3 shadow-[0_24px_60px_-24px_rgba(40,45,35,0.6)]"
          >
            <div className="flex items-baseline justify-between gap-2">
              <span className="text-[11px] font-semibold text-stone-600">输入速度</span>
              <span className="font-mono text-xl leading-none text-stone-800 tabular-nums">
                {bpmDraft === '' ? '–' : bpmDraft}
              </span>
            </div>
            <p className="mt-1 text-[10px] text-stone-400">
              范围 {BPM_MIN} – {BPM_MAX}
            </p>
            <div className="metronome-keypad mt-2 grid grid-cols-3 gap-1.5">
              {[1, 2, 3, 4, 5, 6, 7, 8, 9].map((digit) => (
                <button
                  key={digit}
                  type="button"
                  onClick={() => handleBpmDigit(String(digit))}
                  className="h-9 rounded-xl border border-stone-300/80 bg-white/90 font-mono text-base font-semibold text-stone-700 transition active:scale-95 active:bg-[#e2785c]/15"
                >
                  {digit}
                </button>
              ))}
              <button
                type="button"
                onClick={() => setBpmDraft('')}
                className="h-9 rounded-xl border border-stone-300/80 bg-white/60 text-[10px] font-medium text-stone-500 transition active:scale-95"
              >
                清空
              </button>
              <button
                type="button"
                onClick={() => handleBpmDigit('0')}
                className="h-9 rounded-xl border border-stone-300/80 bg-white/90 font-mono text-base font-semibold text-stone-700 transition active:scale-95 active:bg-[#e2785c]/15"
              >
                0
              </button>
              <button
                type="button"
                onClick={handleBpmBackspace}
                aria-label="退格"
                className="h-9 rounded-xl border border-stone-300/80 bg-white/60 text-base text-stone-500 transition active:scale-95"
              >
                ⌫
              </button>
            </div>
            <div className="mt-2 flex gap-1.5">
              <button
                type="button"
                onClick={handleCancelBpmEdit}
                className="h-9 flex-1 rounded-xl border border-stone-300/80 bg-white/60 text-[11px] font-medium text-stone-500 transition active:scale-95"
              >
                取消
              </button>
              <button
                type="button"
                onClick={handleCommitBpmDraft}
                className="h-9 flex-1 rounded-xl bg-[#e2785c] text-[11px] font-semibold text-white transition active:scale-95"
              >
                确定
              </button>
            </div>
          </div>
        </div>
      )}

      <LeaderboardPanel
        open={leaderboardOpen}
        onClose={handleCloseLeaderboard}
        availability={leaderboardAvailability}
        totalBeats={totalBeats}
        sessionBeats={sessionBeats}
        storageStatus={storageStatus}
        onResetSession={handleResetSession}
      />

      <DiySoundModal
        open={diyModalOpen}
        onClose={handleCloseDiyModal}
        accent={diySounds.accent}
        weak={diySounds.weak}
        storageStatus={diySounds.status}
        onSave={diySounds.save}
      />
    </div>
    {showCameraTuning && cameraDebugVisible && !fill && (
      <div className="mt-3">
        <CameraTuningPanel
          value={cameraTuning}
          onChange={handleCameraTuning}
          onReset={handleResetCameraTuning}
        />
      </div>
    )}
    </div>
  );
};

export default Metronome3D;
