import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { KEY_SEMITONE_OFFSET, noteToAbsoluteMidi } from '@hh-jianpu/core';
import type { NoteElement, PlaybackStatus, Score, ScoreLayout } from '@hh-jianpu/core';
import { Player } from '../../adapters/audio/synth';
import { TRIANGLE_INSTRUMENT } from '../../adapters/audio/triangle-instrument';
import { Select } from '../../components/ui/Select';
import { useMediaQuery } from '../../hooks/useMediaQuery';
import ScoreView from '../../components/ScoreView/ScoreView';
import { usePitchMicrophone } from '../../components/InstrumentFollow/usePitchMicrophone';
import { TIMBRE_CATALOG } from '../../services/timbres';
import { beginProductTask, finishProductTask, trackProductFeature, type ProductAttempt } from '../../services/productAnalytics';
import { recordSiteUsageUse } from '../../services/communityUsageStats';
import { findMScore } from '../catalog';
import {
  getMDefaultInstrumentKey,
  getMInstrument,
  getMScoreEdgeExtraPadding,
  getMScoreLayoutConfig,
  M_FONT_SIZE_RANGE,
  M_HEADER_GAP_PERCENT_RANGE,
  M_HEADER_MODE_OPTIONS,
  M_LINE_GAP_PERCENT_RANGE,
  M_LINE_GAP_PRESETS,
  M_LOOP_GAP_BEATS,
  M_LYRIC_OFFSET_PERCENT_RANGE,
  M_LYRIC_ROW_GAP_PERCENT_RANGE,
  M_LYRICS_FONT_SIZE_PERCENT_RANGE,
  M_MEASURE_PADDING_PX_RANGE,
  M_MEASURES_PER_LINE_MAX,
  M_NOTE_SPACING_PERCENT_RANGE,
  M_PAGE_MARGIN_RANGE,
  M_REPEAT_PADDING_PERCENT_RANGE,
  M_SCORE_MODES,
  M_SCROLL_SPEEDS,
  M_SPEED_OPTIONS,
  M_TIMBRES,
} from '../config';
import { calibrationPreferencePatch, mCalibrationSavedNotice } from '../calibration';
import { makePracticeRecordId, useMStore } from '../store';
import { resolveScorePrefs } from '../preferences';
import {
  effectiveKeyLabel,
  firstNoteIndexForMeasure,
  fmtPitch,
  hideScoreLyrics,
  midiForTargetNote,
  sliceScoreFromMeasure,
  solfegeForNote,
} from '../scoreUtils';
import { useScreenWakeLock } from '../useScreenWakeLock';
import type { MInstrumentCalibration, MLoopMode, MScoreMode, MScorePrefs, MTimbreId } from '../types';
import { Button, EmptyState, Icon, IconButton, Input, RangeControl, SegmentedControl, Sheet, Spinner, Switch } from '../ui';
import { BrandMark, TopBar } from '../components/Chrome';
import { CalibrationSheet } from '../components/CalibrationSheet';
import { FingeringPanel } from '../components/FingeringPanel';
import { InstrumentPickerSheet } from '../components/InstrumentPickerSheet';

const M_PLAYER_INSTRUMENTS = [...TIMBRE_CATALOG.map(({ voice }) => voice), TRIANGLE_INSTRUMENT];
const M_PLAYER_FALLBACK = { id: TRIANGLE_INSTRUMENT.id, timeoutMs: 9000 } as const;
const KEY_OFFSETS = KEY_SEMITONE_OFFSET as Readonly<Record<string, number>>;
const M_MEASURE_LINE_CHOICES = Array.from(
  { length: M_MEASURES_PER_LINE_MAX + 1 },
  (_, count) => ({ id: String(count), label: count === 0 ? '自动' : String(count) }),
);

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

type ScoreSheet = 'calibration' | 'settings' | 'score-settings' | 'more' | 'share' | 'instrument' | null;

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
  const markOpened = useMStore(state => state.markOpened);
  const notify = useMStore(state => state.notify);
  const updatePreferences = useMStore(state => state.updatePreferences);
  const patchScorePrefs = useMStore(state => state.patchScorePrefs);
  const recordProgress = useMStore(state => state.recordProgress);
  const recordPracticeSession = useMStore(state => state.recordPracticeSession);

  const entry = useMemo(() => (id ? findMScore(id, myScores) : undefined), [id, myScores]);
  const baseScore = entry?.score ?? null;
  const measureCount = Math.max(1, baseScore?.measures.length ?? 1);
  const prefs = useMemo(
    () => resolveScorePrefs(preferences, entry?.id ?? id ?? '', measureCount),
    [preferences, entry?.id, id, measureCount],
  );
  const score = baseScore;
  const displayScore = useMemo(() => {
    if (!score) return null;
    let next = prefs.showLyrics ? score : hideScoreLyrics(score);
    if (prefs.headerMode === 'compact' && next.metadata.custom && Object.keys(next.metadata.custom).length > 0) {
      const { custom: _custom, ...metadata } = next.metadata;
      next = { ...next, metadata };
    }
    return next;
  }, [score, prefs.showLyrics, prefs.headerMode]);
  const scoreLayoutConfig = useMemo(() => getMScoreLayoutConfig(prefs), [prefs]);
  const scoreEdgeExtra = getMScoreEdgeExtraPadding(prefs.fontSize);
  const isMinimalHeader = prefs.headerMode === 'minimal';
  const [scoreLayout, setScoreLayout] = useState<ScoreLayout | null>(null);
  const positions = useMemo(() => scoreLayout?.allNotes ?? [], [scoreLayout]);
  const totalNotes = Math.max(1, positions.length);

  const mode = modeFromQuery(searchParams.get('mode'));
  const [status, setStatus] = useState<PlaybackStatus>('idle');
  const [currentIndex, setCurrentIndex] = useState(0);
  const [activeNoteIndices, setActiveNoteIndices] = useState<number[]>([]);
  const [currentMeasure, setCurrentMeasure] = useState(1);
  const [selectedStartMeasure, setSelectedStartMeasure] = useState(1);
  const [scrollToMeasure, setScrollToMeasure] = useState<number | undefined>(undefined);
  const [sheet, setSheet] = useState<ScoreSheet>(null);
  const [advancedOpen, setAdvancedOpen] = useState(false);
  const [zen, setZen] = useState(false);
  const isLandscape = useMediaQuery('(orientation: landscape)');
  const [pureScrollActive, setPureScrollActive] = useState(false);
  const [pureScrollSpeed, setPureScrollSpeed] = useState(1);
  const [isCountingIn, setIsCountingIn] = useState(false);
  const [countInRemaining, setCountInRemaining] = useState(0);
  const [instrumentProgress, setInstrumentProgress] = useState<number | null>(null);
  const [playbackError, setPlaybackError] = useState('');
  const [assessPitch, setAssessPitch] = useState<{ readonly cents: number | null; readonly active: boolean }>({ cents: null, active: false });
  const [assessScore, setAssessScore] = useState<{ readonly hits: number; readonly total: number }>({ hits: 0, total: 0 });

  const playerRef = useRef<Player | null>(null);
  const playAttemptRef = useRef<ProductAttempt | undefined>(undefined);
  const usageRecordedRef = useRef(false);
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
  const pageRef = useRef<HTMLDivElement>(null);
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
    finishProductTask(playAttemptRef.current, 'cancel');
    playAttemptRef.current = undefined;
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
      if (next === 'idle') usageRecordedRef.current = false;
      if (next === 'playing' && previous !== 'playing') {
        finishProductTask(playAttemptRef.current, 'success');
        playAttemptRef.current = undefined;
        if (!usageRecordedRef.current) {
          usageRecordedRef.current = true;
          void recordSiteUsageUse();
        }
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
      finishProductTask(playAttemptRef.current, 'cancel');
      playAttemptRef.current = undefined;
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
    if (stats.total === 0) trackProductFeature('scoring');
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

  useEffect(() => {
    const syncFullscreen = () => {
      if (!document.fullscreenElement) setZen(false);
    };
    document.addEventListener('fullscreenchange', syncFullscreen);
    return () => document.removeEventListener('fullscreenchange', syncFullscreen);
  }, []);

  useEffect(() => {
    if (!zen) return undefined;
    const handleEscape = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || event.isComposing) return;
      event.preventDefault();
      event.stopPropagation();
      setZen(false);
    };
    window.addEventListener('keydown', handleEscape, true);
    const page = pageRef.current;
    return () => {
      window.removeEventListener('keydown', handleEscape, true);
      if (page && document.fullscreenElement === page) {
        void document.exitFullscreen().catch(() => undefined);
      }
    };
  }, [zen]);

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

  const handleCalibrationSaved = useCallback((calibration: MInstrumentCalibration) => {
    updatePreferences(calibrationPreferencePatch(calibration));
    patchPrefs({
      instrumentId: calibration.instrumentId,
      timbreId: getMInstrument(calibration.instrumentId).timbreId,
    });
    notify(mCalibrationSavedNotice(calibration));
  }, [notify, patchPrefs, updatePreferences]);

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
      finishProductTask(playAttemptRef.current, 'cancel');
      playAttemptRef.current = undefined;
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

    const attempt = beginProductTask('play');
    playAttemptRef.current = attempt;
    let failed = false;
    const failPlayback = () => {
      failed = true;
      finishProductTask(playAttemptRef.current, 'failure', { reason: 'audio' });
      playAttemptRef.current = undefined;
    };

    let playScore = score;
    let offset = 0;
    const startMeasure = Math.min(Math.max(1, selectedStartMeasure), measureCount);
    const activeLoop = prefs.loopMode === 'full'
      ? { startMeasure: 1, endMeasure: measureCount }
      : segmentRange;
    player.setLoopRange(prefs.loopMode === 'off' ? null : activeLoop);
    player.setLoopGapBeats(M_LOOP_GAP_BEATS);
    if (prefs.loopMode === 'off' && startMeasure > 1) {
      const sliced = sliceScoreFromMeasure(score, startMeasure);
      if (sliced && sliced !== score) {
        playScore = sliced;
        offset = firstNoteIndexForMeasure(score, startMeasure);
      }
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
          void player.play().then(() => {
            if (player.status !== 'playing') failPlayback();
          }).catch(() => {
            failPlayback();
            setPlaybackError('播放失败，请检查浏览器声音权限或切换播放音色后重试');
          });
        }, remaining => setCountInRemaining(remaining));
      } else {
        await player.play();
        if (player.status !== 'playing') failPlayback();
      }
    } catch {
      if (!failed) failPlayback();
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

  const segmentRange = { startMeasure: prefs.loopStart + 1, endMeasure: prefs.loopEnd + 1 };

  const updateLoop = (patch: Pick<Partial<MScorePrefs>, 'loopMode' | 'loopStart' | 'loopEnd'>) => {
    if (statusRef.current !== 'idle' || countingRef.current) stopPlayback();
    if (patch.loopMode && patch.loopMode !== 'off') trackProductFeature('loop');
    patchPrefs(patch);
  };

  const commitLoopMeasure = (input: HTMLInputElement, field: 'loopStart' | 'loopEnd') => {
    const measure = input.valueAsNumber;
    if (!input.validity.valid || !Number.isInteger(measure)) {
      input.value = String(prefs[field] + 1);
      notify(field === 'loopStart' ? '起点须在第 1 小节和终点之间' : `终点须在起点和第 ${measureCount} 小节之间`);
      return;
    }
    if (measure !== prefs[field] + 1) updateLoop({ [field]: measure - 1 });
  };

  const handlePickTimbre = (timbreId: MTimbreId) => {
    if (timbreId === prefs.timbreId) return;
    if (statusRef.current !== 'idle' || countingRef.current) stopPlayback();
    trackProductFeature('timbre');
    patchPrefs({ timbreId });
    notify(`播放音色已切换为${M_TIMBRES.find(timbre => timbre.id === timbreId)?.label ?? ''}`);
  };

  const handlePickInstrument = (instrumentId: MScorePrefs['instrumentId']) => {
    if (instrumentId === prefs.instrumentId) return;
    if (statusRef.current !== 'idle' || countingRef.current) stopPlayback();
    const instrumentKey = instrumentId === preferences.instrumentId ? preferences.instrumentKey : undefined;
    patchPrefs({ instrumentId, timbreId: getMInstrument(instrumentId, instrumentKey).timbreId });
    notify(`已切换练习乐器：${getMInstrument(instrumentId, instrumentKey).short}`);
  };

  const handlePaperTap = () => {
    const next = !zen;
    setZen(next);
    if (next) {
      const page = pageRef.current;
      if (page && !document.fullscreenElement && document.fullscreenEnabled) {
        void page.requestFullscreen?.().catch(() => undefined);
      }
    }
  };

  const openCalibration = () => {
    if (statusRef.current !== 'idle' || countingRef.current) stopPlayback();
    if (microphone.state === 'listening' || microphone.state === 'opening') microphone.stop();
    setSheet('calibration');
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
    const attempt = beginProductTask('share', 'link');
    if (await copyText(shareUrl)) {
      finishProductTask(attempt, 'success');
      notify('分享链接已复制');
    } else {
      finishProductTask(attempt, 'failure', { reason: 'generation' });
      notify('复制失败，请检查浏览器剪贴板权限');
    }
  };
  const handleNativeShare = async () => {
    if (!entry || typeof navigator.share !== 'function') return;
    const attempt = beginProductTask('share', 'link');
    try {
      await navigator.share({ title: `${entry.title} · 哈哈简谱 M 站`, text: `1=${entry.score?.metadata.key ?? ''} · 打开即可看谱跟练`, url: shareUrl });
      finishProductTask(attempt, 'success');
    } catch (reason) {
      if (reason instanceof DOMException && reason.name === 'AbortError') {
        finishProductTask(attempt, 'cancel');
        return;
      }
      finishProductTask(attempt, 'failure', { reason: 'generation' });
      notify('系统分享未完成，可改用复制链接');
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

  const isPlaying = status === 'playing';
  const isCounting = isCountingIn;
  const isReadMode = mode === 'read';
  const isActive = isPlaying || isCounting || (isReadMode && pureScrollActive);
  const playbackLabel = isActive ? (isReadMode ? '暂停滚谱' : '暂停播放') : isReadMode
    ? '开始滚谱'
    : status === 'paused' ? '继续播放' : '开始播放';

  const handlePrimaryAction = () => {
    if (!isActive) setSheet('settings');
    else if (isReadMode) setPureScrollActive(false);
    else void handlePlayPause();
  };

  const handleStartPlayback = () => {
    setSheet(null);
    if (isReadMode) setPureScrollActive(!pureScrollActive);
    else void handlePlayPause();
  };

  const progressPct = Math.min(100, Math.round(((currentIndex + 1) / totalNotes) * 100));
  const effectiveKey = effectiveKeyLabel(score.metadata.key);
  const selectTone = preferences.darkMode ? 'dark' : 'light';
  const speedLabel = isReadMode ? '滚谱速度' : '播放速度';
  const speed = isReadMode ? pureScrollSpeed : prefs.speed;
  const speedChoices: readonly number[] = isReadMode ? M_SCROLL_SPEEDS : M_SPEED_OPTIONS;
  const speeds = speedChoices.includes(speed) ? speedChoices : [...speedChoices, speed];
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
    <div
      ref={pageRef}
      data-zen={zen || undefined}
      className={`m-page m-score-page ${isLandscape ? 'is-landscape' : 'is-portrait'}`}
    >
      <TopBar className="m-score-topbar">
        <div className="m-score-top-left">
          <IconButton icon="arrow_back" label="返回" tone="muted" onClick={handleBack} />
          <span className="m-score-top-title">{entry.title}</span>
        </div>
        <div className="m-top-actions">
          <IconButton icon="ios_share" label="分享曲谱" tone="muted" onClick={() => setSheet('share')} />
          <IconButton icon="more_horiz" label="更多曲谱操作" tone="muted" onClick={() => setSheet('more')} />
        </div>
      </TopBar>

      <div className={`m-score-body ${mode === 'practice' ? 'has-fingering' : ''}`}>
        <div
          className="m-score-canvas-wrap"
          ref={scoreWrapRef}
          style={{ '--m-score-edge-extra': `${scoreEdgeExtra}px` } as React.CSSProperties}
        >
          <ScoreView
            score={displayScore}
            currentNoteIndex={currentIndex}
            activeNoteIndices={activeNoteIndices}
            noteFontSize={prefs.fontSize}
            isPlaying={isPlaying}
            playbackStatus={status}
            followMode="smooth"
            showDefaultTimeCursor={false}
            compactHeader={isMinimalHeader}
            loopSelection={!isReadMode && prefs.loopMode === 'segment' ? segmentRange : null}
            scrollToMeasure={scrollToMeasure}
            layoutConfig={scoreLayoutConfig}
            onLayoutChange={setScoreLayout}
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

      <div className="m-player-dock">
        {playbackError && <p className="m-player-error" role="alert"><Icon name="error" />{playbackError}</p>}
        <div className="m-progress-row">
          <span>第 {currentMeasure} 小节</span>
          <div className="m-progress-track" aria-hidden="true"><span style={{ width: `${progressPct}%` }} /></div>
          <span>共 {measureCount} 小节</span>
        </div>
        <div className="m-transport-row">
          <Button
            variant="ghost"
            className="m-transport-action"
            aria-haspopup="dialog"
            onClick={openCalibration}
          >
            <Icon name="graphic_eq" />音准测评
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
          <Button variant="ghost" className="m-transport-action" aria-haspopup="dialog" onClick={() => setSheet('score-settings')}>
            <Icon name="tune" />谱面设置
          </Button>
        </div>
        {instrumentProgress !== null && (
          <p className="m-loading-hint" role="status">正在准备{prefs.timbreId === 'natural-piano' ? '钢琴' : '演奏'}音色 {Math.round(instrumentProgress * 100)}%</p>
        )}
      </div>

      {sheet === 'calibration' && (
        <CalibrationSheet
          open
          tone={preferences.darkMode ? 'dark' : 'light'}
          initialInstrumentId={prefs.instrumentId}
          initialKey={prefs.instrumentId === preferences.instrumentId
            ? preferences.instrumentKey
            : getMDefaultInstrumentKey(prefs.instrumentId)}
          onClose={() => setSheet(null)}
          onSaved={handleCalibrationSaved}
        />
      )}

      <Sheet
        placement="center"
        open={sheet === 'settings'}
        onOpenChange={open => { if (!open) setSheet(null); }}
        title="播放设置"
        initialFocusId="m-playback-mode"
        footer={(
          <Button variant="primary" size="lg" block onClick={handleStartPlayback}>
            <Icon name="play_arrow" filled />{playbackLabel}
          </Button>
        )}
      >
        <div className="m-playback-fields">
          <div>
            <label className="m-ctrl-label" htmlFor="m-playback-mode">播放模式</label>
            <Select
              id="m-playback-mode"
              value={mode}
              options={M_SCORE_MODES.map(item => ({
                value: item.id,
                label: item.id === 'read' ? '自动滚谱' : item.id === 'assess' ? '音准测评' : item.label,
              }))}
              onChange={handleModeChange}
              tone={selectTone}
            />
          </div>
          <div>
            <label className="m-ctrl-label" htmlFor="m-playback-speed">{speedLabel}</label>
            <Select
              id="m-playback-speed"
              value={String(speed)}
              options={speeds.map(value => ({ value: String(value), label: `${value}×` }))}
              onChange={value => {
                if (isReadMode) {
                  setPureScrollSpeed(Number(value));
                } else {
                  trackProductFeature('tempo');
                  patchPrefs({ speed: Number(value) });
                }
              }}
              tone={selectTone}
            />
          </div>
          {!isReadMode && (
            <div>
              <label className="m-ctrl-label" htmlFor="m-playback-timbre">伴奏音色</label>
              <Select
                id="m-playback-timbre"
                value={prefs.timbreId}
                options={M_TIMBRES.map(({ id, label }) => ({ value: id, label }))}
                onChange={handlePickTimbre}
                tone={selectTone}
              />
            </div>
          )}
          {!isReadMode && (
            <div>
              <span className="m-ctrl-label">节拍器伴奏</span>
              <div className="m-playback-switch">
                <Switch
                  checked={prefs.metronome}
                  label="节拍器伴奏"
                  onChange={value => {
                    if (value) trackProductFeature('metronome');
                    patchPrefs({ metronome: value });
                  }}
                />
              </div>
            </div>
          )}
          {!isReadMode && (
            <div className="m-playback-field-wide">
              <label className="m-ctrl-label" htmlFor="m-playback-loop">循环方式</label>
              <Select<MLoopMode>
                id="m-playback-loop"
                value={prefs.loopMode}
                options={[
                  { value: 'off', label: '关闭循环' },
                  { value: 'full', label: '全曲循环' },
                  { value: 'segment', label: '选段循环' },
                ]}
                onChange={loopMode => updateLoop({ loopMode })}
                tone={selectTone}
              />
              {prefs.loopMode === 'segment' && (
                <div className="m-loop-range">
                  <label className="m-loop-bound">
                    <span>起点（小节）</span>
                    <Input
                      key={segmentRange.startMeasure}
                      type="number"
                      inputMode="numeric"
                      min={1}
                      max={segmentRange.endMeasure}
                      step={1}
                      required
                      defaultValue={segmentRange.startMeasure}
                      onBlur={event => commitLoopMeasure(event.currentTarget, 'loopStart')}
                      onKeyDown={event => { if (event.key === 'Enter') event.currentTarget.blur(); }}
                    />
                  </label>
                  <label className="m-loop-bound">
                    <span>终点（小节）</span>
                    <Input
                      key={segmentRange.endMeasure}
                      type="number"
                      inputMode="numeric"
                      min={segmentRange.startMeasure}
                      max={measureCount}
                      step={1}
                      required
                      defaultValue={segmentRange.endMeasure}
                      onBlur={event => commitLoopMeasure(event.currentTarget, 'loopEnd')}
                      onKeyDown={event => { if (event.key === 'Enter') event.currentTarget.blur(); }}
                    />
                  </label>
                </div>
              )}
              {prefs.loopMode !== 'off' && <p className="m-loop-gap">每轮间歇 {M_LOOP_GAP_BEATS} 拍</p>}
            </div>
          )}
        </div>
      </Sheet>

      <Sheet
        placement="center"
        open={sheet === 'score-settings'}
        onOpenChange={open => {
          if (!open) {
            setSheet(null);
            setAdvancedOpen(false);
          }
        }}
        title="谱面设置"
      >
        <RangeControl
          id="m-score-font-size"
          label="简谱字号"
          value={prefs.fontSize}
          min={M_FONT_SIZE_RANGE.min}
          max={M_FONT_SIZE_RANGE.max}
          step={1}
          displayValue={`${prefs.fontSize}px`}
          onChange={fontSize => patchPrefs({ fontSize })}
        />
        <div className="m-setting-group">
          <div className="m-setting-row">
            <span>每行铺满整行</span>
            <Switch
              checked={prefs.fillLines}
              label="每行铺满整行"
              onChange={fillLines => patchPrefs({ fillLines })}
            />
          </div>
          <div className="m-setting-row">
            <span>显示歌词</span>
            <Switch
              checked={prefs.showLyrics}
              label="显示歌词"
              onChange={value => {
                trackProductFeature('lyrics');
                patchPrefs({ showLyrics: value });
              }}
            />
          </div>
          <div className="m-setting-row">
            <span>深色模式</span>
            <Switch checked={preferences.darkMode} label="深色模式" onChange={value => updatePreferences({ darkMode: value })} />
          </div>
        </div>
        <Button
          variant="ghost"
          className="m-advanced-toggle"
          aria-expanded={advancedOpen}
          aria-controls="m-score-advanced-settings"
          onClick={() => setAdvancedOpen(open => !open)}
        >
          {advancedOpen ? '折叠高级配置' : '高级设置'}
        </Button>
        <div id="m-score-advanced-settings" className="m-advanced-panel" hidden={!advancedOpen}>
          <section className="m-ctrl-section">
            <label className="m-ctrl-label">
              <span>行距预设</span>
              <strong>{prefs.lineGapPercent}%</strong>
            </label>
            <SegmentedControl
              label="行距预设"
              value={M_LINE_GAP_PRESETS.find(preset => preset.value === prefs.lineGapPercent)?.id ?? ''}
              options={M_LINE_GAP_PRESETS.map(preset => ({ id: preset.id, label: preset.label }))}
              onChange={id => {
                const preset = M_LINE_GAP_PRESETS.find(item => item.id === id);
                if (preset) patchPrefs({ lineGapPercent: preset.value });
              }}
            />
          </section>
          <RangeControl
            id="m-score-line-gap"
            label="行距（歌词与下一行）"
            value={prefs.lineGapPercent}
            min={M_LINE_GAP_PERCENT_RANGE.min}
            max={M_LINE_GAP_PERCENT_RANGE.max}
            step={5}
            displayValue={`${prefs.lineGapPercent}%`}
            onChange={lineGapPercent => patchPrefs({ lineGapPercent })}
          />
          <RangeControl
            id="m-score-page-margin"
            label="左右页边距"
            value={prefs.pageMargin}
            min={M_PAGE_MARGIN_RANGE.min}
            max={M_PAGE_MARGIN_RANGE.max}
            step={1}
            displayValue={`${prefs.pageMargin + scoreEdgeExtra}px`}
            onChange={pageMargin => patchPrefs({ pageMargin })}
          />
          <section className="m-ctrl-section">
            <label className="m-ctrl-label">
              <span>谱头显示</span>
              <strong>{M_HEADER_MODE_OPTIONS.find(option => option.id === prefs.headerMode)?.label}</strong>
            </label>
            <SegmentedControl
              label="谱头显示"
              value={prefs.headerMode}
              options={M_HEADER_MODE_OPTIONS}
              onChange={headerMode => patchPrefs({ headerMode })}
            />
          </section>
          <section className="m-ctrl-section">
            <label className="m-ctrl-label">
              <span>每行小节数</span>
              <strong>{prefs.measuresPerLine === 0 ? '自动' : `${prefs.measuresPerLine} 小节`}</strong>
            </label>
            <SegmentedControl
              label="每行小节数"
              value={String(prefs.measuresPerLine)}
              options={M_MEASURE_LINE_CHOICES}
              onChange={value => patchPrefs({ measuresPerLine: Number(value) })}
            />
          </section>
          <RangeControl
            id="m-score-note-spacing"
            label="音符间距"
            value={prefs.noteSpacingPercent}
            min={M_NOTE_SPACING_PERCENT_RANGE.min}
            max={M_NOTE_SPACING_PERCENT_RANGE.max}
            step={5}
            displayValue={`${prefs.noteSpacingPercent}%`}
            hint="关闭「每行铺满整行」时横向松紧变化更明显"
            onChange={noteSpacingPercent => patchPrefs({ noteSpacingPercent })}
          />
          <RangeControl
            id="m-score-measure-padding"
            label="小节内左右留白"
            value={prefs.measurePaddingPx}
            min={M_MEASURE_PADDING_PX_RANGE.min}
            max={M_MEASURE_PADDING_PX_RANGE.max}
            step={1}
            displayValue={`${prefs.measurePaddingPx}px`}
            onChange={measurePaddingPx => patchPrefs({ measurePaddingPx })}
          />
          <RangeControl
            id="m-score-lyrics-font-size"
            label="歌词字号"
            value={prefs.lyricsFontSizePercent}
            min={M_LYRICS_FONT_SIZE_PERCENT_RANGE.min}
            max={M_LYRICS_FONT_SIZE_PERCENT_RANGE.max}
            step={5}
            displayValue={`${prefs.lyricsFontSizePercent}%`}
            hint="相对音符字号"
            onChange={lyricsFontSizePercent => patchPrefs({ lyricsFontSizePercent })}
          />
          <RangeControl
            id="m-score-lyric-offset"
            label="歌词与音符距离"
            value={prefs.lyricOffsetPercent}
            min={M_LYRIC_OFFSET_PERCENT_RANGE.min}
            max={M_LYRIC_OFFSET_PERCENT_RANGE.max}
            step={5}
            displayValue={`${prefs.lyricOffsetPercent}%`}
            onChange={lyricOffsetPercent => patchPrefs({ lyricOffsetPercent })}
          />
          <RangeControl
            id="m-score-lyric-row-gap"
            label="多行歌词行距"
            value={prefs.lyricRowGapPercent}
            min={M_LYRIC_ROW_GAP_PERCENT_RANGE.min}
            max={M_LYRIC_ROW_GAP_PERCENT_RANGE.max}
            step={10}
            displayValue={`${prefs.lyricRowGapPercent}%`}
            onChange={lyricRowGapPercent => patchPrefs({ lyricRowGapPercent })}
          />
          <RangeControl
            id="m-score-header-gap"
            label="顶部谱头留白"
            value={prefs.headerGapPercent}
            min={M_HEADER_GAP_PERCENT_RANGE.min}
            max={M_HEADER_GAP_PERCENT_RANGE.max}
            step={10}
            displayValue={`${prefs.headerGapPercent}%`}
            onChange={headerGapPercent => patchPrefs({ headerGapPercent })}
          />
          <RangeControl
            id="m-score-repeat-padding"
            label="反复记号留白"
            value={prefs.repeatPaddingPercent}
            min={M_REPEAT_PADDING_PERCENT_RANGE.min}
            max={M_REPEAT_PADDING_PERCENT_RANGE.max}
            step={10}
            displayValue={`${prefs.repeatPaddingPercent}%`}
            onChange={repeatPaddingPercent => patchPrefs({ repeatPaddingPercent })}
          />
        </div>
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
        </div>
      </Sheet>

      <Sheet open={sheet === 'share'} onOpenChange={open => { if (!open) setSheet(null); }} title="分享曲谱">
        <div className="m-share-card">
          <div className="m-share-card-head">
            <BrandMark size={24} />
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
