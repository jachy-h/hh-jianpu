import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { KEY_SEMITONE_OFFSET, noteToAbsoluteMidi } from '@hh-jianpu/core';
import type { NoteElement, PlaybackStatus, Score } from '@hh-jianpu/core';
import { Player } from '../../adapters/audio/synth';
import { TRIANGLE_INSTRUMENT } from '../../adapters/audio/triangle-instrument';
import ScoreView from '../../components/ScoreView/ScoreView';
import { usePitchMicrophone } from '../../components/InstrumentFollow/usePitchMicrophone';
import { TIMBRE_CATALOG } from '../../services/timbres';
import { findMScore, getAllMScores } from '../catalog';
import { useRecorder } from '../../features/melody-lab/useRecorder';
import { formatRecordingDuration } from '../../services/recording';
import {
  getMInstrument,
  M_SCORE_MODES,
  M_SCROLL_SPEEDS,
  M_SPEED_OPTIONS,
  M_TIMBRES,
  M_TRANSPOSE_KEYS,
} from '../config';
import { makePracticeRecordId, useMStore } from '../store';
import { resolveScorePrefs } from '../preferences';
import {
  effectiveKeyLabel,
  effectiveScore,
  firstNoteIndexForMeasure,
  fmtPitch,
  hideScoreLyrics,
  layoutNotePositions,
  midiForTargetNote,
  sliceScoreFromMeasure,
  solfegeForNote,
} from '../scoreUtils';
import { useScreenWakeLock } from '../useScreenWakeLock';
import type { MScoreMode, MScorePrefs, MTimbreId } from '../types';
import { Button, EmptyState, Icon, IconButton, Sheet, Spinner, Switch } from '../ui';
import { CatMark, TopBar } from '../components/Chrome';
import { FingeringPanel } from '../components/FingeringPanel';
import { InstrumentPickerSheet } from '../components/InstrumentPickerSheet';

const M_PLAYER_INSTRUMENTS = [...TIMBRE_CATALOG.map(({ voice }) => voice), TRIANGLE_INSTRUMENT];
const M_PLAYER_FALLBACK = { id: TRIANGLE_INSTRUMENT.id, timeoutMs: 9000 } as const;
const KEY_OFFSETS = KEY_SEMITONE_OFFSET as Readonly<Record<string, number>>;

function modeFromQuery(value: string | null): MScoreMode {
  return M_SCORE_MODES.find(mode => mode.id === value)?.id ?? 'listen';
}

async function copyText(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // 非安全上下文或剪贴板策略可能拒绝，继续尝试传统复制入口。
  }
  try {
    const textarea = document.createElement('textarea');
    textarea.value = text;
    textarea.setAttribute('readonly', '');
    textarea.style.position = 'fixed';
    textarea.style.opacity = '0';
    document.body.appendChild(textarea);
    textarea.focus({ preventScroll: true });
    textarea.select();
    const copied = document.execCommand('copy');
    textarea.remove();
    return copied;
  } catch {
    return false;
  }
}

type ScoreSheet = 'recording' | 'scores' | 'settings' | 'more' | 'share' | 'instrument' | null;

function auditionTone(
  contextRef: React.MutableRefObject<AudioContext | null>,
  note: NoteElement,
  score: Score,
): void {
  if (note.type !== 'note') return;
  const Constructor = window.AudioContext
    ?? (window as Window & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Constructor) return;
  try {
    const context = contextRef.current ?? new Constructor();
    contextRef.current = context;
    void context.resume().catch(() => undefined);
    const midi = noteToAbsoluteMidi(note, KEY_OFFSETS[score.metadata.key] ?? 0);
    const frequency = 440 * 2 ** ((midi - 69) / 12);
    const now = context.currentTime;
    const oscillator = context.createOscillator();
    const gain = context.createGain();
    oscillator.type = 'triangle';
    oscillator.frequency.setValueAtTime(frequency, now);
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(0.16, now + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.32);
    oscillator.connect(gain);
    gain.connect(context.destination);
    oscillator.start(now);
    oscillator.stop(now + 0.34);
  } catch {
    // 单击试听失败不影响正式播放。
  }
}

interface PracticeSession {
  readonly startedAt: number;
  readonly scoreId: string;
  readonly scoreTitle: string;
  readonly instrumentId: MScorePrefs['instrumentId'];
}

export const ScorePage: React.FC = () => {
  const { id } = useParams<{ id: string }>();
  return <ScorePreview key={id} id={id} />;
};

const ScorePreview: React.FC<{ readonly id?: string }> = ({ id }) => {
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const preferences = useMStore(state => state.preferences);
  const myScores = useMStore(state => state.myScores);
  const scoresLoaded = useMStore(state => state.scoresLoaded);
  const toggleFavorite = useMStore(state => state.toggleFavorite);
  const markOpened = useMStore(state => state.markOpened);
  const notify = useMStore(state => state.notify);
  const updatePreferences = useMStore(state => state.updatePreferences);
  const patchScorePrefs = useMStore(state => state.patchScorePrefs);
  const recordProgress = useMStore(state => state.recordProgress);
  const recordPracticeSession = useMStore(state => state.recordPracticeSession);

  const entry = useMemo(() => (id ? findMScore(id, myScores) : undefined), [id, myScores]);
  const baseScore = entry?.score ?? null;
  const measureCount = Math.max(1, baseScore?.measures.length ?? 1);
  const prefs = resolveScorePrefs(preferences, entry?.id ?? id ?? '', measureCount);
  const score = useMemo(() => (baseScore ? effectiveScore(baseScore, prefs.transpose) : null), [baseScore, prefs.transpose]);
  const displayScore = useMemo(() => (score ? (prefs.showLyrics ? score : hideScoreLyrics(score)) : null), [score, prefs.showLyrics]);
  const positions = useMemo(() => (score ? layoutNotePositions(score) : []), [score]);
  const totalNotes = Math.max(1, positions.length);

  const mode = modeFromQuery(searchParams.get('mode'));
  const [status, setStatus] = useState<PlaybackStatus>('idle');
  const [currentIndex, setCurrentIndex] = useState(0);
  const [activeNoteIndices, setActiveNoteIndices] = useState<number[]>([]);
  const [currentMeasure, setCurrentMeasure] = useState(1);
  const [selectedStartMeasure, setSelectedStartMeasure] = useState(1);
  const [scrollToMeasure, setScrollToMeasure] = useState<number | undefined>(undefined);
  const [sheet, setSheet] = useState<ScoreSheet>(null);
  const [immersive, setImmersive] = useState(false);
  const nativeFullscreen = useRef(false);
  const fullscreenRequest = useRef<object | null>(null);
  const [recording, setRecording] = useState<{ readonly file: File; readonly url: string } | null>(null);
  const recordingUrl = useRef<string | null>(null);
  const recorder = useRecorder(file => {
    if (!file.size) {
      notify('录音为空，请重新录制');
      return;
    }
    if (recordingUrl.current) URL.revokeObjectURL(recordingUrl.current);
    const url = URL.createObjectURL(file);
    recordingUrl.current = url;
    setRecording({ file, url });
    setSheet('recording');
  }, () => notify('录音失败，请检查麦克风权限后重试'));

  useEffect(() => {
    const handleFullscreenChange = () => {
      if (nativeFullscreen.current && !document.fullscreenElement) {
        nativeFullscreen.current = false;
        setImmersive(false);
      }
    };
    document.addEventListener('fullscreenchange', handleFullscreenChange);
    return () => {
      document.removeEventListener('fullscreenchange', handleFullscreenChange);
      fullscreenRequest.current = null;
      if (nativeFullscreen.current && document.fullscreenElement) {
        nativeFullscreen.current = false;
        void document.exitFullscreen().catch(() => undefined);
      }
      if (recordingUrl.current) {
        URL.revokeObjectURL(recordingUrl.current);
        recordingUrl.current = null;
      }
    };
  }, []);

  const [pureScrollActive, setPureScrollActive] = useState(false);
  const [pureScrollSpeed, setPureScrollSpeed] = useState(1);
  const [isCountingIn, setIsCountingIn] = useState(false);
  const [countInRemaining, setCountInRemaining] = useState(0);
  const [instrumentProgress, setInstrumentProgress] = useState<number | null>(null);
  const [playbackError, setPlaybackError] = useState('');
  const [assessPitch, setAssessPitch] = useState<{ readonly cents: number | null; readonly active: boolean }>({ cents: null, active: false });
  const [assessScore, setAssessScore] = useState<{ readonly hits: number; readonly total: number }>({ hits: 0, total: 0 });

  const playerRef = useRef<Player | null>(null);
  const loadedOffsetRef = useRef(0);
  const loadedScoreRef = useRef<Score | null>(null);
  const manualStopRef = useRef(false);
  const statusRef = useRef<PlaybackStatus>('idle');
  const modeRef = useRef<MScoreMode>(mode);
  const prefsRef = useRef<MScorePrefs>(prefs);
  const scoreRef = useRef<Score | null>(score);
  const entryRef = useRef(entry);
  const currentIndexRef = useRef(currentIndex);
  const currentMeasureRef = useRef(currentMeasure);
  const countingRef = useRef(isCountingIn);
  const practiceSessionRef = useRef<PracticeSession | null>(null);
  const assessStatsRef = useRef({ hits: 0, total: 0 });
  const assessTargetRef = useRef<number | null>(null);
  const scoreWrapRef = useRef<HTMLDivElement>(null);
  const auditionContextRef = useRef<AudioContext | null>(null);
  const initializedScoreRef = useRef<string | null>(null);
  const suppressNextProgressRef = useRef(false);

  modeRef.current = mode;
  prefsRef.current = prefs;
  scoreRef.current = score;
  entryRef.current = entry;
  currentIndexRef.current = currentIndex;
  currentMeasureRef.current = currentMeasure;
  countingRef.current = isCountingIn;

  const stopPlayback = useCallback(() => {
    const player = playerRef.current;
    if (!player) return;
    manualStopRef.current = true;
    player.stop();
    manualStopRef.current = false;
    setIsCountingIn(false);
    setCountInRemaining(0);
  }, []);

  const finishPracticeSession = useCallback(() => {
    const session = practiceSessionRef.current;
    practiceSessionRef.current = null;
    if (!session) return;
    const seconds = Math.round((Date.now() - session.startedAt) / 1000);
    if (seconds < 2) return;
    const stats = assessStatsRef.current;
    const isAssess = modeRef.current === 'assess';
    recordPracticeSession({
      id: makePracticeRecordId(),
      scoreId: session.scoreId,
      scoreTitle: session.scoreTitle,
      instrumentId: session.instrumentId,
      at: Date.now(),
      seconds,
      accuracy: isAssess && stats.total > 0 ? Math.round((stats.hits / stats.total) * 100) : null,
    });
  }, [recordPracticeSession]);

  useEffect(() => {
    const player = new Player({
      instruments: M_PLAYER_INSTRUMENTS,
      instrumentId: prefsRef.current.timbreId,
      instrumentFallback: M_PLAYER_FALLBACK,
      maxResidentInstrumentBanks: 2,
      onInstrumentProgress: progress => setInstrumentProgress(progress),
    });
    playerRef.current = player;
    player.setNoteHighlightCallback((index, indices) => {
      if (index < 0) return;
      const offset = loadedOffsetRef.current;
      setCurrentIndex(index + offset);
      setActiveNoteIndices((indices?.length ? indices : [index]).map(item => item + offset));
    });
    player.setStatusChangeCallback(next => {
      const previous = statusRef.current;
      statusRef.current = next;
      setStatus(next);
      if (next === 'playing' && previous !== 'playing') {
        const currentEntry = entryRef.current;
        if (currentEntry) {
          practiceSessionRef.current = {
            startedAt: Date.now(),
            scoreId: currentEntry.id,
            scoreTitle: currentEntry.title,
            instrumentId: prefsRef.current.instrumentId,
          };
        }
      }
      if (previous === 'playing' && next !== 'playing') finishPracticeSession();
      if (previous === 'playing' && next === 'idle' && !manualStopRef.current) {
        suppressNextProgressRef.current = true;
        const first = firstNoteIndexForMeasure(scoreRef.current ?? entryRef.current!.score!, 1);
        setCurrentIndex(first);
        setActiveNoteIndices([]);
        setSelectedStartMeasure(1);
        setCurrentMeasure(1);
        loadedOffsetRef.current = 0;
        notify('演奏完成，可点击重播或开启选段循环');
      }
    });
    return () => {
      const session = practiceSessionRef.current;
      practiceSessionRef.current = null;
      if (session) {
        const seconds = Math.round((Date.now() - session.startedAt) / 1000);
        if (seconds >= 2) {
          recordPracticeSession({
            id: makePracticeRecordId(),
            scoreId: session.scoreId,
            scoreTitle: session.scoreTitle,
            instrumentId: session.instrumentId,
            at: Date.now(),
            seconds,
            accuracy: null,
          });
        }
      }
      player.dispose();
      if (playerRef.current === player) playerRef.current = null;
      void auditionContextRef.current?.close().catch(() => undefined);
      auditionContextRef.current = null;
    };
  }, [finishPracticeSession, notify, recordPracticeSession]);

  useEffect(() => {
    if (!entry || initializedScoreRef.current === entry.id) return;
    initializedScoreRef.current = entry.id;
    const savedMeasure = preferences.progress[entry.id]?.measure ?? 1;
    const initialMeasure = Math.min(Math.max(1, savedMeasure), measureCount);
    const initialIndex = firstNoteIndexForMeasure(baseScore ?? entry.score!, initialMeasure);
    setCurrentIndex(initialIndex);
    setActiveNoteIndices([initialIndex]);
    setCurrentMeasure(initialMeasure);
    setSelectedStartMeasure(initialMeasure);
  }, [entry, preferences.progress, baseScore, measureCount]);

  useEffect(() => {
    if (!entry) return;
    markOpened(entry.id);
  }, [entry, markOpened]);

  useEffect(() => {
    const player = playerRef.current;
    if (!player || !score) return;
    manualStopRef.current = true;
    player.loadScore(score);
    manualStopRef.current = false;
    loadedScoreRef.current = score;
    loadedOffsetRef.current = 0;
    setInstrumentProgress(null);
    setPlaybackError('');
  }, [score]);

  useEffect(() => {
    const player = playerRef.current;
    if (!player || !score) return;
    player.setTempo(score.metadata.tempo * prefs.speed);
  }, [score, prefs.speed]);

  useEffect(() => {
    const player = playerRef.current;
    if (!player) return;
    const range = prefs.loopEnabled
      ? { startMeasure: prefs.loopStart + 1, endMeasure: prefs.loopEnd + 1 }
      : null;
    player.setLoopRange(range);
  }, [prefs.loopEnabled, prefs.loopStart, prefs.loopEnd]);

  useEffect(() => {
    playerRef.current?.setMetronomeEnabled(prefs.metronome);
  }, [prefs.metronome]);

  useEffect(() => {
    const player = playerRef.current;
    if (!player || player.instrumentId === prefs.timbreId) return;
    manualStopRef.current = true;
    player.setInstrument(prefs.timbreId);
    manualStopRef.current = false;
  }, [prefs.timbreId]);

  const targetPosition = positions.find(position => position.index === currentIndex) ?? positions[0];
  const targetNote = targetPosition?.note.type === 'note' ? targetPosition.note : null;
  const targetMidi = targetNote && score ? midiForTargetNote(targetNote, score) : null;

  useEffect(() => {
    assessTargetRef.current = targetMidi;
  }, [targetMidi]);

  const handleAssessFrame = useCallback((frame: { readonly midi: number | null }) => {
    if (modeRef.current !== 'assess') return;
    const target = assessTargetRef.current;
    if (frame.midi === null || target === null) {
      setAssessPitch({ cents: null, active: frame.midi !== null && target !== null });
      return;
    }
    const cents = Math.round((frame.midi - target) * 100);
    const stats = assessStatsRef.current;
    stats.total += 1;
    if (Math.abs(cents) <= 20) stats.hits += 1;
    setAssessPitch({ cents, active: true });
    setAssessScore({ ...stats });
  }, []);

  const microphone = usePitchMicrophone({
    onFrame: handleAssessFrame,
    noiseSuppression: true,
    settleFrames: 2,
  });
  const stopAssessMicrophone = microphone.stop;

  useEffect(() => {
    if (mode !== 'assess') stopAssessMicrophone();
  }, [mode, stopAssessMicrophone]);

  useScreenWakeLock(preferences.wakeLock);

  useEffect(() => {
    if (mode !== 'read' || !pureScrollActive) return undefined;
    const container = scoreWrapRef.current?.querySelector<HTMLElement>('.score-view');
    if (!container) {
      setPureScrollActive(false);
      return undefined;
    }
    let frame = 0;
    let previous = performance.now();
    const tick = (now: number) => {
      const elapsed = Math.min(0.1, Math.max(0, (now - previous) / 1000));
      previous = now;
      container.scrollTop += elapsed * 34 * pureScrollSpeed;
      if (container.scrollTop + container.clientHeight >= container.scrollHeight - 2) {
        setPureScrollActive(false);
        notify('已滚动到曲谱末尾');
        return;
      }
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [mode, pureScrollActive, pureScrollSpeed, notify]);

  useEffect(() => {
    if (!entry || !entry.score) return undefined;
    if (suppressNextProgressRef.current) {
      suppressNextProgressRef.current = false;
      return undefined;
    }
    const timer = window.setTimeout(() => {
      recordProgress(entry.id, currentMeasure, Math.round(((currentIndex + 1) / totalNotes) * 100));
    }, 500);
    return () => window.clearTimeout(timer);
  }, [entry, currentIndex, currentMeasure, totalNotes, recordProgress]);

  const patchPrefs = useCallback((patch: Partial<MScorePrefs>) => {
    if (!entry) return;
    patchScorePrefs(entry.id, patch, measureCount);
  }, [entry, measureCount, patchScorePrefs]);

  const clearAssessStats = useCallback(() => {
    assessStatsRef.current = { hits: 0, total: 0 };
    setAssessScore({ hits: 0, total: 0 });
    setAssessPitch({ cents: null, active: false });
  }, []);

  const handleModeChange = (next: MScoreMode) => {
    if (next === mode) return;
    if (mode === 'assess') microphone.stop();
    stopPlayback();
    setPureScrollActive(false);
    setPlaybackError('');
    if (next === 'assess') clearAssessStats();
    setSearchParams(previous => {
      const params = new URLSearchParams(previous);
      params.set('mode', next);
      return params;
    }, { replace: true });
  };

  const handlePlayPause = async () => {
    const player = playerRef.current;
    if (!player || !score) return;
    setPlaybackError('');
    if (isCountingIn) {
      player.stopMetronomeWarmup();
      setIsCountingIn(false);
      setCountInRemaining(0);
      return;
    }
    if (status === 'playing') {
      player.pause();
      return;
    }
    if (status === 'paused') {
      try {
        await player.play();
      } catch {
        setPlaybackError('播放失败，请检查浏览器声音权限或切换播放音色后重试');
      }
      return;
    }

    let playScore = score;
    let offset = 0;
    const startMeasure = Math.min(Math.max(1, selectedStartMeasure), measureCount);
    if (prefs.loopEnabled) {
      player.setLoopRange({ startMeasure: prefs.loopStart + 1, endMeasure: prefs.loopEnd + 1 });
    } else if (startMeasure > 1) {
      const sliced = sliceScoreFromMeasure(score, startMeasure);
      if (sliced && sliced !== score) {
        playScore = sliced;
        offset = firstNoteIndexForMeasure(score, startMeasure);
      }
      player.setLoopRange(null);
    } else {
      player.setLoopRange(null);
    }

    manualStopRef.current = true;
    player.loadScore(playScore);
    manualStopRef.current = false;
    loadedScoreRef.current = playScore;
    loadedOffsetRef.current = offset;
    player.setTempo(score.metadata.tempo * prefs.speed);
    player.setMetronomeEnabled(prefs.metronome);
    const shouldCountIn = preferences.countIn && (mode === 'practice' || mode === 'assess' || prefs.metronome);
    try {
      if (shouldCountIn) {
        setIsCountingIn(true);
        setCountInRemaining(4);
        await player.startMetronomeWarmup(4, () => {
          setIsCountingIn(false);
          setCountInRemaining(0);
          void player.play().catch(() => {
            setPlaybackError('播放失败，请检查浏览器声音权限或切换播放音色后重试');
          });
        }, remaining => setCountInRemaining(remaining));
      } else {
        await player.play();
      }
    } catch {
      setIsCountingIn(false);
      setCountInRemaining(0);
      setPlaybackError('播放失败，请检查浏览器声音权限或切换播放音色后重试');
    }
  };

  const handleNoteClick = (index: number) => {
    if (!score) return;
    const position = positions.find(item => item.index === index);
    if (!position) return;
    if (statusRef.current !== 'idle' || countingRef.current) stopPlayback();
    setCurrentIndex(index);
    setActiveNoteIndices([index]);
    setSelectedStartMeasure(position.measureNumber);
    setCurrentMeasure(position.measureNumber);
    auditionTone(auditionContextRef, position.note, score);
  };

  const moveMeasure = (delta: number) => {
    if (!score) return;
    const next = Math.min(measureCount, Math.max(1, currentMeasure + delta));
    if (statusRef.current !== 'idle' || countingRef.current) stopPlayback();
    const nextIndex = firstNoteIndexForMeasure(score, next);
    setSelectedStartMeasure(next);
    setCurrentMeasure(next);
    setCurrentIndex(nextIndex);
    setActiveNoteIndices([nextIndex]);
    setScrollToMeasure(next);
  };

  const cycleScrollSpeed = () => {
    const index = M_SCROLL_SPEEDS.findIndex(speed => Math.abs(speed - pureScrollSpeed) < 0.001);
    const next = M_SCROLL_SPEEDS[(index + 1) % M_SCROLL_SPEEDS.length] ?? 1;
    setPureScrollSpeed(next);
    notify(`自动滚谱速度：${next}x`);
  };

  const handleLoopToggle = () => {
    const next = !prefs.loopEnabled;
    if (statusRef.current !== 'idle' || countingRef.current) stopPlayback();
    patchPrefs({ loopEnabled: next });
    notify(next
      ? `已开启选段循环（第 ${prefs.loopStart + 1}～${prefs.loopEnd + 1} 小节）`
      : '已关闭选段循环');
  };

  const handleShiftLoop = () => {
    const last = measureCount - 1;
    const lastRangeStart = Math.max(0, last - 3);
    const swapping = prefs.loopStart === 0 && last > 3;
    const loopStart = swapping ? lastRangeStart : 0;
    const loopEnd = swapping ? last : Math.min(3, last);
    if (statusRef.current !== 'idle' || countingRef.current) stopPlayback();
    patchPrefs({ loopStart, loopEnd, loopEnabled: true });
    notify(`循环段落已切换为第 ${loopStart + 1}～${loopEnd + 1} 小节`);
  };

  const setTranspose = (value: number) => {
    const next = Math.min(11, Math.max(-11, Math.round(value)));
    if (next === prefs.transpose) return;
    if (statusRef.current !== 'idle' || countingRef.current) stopPlayback();
    patchPrefs({ transpose: next });
  };

  const handleTargetKey = (target: (typeof M_TRANSPOSE_KEYS)[number]) => {
    if (!baseScore) return;
    const from = KEY_OFFSETS[baseScore.metadata.key] ?? 0;
    const to = KEY_OFFSETS[target] ?? 0;
    let diff = (to - from) % 12;
    if (diff > 6) diff -= 12;
    if (diff < -6) diff += 12;
    setTranspose(diff);
  };

  const handlePickTimbre = (timbreId: MTimbreId) => {
    if (timbreId === prefs.timbreId) return;
    if (statusRef.current !== 'idle' || countingRef.current) stopPlayback();
    patchPrefs({ timbreId });
    notify(`播放音色已切换为${M_TIMBRES.find(timbre => timbre.id === timbreId)?.label ?? ''}`);
  };

  const handlePickInstrument = (instrumentId: MScorePrefs['instrumentId']) => {
    if (instrumentId === prefs.instrumentId) return;
    if (statusRef.current !== 'idle' || countingRef.current) stopPlayback();
    patchPrefs({ instrumentId, timbreId: getMInstrument(instrumentId).timbreId });
    notify(`已切换练习乐器：${getMInstrument(instrumentId).short}`);
  };

  const handleExitFullscreen = () => {
    fullscreenRequest.current = null;
    setImmersive(false);
    if (nativeFullscreen.current && document.fullscreenElement) {
      void document.exitFullscreen().catch(() => undefined);
    }
  };

  const handleFullscreen = () => {
    setImmersive(true);
    if (!document.fullscreenElement && document.documentElement.requestFullscreen) {
      const request = {};
      fullscreenRequest.current = request;
      void document.documentElement.requestFullscreen().then(() => {
        if (fullscreenRequest.current !== request && document.fullscreenElement) {
          return document.exitFullscreen();
        }
        nativeFullscreen.current = Boolean(document.fullscreenElement);
        return undefined;
      }).catch(() => undefined);
    }
  };

  const handlePaperTap = () => {
    if (mode === 'read' && pureScrollActive) {
      setPureScrollActive(false);
      notify('已暂停自动滚谱');
    } else if (immersive) {
      handleExitFullscreen();
    } else {
      setImmersive(true);
    }
  };

  const handleRecording = () => {
    if (recorder.seconds !== undefined) {
      recorder.stop();
      return;
    }
    if (mode === 'assess') microphone.stop();
    void recorder.start();
  };

  const handleBack = () => {
    const historyState = window.history.state as { idx?: number } | null;
    if ((historyState?.idx ?? 0) > 0) navigate(-1);
    else navigate('/');
  };

  const shareUrl = `${window.location.origin}/m/score/${entry?.id ?? ''}`;
  const handleCopySource = async () => {
    if (!entry) return;
    if (await copyText(entry.source)) notify('已复制当前曲谱源码到剪贴板');
    else notify('复制失败，请检查浏览器剪贴板权限');
  };
  const handleCopyLink = async () => {
    if (await copyText(shareUrl)) notify('分享链接已复制');
    else notify('复制失败，请检查浏览器剪贴板权限');
  };
  const handleNativeShare = async () => {
    if (!entry || typeof navigator.share !== 'function') return;
    try {
      await navigator.share({ title: `${entry.title} · 哈哈简谱 M 站`, text: `1=${entry.score?.metadata.key ?? ''} · 打开即可看谱跟练`, url: shareUrl });
    } catch (reason) {
      if (!(reason instanceof DOMException && reason.name === 'AbortError')) notify('系统分享未完成，可改用复制链接');
    }
  };

  if (!scoresLoaded) {
    return <div className="m-page m-score-page"><div className="m-center-state"><Spinner label="正在打开曲谱…" /></div></div>;
  }
  if (!entry || !baseScore || !score || !displayScore) {
    return (
      <div className="m-page m-score-page">
        <TopBar>
          <IconButton icon="arrow_back" label="返回" tone="muted" onClick={handleBack} />
          <h1 className="m-page-title">曲谱</h1>
          <span />
        </TopBar>
        <div className="m-center-state">
          <EmptyState
            icon={entry?.errors.length ? 'error' : 'search_off'}
            title={entry?.errors.length ? '这份曲谱暂时无法解析' : '没有找到这份曲谱'}
            description={entry?.errors[0]?.message ?? '它可能已经被删除，返回谱夹选择其他曲谱吧。'}
            action={entry?.errors.length
              ? <Button variant="primary" onClick={() => navigate(`/editor/${entry.id}`)}>去编辑器修正</Button>
              : <Button variant="primary" onClick={() => navigate('/library')}>返回我的谱夹</Button>}
          />
        </div>
      </div>
    );
  }

  const isFavorite = preferences.favoriteIds.includes(entry.id);
  const isPlaying = status === 'playing';
  const isCounting = isCountingIn;
  const isReadMode = mode === 'read';
  const isActive = isPlaying || isCounting || (isReadMode && pureScrollActive);
  const isRecording = recorder.seconds !== undefined;
  const playbackLabel = isReadMode
    ? '开始滚谱'
    : status === 'paused' ? '继续播放' : '开始播放';

  const handlePrimaryAction = () => {
    if (!isActive) setSheet('settings');
    else if (isReadMode) setPureScrollActive(false);
    else void handlePlayPause();
  };

  const handleStartPlayback = () => {
    setSheet(null);
    if (isReadMode) setPureScrollActive(true);
    else void handlePlayPause();
  };

  const progressPct = Math.min(100, Math.round(((currentIndex + 1) / totalNotes) * 100));
  const activeLoop = { startMeasure: prefs.loopStart + 1, endMeasure: prefs.loopEnd + 1 };
  const effectiveKey = effectiveKeyLabel(score.metadata.key);
  const sortedLoopStart = Math.min(prefs.loopStart, prefs.loopEnd) + 1;
  const sortedLoopEnd = Math.max(prefs.loopStart, prefs.loopEnd) + 1;
  const accuracy = assessScore.total > 0 ? Math.round((assessScore.hits / assessScore.total) * 100) : null;
  const assessStatus = !assessPitch.active
    ? (microphone.state === 'listening' ? '等待声音…' : '开启麦克风后开始收音')
    : assessPitch.cents === null
      ? '等待稳定音高…'
      : Math.abs(assessPitch.cents) <= 20
        ? '音准在线'
        : assessPitch.cents > 0 ? '略偏高' : '略偏低';
  const needleLeft = assessPitch.cents === null
    ? 50
    : 50 + Math.max(-1, Math.min(1, assessPitch.cents / 50)) * 44;

  return (
    <div className={`m-page m-score-page ${immersive ? 'is-immersive' : ''} ${mode === 'practice' ? 'is-practice' : ''}`}>
      {!immersive && (
        <>
          <TopBar className="m-score-topbar">
            <div className="m-score-top-left">
              <IconButton icon="arrow_back" label="返回" tone="muted" onClick={handleBack} />
              <span className="m-score-top-title">{entry.title}</span>
            </div>
            <div className="m-top-actions">
              <IconButton
                icon={isFavorite ? 'favorite' : 'favorite_border'}
                label={isFavorite ? '取消收藏' : '收藏'}
                filled={isFavorite}
                active={isFavorite}
                aria-pressed={isFavorite}
                tone={isFavorite ? 'danger' : 'muted'}
                onClick={() => { toggleFavorite(entry.id); notify(isFavorite ? `已取消收藏《${entry.title}》` : `已收藏《${entry.title}》`); }}
              />
              <IconButton icon="ios_share" label="分享曲谱" tone="muted" onClick={() => setSheet('share')} />
              <IconButton icon="more_horiz" label="更多曲谱操作" tone="muted" onClick={() => setSheet('more')} />
            </div>
          </TopBar>
        </>
      )}

      <div className={`m-score-body ${mode === 'practice' ? 'has-fingering' : ''}`}>
        <div className="m-score-canvas-wrap" ref={scoreWrapRef}>
          <ScoreView
            score={displayScore}
            currentNoteIndex={currentIndex}
            activeNoteIndices={activeNoteIndices}
            noteFontSize={prefs.fontSize}
            isPlaying={isPlaying}
            playbackStatus={status}
            followMode="smooth"
            showDefaultTimeCursor={false}
            loopSelection={prefs.loopEnabled ? activeLoop : null}
            scrollToMeasure={scrollToMeasure}
            onNoteClick={handleNoteClick}
            onPlaybackMeasureChange={(number: number) => setCurrentMeasure(number)}
            onMeasureClick={(number: number) => { moveMeasure(number - currentMeasure); }}
            viewportProps={{ 'aria-label': `${entry.title} 曲谱`, onClick: handlePaperTap }}
          />
          {isCounting && (
            <div className="m-countin-overlay" role="status" aria-live="assertive">
              <span className="m-countin-number">{countInRemaining || 4}</span>
              <span>预备拍 · 拿起乐器准备</span>
            </div>
          )}
        </div>

        {mode === 'practice' && (
          <FingeringPanel
            score={score}
            positions={positions}
            currentIndex={currentIndex}
            instrumentId={prefs.instrumentId}
            onPickInstrument={() => setSheet('instrument')}
          />
        )}
      </div>

      {mode === 'assess' && (
        <section className="m-assess-dock" aria-label="实时音准测评">
          <div className="m-assess-head">
            <span><Icon name="mic" />实时音准测评</span>
            <span className={assessPitch.active && assessPitch.cents !== null && Math.abs(assessPitch.cents) <= 20 ? 'is-good' : ''}>
              {assessStatus}
              {assessPitch.active && assessPitch.cents !== null ? ` (${assessPitch.cents > 0 ? '+' : ''}${assessPitch.cents} 音分)` : ''}
              {accuracy !== null ? ` · 准确度 ${accuracy}%` : ''}
            </span>
          </div>
          <div className="m-pitch-meter-bar">
            <span className="m-pitch-needle" style={{ left: `${needleLeft}%` }} />
          </div>
          <div className="m-pitch-scale">
            <span>偏低 -50¢</span><span>标准 0¢</span><span>偏高 +50¢</span>
          </div>
          <div className="m-assess-foot">
            <span>目标 {fmtPitch(targetNote)} · {solfegeForNote(targetNote ?? { type: 'rest', duration: { base: 4, dots: 0 } })}</span>
            <Button
              variant={microphone.state === 'listening' ? 'secondary' : 'primary'}
              size="sm"
              onClick={() => {
                if (microphone.state === 'listening' || microphone.state === 'opening') {
                  microphone.stop();
                } else {
                  clearAssessStats();
                  void microphone.start();
                }
              }}
              disabled={microphone.state === 'opening'}
            >
              <Icon name={microphone.state === 'listening' ? 'mic_off' : 'mic'} />
              {microphone.state === 'opening' ? '正在打开…' : microphone.state === 'listening' ? '关闭麦克风' : '开启麦克风'}
            </Button>
          </div>
          {microphone.state === 'error' && <p className="m-form-error" role="alert">{microphone.error}</p>}
        </section>
      )}

      {!immersive && (
        <div className="m-player-dock">
          {playbackError && <p className="m-player-error" role="alert"><Icon name="error" />{playbackError}</p>}
          <div className="m-progress-row">
            <span>第 {currentMeasure} 小节</span>
            <div className="m-progress-track" aria-hidden="true"><span style={{ width: `${progressPct}%` }} /></div>
            <span>共 {measureCount} 小节</span>
          </div>
          <div className="m-transport-row">
            <Button variant="ghost" className="m-transport-action" onClick={handleFullscreen}>
              <Icon name="fullscreen" />全屏
            </Button>
            <Button
              variant={isRecording ? 'danger' : 'ghost'}
              className="m-transport-action"
              onClick={handleRecording}
              aria-label={isRecording ? '停止录音' : '开始录音'}
            >
              <Icon name={isRecording ? 'stop_circle' : 'mic'} />
              {recorder.seconds === undefined ? '录音' : recorder.seconds < 0 ? '取消' : formatRecordingDuration(recorder.seconds)}
            </Button>
            <Button
              variant="primary"
              className="m-play-fab"
              aria-haspopup={isActive ? undefined : 'dialog'}
              aria-label={isActive ? '暂停' : '播放设置'}
              onClick={handlePrimaryAction}
            >
              <Icon name={isActive ? 'pause' : 'play_arrow'} filled />
            </Button>
            <Button
              variant={mode === 'practice' ? 'secondary' : 'ghost'}
              className="m-transport-action"
              aria-pressed={mode === 'practice'}
              onClick={() => handleModeChange(mode === 'practice' ? 'listen' : 'practice')}
            >
              <Icon name="school" />跟练
            </Button>
            <Button variant="ghost" className="m-transport-action" aria-haspopup="dialog" onClick={() => setSheet('scores')}>
              <Icon name="queue_music" />曲谱列表
            </Button>
          </div>
          {instrumentProgress !== null && (
            <p className="m-loading-hint" role="status">正在准备{prefs.timbreId === 'natural-piano' ? '钢琴' : '演奏'}音色 {Math.round(instrumentProgress * 100)}%</p>
          )}
        </div>
      )}

      {immersive && (
        <Button variant="ghost" className="m-immersive-pill" onClick={handleExitFullscreen}>
          <Icon name="fullscreen_exit" />退出全屏
        </Button>
      )}

      <Sheet placement="center" open={sheet === 'scores'} onOpenChange={open => { if (!open) setSheet(null); }} title="曲谱列表">
        <div className="m-sheet-action-list">
          {getAllMScores(myScores).filter(item => item.score).map(item => (
            <Button
              key={item.id}
              variant="ghost"
              className="m-score-list-option"
              aria-current={item.id === entry.id ? 'true' : undefined}
              onClick={() => {
                setSheet(null);
                if (item.id !== entry.id) navigate(`/score/${item.id}?mode=${mode}`);
              }}
            >
              <span className="m-sheet-action-copy"><strong>{item.title}</strong><small>{item.artist}</small></span>
              <Icon name={item.id === entry.id ? 'check' : 'chevron_right'} />
            </Button>
          ))}
        </div>
      </Sheet>

      <Sheet placement="center" open={sheet === 'recording'} onOpenChange={open => { if (!open) setSheet(null); }} title="本次录音">
        {recording && (
          <div className="m-recording-preview">
            <audio controls src={recording.url} aria-label="试听本次录音" />
            <a href={recording.url} download={recording.file.name}>下载录音</a>
          </div>
        )}
      </Sheet>

      <Sheet
        placement="center"
        open={sheet === 'settings'}
        onOpenChange={open => { if (!open) setSheet(null); }}
        title="播放设置"
        footer={(
          <Button variant="primary" size="lg" block onClick={handleStartPlayback}>
            <Icon name="play_arrow" filled />{playbackLabel}
          </Button>
        )}
      >
        <section className="m-ctrl-section">
          <div className="m-ctrl-label"><span>{isReadMode ? '滚谱速度' : '播放速度'}</span></div>
          {isReadMode ? (
            <Button variant="secondary" size="sm" onClick={cycleScrollSpeed}>滚速 {pureScrollSpeed}x</Button>
          ) : (
            <div className="m-speed-options" role="group" aria-label="播放倍率">
              {M_SPEED_OPTIONS.map(speed => (
                <Button
                  key={speed}
                  variant={speed === prefs.speed ? 'primary' : 'secondary'}
                  size="lg"
                  aria-pressed={speed === prefs.speed}
                  onClick={() => patchPrefs({ speed })}
                >
                  {speed}x
                </Button>
              ))}
            </div>
          )}
        </section>
        <details className="m-playback-advanced">
          <summary>更多播放与排谱选项</summary>
          <div className="m-playback-mode-actions">
            {mode !== 'listen' && <Button variant="secondary" onClick={() => handleModeChange('listen')}>听谱</Button>}
            {!isReadMode && <Button variant="secondary" onClick={() => handleModeChange('read')}>自动滚谱</Button>}
            {mode !== 'assess' && <Button variant="secondary" onClick={() => handleModeChange('assess')}>音准测评</Button>}
          </div>
          <section className="m-ctrl-section">
            <div className="m-ctrl-label">
              <span>移调（原调 1={effectiveKeyLabel(baseScore.metadata.key)}）</span>
              <strong>当前 1={effectiveKey}（{prefs.transpose >= 0 ? '+' : ''}{prefs.transpose}）</strong>
            </div>
            <div className="m-three-buttons">
              <Button variant="secondary" size="sm" onClick={() => setTranspose(prefs.transpose - 1)}>降半音 -1</Button>
              <Button variant="secondary" size="sm" onClick={() => setTranspose(0)}>原调</Button>
              <Button variant="secondary" size="sm" onClick={() => setTranspose(prefs.transpose + 1)}>升半音 +1</Button>
            </div>
            <div className="m-choice-row">
              {M_TRANSPOSE_KEYS.map(key => (
                <Button
                  key={key}
                  variant="ghost"
                  className={`m-choice-pill ${effectiveKey === key ? 'is-active' : ''}`}
                  aria-pressed={effectiveKey === key}
                  onClick={() => handleTargetKey(key)}
                >
                  1={key}
                </Button>
              ))}
            </div>
          </section>

          <section className="m-ctrl-section">
            <div className="m-ctrl-label"><span>伴奏音色</span><strong>{M_TIMBRES.find(timbre => timbre.id === prefs.timbreId)?.label}</strong></div>
            <div className="m-choice-row">
              {M_TIMBRES.map(timbre => (
                <Button
                  key={timbre.id}
                  variant="ghost"
                  className={`m-choice-pill ${prefs.timbreId === timbre.id ? 'is-active' : ''}`}
                  aria-pressed={prefs.timbreId === timbre.id}
                  onClick={() => handlePickTimbre(timbre.id)}
                >
                  <Icon name={timbre.icon} />{timbre.label}
                </Button>
              ))}
            </div>
          </section>

          <section className="m-ctrl-section">
            <label className="m-ctrl-label" htmlFor="m-score-font-size">
              <span>简谱字号（调整后自动重排每行小节数）</span>
              <strong>{prefs.fontSize}px</strong>
            </label>
            <input
              id="m-score-font-size"
              className="m-range"
              type="range"
              min={18}
              max={28}
              step={1}
              value={prefs.fontSize}
              onChange={event => patchPrefs({ fontSize: Number(event.currentTarget.value) })}
            />
          </section>

          <section className="m-ctrl-section">
            <div className="m-ctrl-label"><span>选段循环范围（当前：第 {sortedLoopStart}～{sortedLoopEnd} 小节）</span></div>
            <div className="m-three-buttons">
              <Button variant="secondary" size="sm" onClick={handleShiftLoop}>切换循环段落</Button>
              <Button variant={prefs.loopEnabled ? 'primary' : 'secondary'} size="sm" onClick={handleLoopToggle}>
                {prefs.loopEnabled ? '循环已开' : '开启循环'}
              </Button>
            </div>
          </section>

          <div className="m-setting-group">
            <div className="m-setting-row">
              <span>节拍器伴奏</span>
              <Switch checked={prefs.metronome} label="节拍器伴奏" onChange={value => patchPrefs({ metronome: value })} />
            </div>
            <div className="m-setting-row">
              <span>显示歌词</span>
              <Switch checked={prefs.showLyrics} label="显示歌词" onChange={value => patchPrefs({ showLyrics: value })} />
            </div>
            <div className="m-setting-row">
              <span>深色护眼谱面</span>
              <Switch checked={preferences.darkMode} label="深色护眼谱面" onChange={value => updatePreferences({ darkMode: value })} />
            </div>
            <div className="m-setting-note">把手机横过来，跟练模式会自动变成左右分栏。</div>
          </div>
        </details>
      </Sheet>

      <Sheet open={sheet === 'more'} onOpenChange={open => { if (!open) setSheet(null); }} title="曲谱操作">
        <div className="m-score-actions-heading">
          <strong>{entry.title}</strong>
          <span>{entry.artist} · {measureCount} 小节 · {score.metadata.timeSignature.beats}/{score.metadata.timeSignature.beatValue} 拍</span>
        </div>
        <div className="m-sheet-action-list">
          <Button variant="ghost" className="m-sheet-action-row" onClick={() => { setSheet(null); navigate(`/editor/${entry.id}`); }}>
            <span className="m-sheet-action-icon"><Icon name="edit_note" /></span>
            <span className="m-sheet-action-copy">
              <strong>编辑曲谱</strong>
              <small>{entry.builtIn ? '保存时在我的谱夹创建副本' : '修改简谱源码与歌词'}</small>
            </span>
            <Icon name="chevron_right" />
          </Button>
          <Button variant="ghost" className="m-sheet-action-row" onClick={() => { void handleCopySource(); setSheet(null); }}>
            <span className="m-sheet-action-icon"><Icon name="content_copy" /></span>
            <span className="m-sheet-action-copy">
              <strong>复制简谱源码</strong>
              <small>复制到剪贴板</small>
            </span>
          </Button>
          {recording && (
            <Button variant="ghost" className="m-sheet-action-row" onClick={() => setSheet('recording')}>
              <span className="m-sheet-action-icon"><Icon name="mic" /></span>
              <span className="m-sheet-action-copy"><strong>本次录音</strong><small>试听或下载</small></span>
              <Icon name="chevron_right" />
            </Button>
          )}
        </div>
      </Sheet>

      <Sheet open={sheet === 'share'} onOpenChange={open => { if (!open) setSheet(null); }} title="分享曲谱">
        <div className="m-share-card">
          <div className="m-share-card-head">
            <CatMark size={36} />
            <div><strong>{entry.title}</strong><span>1={effectiveKey} · {score.metadata.timeSignature.beats}/{score.metadata.timeSignature.beatValue} · 打开手机即可跟练</span></div>
          </div>
          <code>{shareUrl}</code>
        </div>
        <div className="m-sheet-actions">
          <Button variant="primary" block onClick={() => { void handleCopyLink(); }}><Icon name="link" />复制链接</Button>
          {typeof navigator.share === 'function' && (
            <Button variant="secondary" block onClick={() => { void handleNativeShare(); }}><Icon name="ios_share" />系统分享</Button>
          )}
        </div>
      </Sheet>

      <InstrumentPickerSheet
        open={sheet === 'instrument'}
        onClose={() => setSheet(null)}
        value={prefs.instrumentId}
        onPick={handlePickInstrument}
      />
    </div>
  );
};
