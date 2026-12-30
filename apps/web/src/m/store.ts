import { create } from 'zustand';
import type { MyScore } from '../services/myScores/scoreFiles';
import {
  createMyScore,
  importScoreFile,
  loadMyScores,
  updateMyScore,
} from '../services/myScores';
import { loadPreferences, normalizePreferences, resolveScorePrefs, savePreferences } from './preferences';
import type {
  MGlobalSheet,
  MPracticeRecord,
  MPreferences,
  MScorePrefs,
  MScoreProgress,
  MToastMessage,
} from './types';

interface MStoreState {
  readonly preferences: MPreferences;
  readonly myScores: readonly MyScore[];
  readonly scoresLoaded: boolean;
  readonly globalSheet: MGlobalSheet;
  readonly toast: MToastMessage | null;
  readonly updatePreferences: (patch: Partial<MPreferences>) => void;
  readonly patchScorePrefs: (scoreId: string, patch: Partial<MScorePrefs>, measureCount: number) => void;
  readonly resetScorePrefs: (scoreId: string, measureCount: number) => void;
  readonly setGlobalSheet: (sheet: MGlobalSheet) => void;
  readonly notify: (message: string) => void;
  readonly dismissToast: (id: number) => void;
  readonly refreshMyScores: () => void;
  readonly toggleFavorite: (scoreId: string) => void;
  readonly markOpened: (scoreId: string) => void;
  readonly recordProgress: (scoreId: string, measure: number, progressPct: number) => void;
  readonly recordPracticeSession: (record: MPracticeRecord) => void;
  readonly saveNewLocalScore: (source: string, title: string) => MyScore;
  readonly updateLocalScore: (id: string, source: string, title: string) => MyScore | null;
  readonly importLocalScores: (text: string) => { readonly imported: number; readonly skipped: number };
}

let toastSerial = 0;

function safeLoadMyScores(): MyScore[] {
  try {
    return loadMyScores();
  } catch {
    return [];
  }
}

function persistAndSet(
  get: () => MStoreState,
  set: (partial: Partial<MStoreState>) => void,
  next: MPreferences,
): void {
  const saved = savePreferences(next);
  set({ preferences: next });
  if (!saved) {
    toastSerial += 1;
    set({ toast: { id: toastSerial, message: '浏览器存储不可用，本次设置只保留到关闭页面' } });
  }
}

export const useMStore = create<MStoreState>((set, get) => ({
  preferences: typeof window === 'undefined' ? normalizePreferences(null) : loadPreferences(),
  myScores: [],
  scoresLoaded: false,
  globalSheet: null,
  toast: null,

  updatePreferences: patch => {
    persistAndSet(get, set, { ...get().preferences, ...patch });
  },

  patchScorePrefs: (scoreId, patch, measureCount) => {
    const current = resolveScorePrefs(get().preferences, scoreId, measureCount);
    const next = normalizePreferences({
      ...get().preferences,
      perScore: { ...get().preferences.perScore, [scoreId]: { ...current, ...patch } },
    });
    persistAndSet(get, set, next);
  },

  resetScorePrefs: (scoreId, measureCount) => {
    const preferences = get().preferences;
    if (!preferences.perScore[scoreId]) return;
    const perScore = { ...preferences.perScore };
    delete perScore[scoreId];
    persistAndSet(get, set, normalizePreferences({ ...preferences, perScore }));
    void measureCount;
  },

  setGlobalSheet: globalSheet => set({ globalSheet }),

  notify: message => {
    toastSerial += 1;
    set({ toast: { id: toastSerial, message } });
  },

  dismissToast: id => {
    if (get().toast?.id === id) set({ toast: null });
  },

  refreshMyScores: () => {
    set({ myScores: safeLoadMyScores(), scoresLoaded: true });
  },

  toggleFavorite: scoreId => {
    const current = get().preferences.favoriteIds;
    const favoriteIds = current.includes(scoreId) ? current.filter(id => id !== scoreId) : [scoreId, ...current];
    persistAndSet(get, set, normalizePreferences({ ...get().preferences, favoriteIds }));
  },

  markOpened: scoreId => {
    const current = get().preferences.recentIds;
    const recentIds = [scoreId, ...current.filter(id => id !== scoreId)].slice(0, 24);
    if (recentIds.length === current.length && recentIds.every((id, index) => id === current[index])) return;
    persistAndSet(get, set, { ...get().preferences, recentIds });
  },

  recordProgress: (scoreId, measure, progressPct) => {
    const current = get().preferences.progress[scoreId];
    const nextMeasure = Math.max(1, measure);
    const nextPct = Math.min(100, Math.max(0, Math.round(progressPct)));
    if (current && current.measure === nextMeasure && current.progressPct === nextPct) return;
    const progress: Record<string, MScoreProgress> = {
      ...get().preferences.progress,
      [scoreId]: { measure: nextMeasure, progressPct: nextPct, updatedAt: Date.now() },
    };
    persistAndSet(get, set, { ...get().preferences, progress });
  },

  recordPracticeSession: record => {
    const next = normalizePreferences({
      ...get().preferences,
      practiceHistory: [record, ...get().preferences.practiceHistory].slice(0, 200),
    });
    persistAndSet(get, set, next);
  },

  saveNewLocalScore: (source, title) => {
    const score = createMyScore(source, title);
    get().refreshMyScores();
    return score;
  },

  updateLocalScore: (id, source, title) => {
    const score = updateMyScore(id, { source, title });
    get().refreshMyScores();
    return score;
  },

  importLocalScores: text => {
    const result = importScoreFile(text);
    get().refreshMyScores();
    return result;
  },
}));

export function makePracticeRecordId(now = Date.now()): string {
  return `p_${now.toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
}
