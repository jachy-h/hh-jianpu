/**
 * 个人练习记录同步：按社区账号上传本机变化并分页恢复云端副本。
 *
 * 与公开社区统计分离：
 * - 上传只包含起播时归属当前账号的会话、已确认合并的未归属会话与旧版每日次数；
 * - 云端拉回的数据只进入按账号隔离的缓存，不写回本机曲库、目录或曲谱备份；
 * - 退出或切换账号会中止请求并在本地立即切换视图，丢弃迟到响应。
 */

import {
  communityConfigured,
  getCommunityPersonalPracticePage,
  syncCommunityPersonalPractice,
  type CommunityPersonalPracticeEvent,
  type CommunityPersonalPracticeLegacyDay,
  type CommunityPersonalPracticePage,
} from './communityScores';
import {
  communityText as copy,
} from '../communityScoresConfig';
import { withBrowserLock } from './browserLock';
import {
  assignPracticeSessionOwner,
  claimLegacyPracticeForAccount,
  getLegacyPracticeDaysForAccount,
  getLegacyPracticeClaim,
  getPracticeAccount,
  getPracticeSessionOwner,
  subscribePracticeAccount,
  type PracticeAccount,
} from './practiceAccount';
import { loadLegacyPracticeLog, type PracticeDurationLog, type PracticeLog } from './practiceLog';
import {
  loadPersonalPracticeCache,
  savePersonalPracticeCache,
  type PersonalPracticeCache,
  type PersonalPracticeCachedEvent,
  type PersonalPracticeCachedLegacyDay,
} from './practicePersonalCache';
import {
  loadPracticeSessions,
  practiceSessionDateKey,
  updatePracticeSessionDuration,
  type PracticeSession,
} from './practiceSessions';
const ACCOUNT_STATE_PREFIX = 'hh-jianpu-practice-personal-state:';
const EVENT_BATCH_SIZE = 500;
const PAGE_LIMIT = 1000;
const SYNC_DEBOUNCE_MS = 250;
const MAX_LEGACY_DAYS = 3660;
const DATE_KEY_PATTERN = /^\d{4}-\d{2}-\d{2}$/;
const SESSION_ID_PATTERN = /^[A-Za-z0-9_-]{1,128}$/;

export interface PersonalPracticeEventSnapshot {
  readonly id: string;
  readonly date: string;
  readonly practicedAt: string;
  readonly durationSec: number | null;
}

export interface PersonalPracticeMergePreview {
  readonly sessionEvents: readonly PersonalPracticeEventSnapshot[];
  readonly legacyDays: PracticeLog;
  readonly startDate: string;
  readonly endDate: string;
  readonly activeDays: number;
  readonly totalCount: number;
  readonly sessionCount: number;
  readonly legacyCount: number;
}

export type PersonalPracticeStatus = 'guest' | 'loading' | 'ready' | 'error';

export interface PersonalPracticeState {
  readonly accountId: string | null;
  readonly status: PersonalPracticeStatus;
  readonly syncing: boolean;
  readonly log: PracticeLog;
  /** 当前视图按日的练习时长（秒），与 `log` 同范围；旧版记录没有时长。 */
  readonly durationLog: PracticeDurationLog;
  readonly pendingCount: number;
  readonly conflictCount: number;
  readonly lastSyncedAt: number | null;
  readonly error: string | null;
  readonly mergePreview: PersonalPracticeMergePreview | null;
  readonly mergePromptOpen: boolean;
  readonly hasCache: boolean;
}

interface PersonalAccountState {
  readonly uploadedEvents: Readonly<Record<string, string>>;
  readonly uploadedLegacy: Readonly<Record<string, string>>;
  readonly pendingClaims: readonly PersonalPracticeEventSnapshot[];
  readonly conflictIds: readonly string[];
  readonly initializedServer: boolean;
  readonly lastSyncedAt: number | null;
  readonly mergePromptDismissed: boolean;
}

interface PersonalUploadEvent extends PersonalPracticeEventSnapshot {
  readonly signature: string;
  readonly fromClaim: boolean;
}

interface PersonalUploadLegacyDay {
  readonly date: string;
  readonly count: number;
  readonly signature: string;
}

interface PendingUploads {
  readonly events: readonly PersonalUploadEvent[];
  readonly legacy: readonly PersonalUploadLegacyDay[];
}

const EMPTY_ACCOUNT_STATE: PersonalAccountState = {
  uploadedEvents: {},
  uploadedLegacy: {},
  pendingClaims: [],
  conflictIds: [],
  initializedServer: false,
  lastSyncedAt: null,
  mergePromptDismissed: false,
};

const EMPTY_STATE: PersonalPracticeState = {
  accountId: null,
  status: 'guest',
  syncing: false,
  log: {},
  durationLog: {},
  pendingCount: 0,
  conflictCount: 0,
  lastSyncedAt: null,
  error: null,
  mergePreview: null,
  mergePromptOpen: false,
  hasCache: false,
};

let state: PersonalPracticeState = EMPTY_STATE;
let initialized = false;
let activeAccountId: string | null = null;
let accountGeneration = 0;
let cacheForAccount: PersonalPracticeCache | null = null;
let cacheAccountId: string | null = null;
let cacheReady: Promise<void> = Promise.resolve();
let syncPromise: Promise<void> | null = null;
let syncPromiseAccount: PracticeAccount | null = null;
let syncDirty = false;
let syncTimer: ReturnType<typeof setTimeout> | null = null;
const listeners = new Set<() => void>();

function notify(): void {
  listeners.forEach(listener => {
    try {
      listener();
    } catch {
      // 单个订阅失败不影响同步状态更新。
    }
  });
}

function setState(next: PersonalPracticeState): void {
  const previous = state;
  if (previous.accountId === next.accountId
      && previous.status === next.status
      && previous.syncing === next.syncing
      && previous.pendingCount === next.pendingCount
      && previous.conflictCount === next.conflictCount
      && previous.lastSyncedAt === next.lastSyncedAt
      && previous.error === next.error
      && previous.mergePromptOpen === next.mergePromptOpen
      && previous.hasCache === next.hasCache
      && previous.log === next.log
      && previous.durationLog === next.durationLog
      && previous.mergePreview === next.mergePreview) return;
  state = next;
  notify();
}

export function getPersonalPracticeState(): PersonalPracticeState {
  ensureInitialized();
  return state;
}

export function subscribePersonalPractice(listener: () => void): () => void {
  ensureInitialized();
  listeners.add(listener);
  return () => listeners.delete(listener);
}

// ============================================================
// 账号队列状态持久化
// ============================================================

function sanitizeSignatureMap(value: unknown): Record<string, string> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return {};
  const map: Record<string, string> = {};
  for (const [key, raw] of Object.entries(value as Record<string, unknown>)) {
    if (key.length === 0 || key.length > 160 || typeof raw !== 'string' || raw.length > 200) continue;
    map[key] = raw;
  }
  return map;
}

function sanitizeSnapshot(value: unknown): PersonalPracticeEventSnapshot | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const record = value as Record<string, unknown>;
  if (typeof record.id !== 'string' || !SESSION_ID_PATTERN.test(record.id)) return null;
  if (typeof record.date !== 'string' || !DATE_KEY_PATTERN.test(record.date)) return null;
  if (typeof record.practicedAt !== 'string' || !Number.isFinite(new Date(record.practicedAt).getTime())) return null;
  const duration = record.durationSec === null
    ? null
    : typeof record.durationSec === 'number' && Number.isFinite(record.durationSec) && record.durationSec > 0
      ? Math.round(record.durationSec) : null;
  return { id: record.id, date: record.date, practicedAt: record.practicedAt, durationSec: duration };
}

function sanitizeAccountState(value: unknown): PersonalAccountState {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return EMPTY_ACCOUNT_STATE;
  const record = value as Record<string, unknown>;
  const pendingClaims: PersonalPracticeEventSnapshot[] = [];
  if (Array.isArray(record.pendingClaims)) {
    for (const item of record.pendingClaims) {
      const snapshot = sanitizeSnapshot(item);
      if (snapshot && !pendingClaims.some(entry => entry.id === snapshot.id)) pendingClaims.push(snapshot);
    }
  }
  const conflictIds: string[] = [];
  if (Array.isArray(record.conflictIds)) {
    for (const item of record.conflictIds) {
      if (typeof item === 'string' && SESSION_ID_PATTERN.test(item) && !conflictIds.includes(item)) {
        conflictIds.push(item);
      }
    }
  }
  const lastSyncedAt = typeof record.lastSyncedAt === 'number' && Number.isFinite(record.lastSyncedAt)
    ? record.lastSyncedAt : null;
  return {
    uploadedEvents: sanitizeSignatureMap(record.uploadedEvents),
    uploadedLegacy: sanitizeSignatureMap(record.uploadedLegacy),
    pendingClaims,
    conflictIds,
    initializedServer: record.initializedServer === true,
    lastSyncedAt,
    mergePromptDismissed: record.mergePromptDismissed === true,
  };
}

function loadAccountState(accountId: string): PersonalAccountState {
  try {
    const raw = localStorage.getItem(ACCOUNT_STATE_PREFIX + accountId);
    if (!raw) return EMPTY_ACCOUNT_STATE;
    return sanitizeAccountState(JSON.parse(raw));
  } catch {
    return EMPTY_ACCOUNT_STATE;
  }
}

function saveAccountState(accountId: string, value: PersonalAccountState): void {
  localStorage.setItem(ACCOUNT_STATE_PREFIX + accountId, JSON.stringify(value));
}

// ============================================================
// 本机事件与旧版记录的读取、归属隔离
// ============================================================

function eventSignature(event: Pick<PersonalPracticeEventSnapshot, 'date' | 'practicedAt' | 'durationSec'>): string {
  return `${event.date}|${event.practicedAt}|${event.durationSec ?? ''}`;
}

function legacySignature(count: number): string {
  return String(count);
}

function sessionEventSnapshot(session: PracticeSession): PersonalPracticeEventSnapshot {
  return {
    id: session.id,
    date: practiceSessionDateKey(session),
    practicedAt: new Date(session.at).toISOString(),
    durationSec: typeof session.durationSec === 'number' && Number.isFinite(session.durationSec) && session.durationSec > 0
      ? Math.round(session.durationSec) : null,
  };
}

function isValidSnapshot(snapshot: PersonalPracticeEventSnapshot): boolean {
  if (!SESSION_ID_PATTERN.test(snapshot.id)) return false;
  const at = new Date(snapshot.practicedAt).getTime();
  if (!Number.isFinite(at) || at < Date.UTC(2000, 0, 1) || at > Date.now() + 86_400_000) return false;
  if (!DATE_KEY_PATTERN.test(snapshot.date)) return false;
  return snapshot.durationSec === null
    || (Number.isFinite(snapshot.durationSec) && snapshot.durationSec >= 0 && snapshot.durationSec <= 86_400);
}

function claimedLegacyDaysForAccount(accountId: string): PracticeLog {
  const claimed = getLegacyPracticeDaysForAccount(accountId);
  if (claimed === undefined) return {};
  if (claimed === null) return loadLegacyPracticeLog();
  const days: Record<string, number> = {};
  for (const [date, count] of Object.entries(claimed)) {
    if (!DATE_KEY_PATTERN.test(date) || !Number.isFinite(count) || count <= 0) continue;
    days[date] = Math.floor(count);
  }
  return days;
}

function addCount(log: Record<string, number>, date: string, count: number): void {
  if (!DATE_KEY_PATTERN.test(date) || !Number.isFinite(count) || count <= 0) return;
  log[date] = (log[date] ?? 0) + Math.floor(count);
}

function safeDurationSec(value: number | null | undefined): number {
  return typeof value === 'number' && Number.isFinite(value) && value > 0
    ? Math.round(value) : 0;
}

function addDuration(log: Record<string, number>, date: string, durationSec: number): void {
  if (!DATE_KEY_PATTERN.test(date) || !Number.isFinite(durationSec) || durationSec <= 0) return;
  log[date] = (log[date] ?? 0) + Math.round(durationSec);
}

interface PersonalPracticeViews {
  readonly log: PracticeLog;
  readonly durationLog: PracticeDurationLog;
}

function buildGuestView(): PersonalPracticeViews {
  const log: Record<string, number> = {};
  const durationLog: Record<string, number> = {};
  const localMode = !communityConfigured;
  if (localMode || getLegacyPracticeClaim() === null) {
    for (const [date, count] of Object.entries(loadLegacyPracticeLog())) {
      addCount(log, date, count);
    }
  }
  for (const session of loadPracticeSessions().sessions) {
    if (!localMode && getPracticeSessionOwner(session.id) !== null) continue;
    const date = practiceSessionDateKey(session);
    addCount(log, date, 1);
    addDuration(durationLog, date, safeDurationSec(session.durationSec));
  }
  return { log, durationLog };
}

function buildAccountView(accountId: string, cache: PersonalPracticeCache | null): PersonalPracticeViews {
  // 同一会话 ID 以云端日期为准，时长取本地与云端的较大值。
  const events = new Map<string, { readonly date: string; readonly durationSec: number }>();
  for (const session of loadPracticeSessions().sessions) {
    if (getPracticeSessionOwner(session.id) !== accountId) continue;
    events.set(session.id, {
      date: practiceSessionDateKey(session),
      durationSec: safeDurationSec(session.durationSec),
    });
  }
  if (cache && cache.accountId === accountId) {
    for (const event of cache.events) {
      const existing = events.get(event.id);
      events.set(event.id, {
        date: event.date,
        durationSec: Math.max(existing?.durationSec ?? 0, safeDurationSec(event.durationSec)),
      });
    }
  }
  const legacy: Record<string, number> = {};
  const legacyDuration: Record<string, number> = {};
  for (const [date, count] of Object.entries(claimedLegacyDaysForAccount(accountId))) {
    legacy[date] = Math.max(legacy[date] ?? 0, Math.floor(count));
  }
  if (cache && cache.accountId === accountId) {
    for (const day of cache.legacyDays) {
      legacy[day.date] = Math.max(legacy[day.date] ?? 0, day.practiceCount);
      const duration = safeDurationSec(day.durationSec);
      if (duration > 0) legacyDuration[day.date] = Math.max(legacyDuration[day.date] ?? 0, duration);
    }
  }
  const log: Record<string, number> = { ...legacy };
  const durationLog: Record<string, number> = { ...legacyDuration };
  for (const event of events.values()) {
    addCount(log, event.date, 1);
    addDuration(durationLog, event.date, event.durationSec);
  }
  for (const [date, count] of Object.entries(log)) {
    if (count <= 0) delete log[date];
  }
  for (const [date, duration] of Object.entries(durationLog)) {
    if (duration <= 0 || (log[date] ?? 0) <= 0) delete durationLog[date];
  }
  return { log, durationLog };
}

function computePendingUploads(
  accountId: string,
  accountState: PersonalAccountState,
): PendingUploads {
  const events: PersonalUploadEvent[] = [];
  const seen = new Set<string>();
  const conflictIds = new Set(accountState.conflictIds);

  for (const session of loadPracticeSessions().sessions) {
    if (getPracticeSessionOwner(session.id) !== accountId || conflictIds.has(session.id)) continue;
    const snapshot = sessionEventSnapshot(session);
    if (!isValidSnapshot(snapshot)) continue;
    seen.add(snapshot.id);
    const signature = eventSignature(snapshot);
    if (accountState.uploadedEvents[snapshot.id] === signature) continue;
    events.push({ ...snapshot, signature, fromClaim: false });
  }

  for (const claim of accountState.pendingClaims) {
    if (seen.has(claim.id) || conflictIds.has(claim.id) || !isValidSnapshot(claim)) continue;
    const signature = eventSignature(claim);
    events.push({ ...claim, signature, fromClaim: true });
    seen.add(claim.id);
  }

  const legacy: PersonalUploadLegacyDay[] = [];
  const claimedLegacy = claimedLegacyDaysForAccount(accountId);
  for (const date of Object.keys(claimedLegacy).sort().slice(-MAX_LEGACY_DAYS)) {
    const count = Math.min(1_000_000, Math.max(1, Math.floor(claimedLegacy[date] ?? 0)));
    const signature = legacySignature(count);
    if (accountState.uploadedLegacy[date] === signature) continue;
    legacy.push({ date, count, signature });
  }
  return { events, legacy };
}

function buildMergePreview(accountId: string, accountState: PersonalAccountState): PersonalPracticeMergePreview | null {
  const pendingIds = new Set(accountState.pendingClaims.map(item => item.id));
  const conflicts = new Set(accountState.conflictIds);
  const sessionEvents: PersonalPracticeEventSnapshot[] = [];
  for (const session of loadPracticeSessions().sessions) {
    if (getPracticeSessionOwner(session.id) !== null) continue;
    if (pendingIds.has(session.id) || conflicts.has(session.id)) continue;
    const snapshot = sessionEventSnapshot(session);
    if (isValidSnapshot(snapshot)) sessionEvents.push(snapshot);
  }
  const legacyDays: Record<string, number> = {};
  if (getLegacyPracticeClaim() === null) {
    for (const [date, count] of Object.entries(loadLegacyPracticeLog())) {
      if (!DATE_KEY_PATTERN.test(date) || !Number.isFinite(count) || count <= 0) continue;
      legacyDays[date] = Math.floor(count);
    }
  }
  const legacyCount = Object.values(legacyDays).reduce((sum, count) => sum + count, 0);
  if (sessionEvents.length === 0 && legacyCount === 0) return null;

  const daily: Record<string, number> = { ...legacyDays };
  for (const event of sessionEvents) addCount(daily, event.date, 1);
  const dates = Object.keys(daily).filter(date => (daily[date] ?? 0) > 0).sort();
  if (dates.length === 0) return null;
  return {
    sessionEvents,
    legacyDays,
    startDate: dates[0],
    endDate: dates[dates.length - 1],
    activeDays: dates.length,
    totalCount: dates.reduce((sum, date) => sum + (daily[date] ?? 0), 0),
    sessionCount: sessionEvents.length,
    legacyCount,
  };
}

function refreshView(statusOverride?: PersonalPracticeStatus, errorOverride?: string | null): void {
  const account = getPracticeAccount();
  const accountId = account?.id ?? null;
  if (accountId !== activeAccountId) {
    beginAccountSession(accountId);
    return;
  }
  if (!accountId || !communityConfigured) {
    const view = buildGuestView();
    setState({
      ...state,
      accountId: null,
      status: 'guest',
      syncing: false,
      log: view.log,
      durationLog: view.durationLog,
      pendingCount: 0,
      conflictCount: 0,
      lastSyncedAt: null,
      error: null,
      mergePreview: null,
      mergePromptOpen: false,
      hasCache: false,
    });
    return;
  }
  const accountState = loadAccountState(accountId);
  const cache = cacheAccountId === accountId ? cacheForAccount : null;
  const pendingUploads = computePendingUploads(accountId, accountState);
  const pending = pendingUploads.events.length + pendingUploads.legacy.length;
  const preview = buildMergePreview(accountId, accountState);
  const status = statusOverride ?? (state.accountId === accountId ? state.status : 'ready');
  const view = buildAccountView(accountId, cache);
  setState({
    accountId,
    status,
    syncing: state.accountId === accountId ? state.syncing : false,
    log: view.log,
    durationLog: view.durationLog,
    pendingCount: pending,
    conflictCount: accountState.conflictIds.length,
    lastSyncedAt: accountState.lastSyncedAt,
    error: errorOverride !== undefined ? errorOverride : (state.accountId === accountId ? state.error : null),
    mergePreview: preview,
    mergePromptOpen: preview !== null && !accountState.mergePromptDismissed,
    hasCache: cache !== null,
  });
}

export function refreshPersonalPracticeView(): void {
  ensureInitialized();
  refreshView();
}

// ============================================================
// 账号切换与缓存加载
// ============================================================

function beginAccountSession(accountId: string | null): void {
  accountGeneration += 1;
  const generation = accountGeneration;
  if (syncTimer !== null) {
    clearTimeout(syncTimer);
    syncTimer = null;
  }
  syncDirty = false;
  activeAccountId = accountId;
  cacheForAccount = null;
  cacheAccountId = accountId;

  if (!accountId || !communityConfigured) {
    refreshView();
    cacheReady = Promise.resolve();
    return;
  }

  const currentAccountState = loadAccountState(accountId);
  const preview = buildMergePreview(accountId, currentAccountState);
  const pendingUploads = computePendingUploads(accountId, currentAccountState);
  const initialView = buildAccountView(accountId, null);
  setState({
    accountId,
    status: 'loading',
    syncing: false,
    log: initialView.log,
    durationLog: initialView.durationLog,
    pendingCount: pendingUploads.events.length + pendingUploads.legacy.length,
    conflictCount: currentAccountState.conflictIds.length,
    lastSyncedAt: currentAccountState.lastSyncedAt,
    error: null,
    mergePreview: preview,
    mergePromptOpen: preview !== null && !currentAccountState.mergePromptDismissed,
    hasCache: false,
  });

  cacheReady = loadPersonalPracticeCache(accountId).then((cache) => {
    if (generation !== accountGeneration || getPracticeAccount()?.id !== accountId) return;
    cacheForAccount = cache;
    cacheAccountId = accountId;
    refreshView('loading', null);
  }).catch(() => undefined);

  void cacheReady.then(() => {
    if (generation !== accountGeneration || getPracticeAccount()?.id !== accountId) return;
    void syncPersonalPracticeNow().catch(() => undefined);
  });
}

function ensureInitialized(): void {
  if (initialized) return;
  initialized = true;
  subscribePracticeAccount((account: PracticeAccount | null) => {
    beginAccountSession(account?.id ?? null);
  });
  const current = getPracticeAccount();
  activeAccountId = current?.id ?? null;
  if (current?.id && communityConfigured) {
    beginAccountSession(current.id);
  } else {
    refreshView();
    if (!current?.id) {
      const localState = buildGuestView();
      setState({ ...EMPTY_STATE, log: localState.log, durationLog: localState.durationLog });
    }
  }
}

// ============================================================
// 同步执行
// ============================================================

function mergePageIntoCache(
  cache: PersonalPracticeCache,
  page: CommunityPersonalPracticePage,
): PersonalPracticeCache {
  const events = new Map<string, PersonalPracticeCachedEvent>();
  for (const event of cache.events) events.set(event.id, event);
  for (const event of page.events) {
    const incoming: PersonalPracticeCachedEvent = {
      id: event.id,
      date: event.date,
      practicedAt: event.practiced_at,
      durationSec: event.duration_seconds,
      revision: event.revision,
    };
    const existing = events.get(event.id);
    if (!existing || incoming.revision >= existing.revision) events.set(event.id, incoming);
  }
  const legacyDays = new Map<string, PersonalPracticeCachedLegacyDay>();
  for (const day of cache.legacyDays) legacyDays.set(day.date, day);
  for (const day of page.legacyDays) {
    const incoming: PersonalPracticeCachedLegacyDay = {
      date: day.date,
      practiceCount: day.practice_count,
      durationSec: day.duration_seconds,
      revision: day.revision,
    };
    const existing = legacyDays.get(day.date);
    if (!existing || incoming.revision >= existing.revision) legacyDays.set(day.date, incoming);
  }
  return {
    accountId: cache.accountId,
    cursor: cache.cursor,
    events: [...events.values()],
    legacyDays: [...legacyDays.values()],
    syncedAt: cache.syncedAt,
  };
}

function toUploadEvent(event: PersonalUploadEvent): Omit<CommunityPersonalPracticeEvent, 'revision'> {
  return {
    id: event.id,
    date: event.date,
    practiced_at: event.practicedAt,
    duration_seconds: event.durationSec,
  };
}

function toUploadLegacyDay(day: PersonalUploadLegacyDay): Omit<CommunityPersonalPracticeLegacyDay, 'revision'> {
  return {
    date: day.date,
    practice_count: day.count,
    duration_seconds: null,
  };
}

function applyUploadResult(
  accountId: string,
  accountState: PersonalAccountState,
  sentEvents: readonly PersonalUploadEvent[],
  sentLegacy: readonly PersonalUploadLegacyDay[],
  result: Awaited<ReturnType<typeof syncCommunityPersonalPractice>>,
): PersonalAccountState {
  const accepted = new Set(result.acceptedIds);
  const conflicted = new Set(result.conflictedIds);
  const uploadedEvents = { ...accountState.uploadedEvents };
  const uploadedLegacy = { ...accountState.uploadedLegacy };
  const pendingById = new Map(accountState.pendingClaims.map(item => [item.id, item]));
  const conflictIds = new Set(accountState.conflictIds);

  for (const event of sentEvents) {
    if (accepted.has(event.id)) {
      uploadedEvents[event.id] = event.signature;
      if (pendingById.has(event.id) || event.fromClaim) {
        assignPracticeSessionOwner(event.id, accountId);
        pendingById.delete(event.id);
        accountState = {
          ...accountState,
          pendingClaims: accountState.pendingClaims.filter(item => item.id !== event.id),
        };
      }
    } else if (conflicted.has(event.id)) {
      if (pendingById.has(event.id) || event.fromClaim) {
        pendingById.delete(event.id);
        accountState = {
          ...accountState,
          pendingClaims: accountState.pendingClaims.filter(item => item.id !== event.id),
        };
      }
      conflictIds.add(event.id);
    }
  }
  for (const day of sentLegacy) uploadedLegacy[day.date] = day.signature;

  return {
    ...accountState,
    uploadedEvents,
    uploadedLegacy,
    conflictIds: [...conflictIds],
  };
}

async function runPersonalSync(account: PracticeAccount): Promise<void> {
  const signal = account.signal;
  const accountId = account.id;
  const generation = accountGeneration;
  const ensureCurrent = () => {
    signal.throwIfAborted();
    if (generation !== accountGeneration || getPracticeAccount()?.id !== accountId) {
      throw new DOMException('社区账号已切换', 'AbortError');
    }
  };

  ensureCurrent();
  setState({ ...state, accountId, syncing: true, error: null, status: state.hasCache ? state.status : 'loading' });
  refreshView();

  try {
    await withBrowserLock('community-practice-personal-sync', async () => {
      ensureCurrent();
      let accountState = loadAccountState(accountId);
      const pending = computePendingUploads(accountId, accountState);

      const shouldSendInitial = !accountState.initializedServer;
      if (pending.events.length > 0 || pending.legacy.length > 0 || shouldSendInitial) {
        const batches: PersonalUploadEvent[][] = [];
        for (let offset = 0; offset < pending.events.length; offset += EVENT_BATCH_SIZE) {
          batches.push(pending.events.slice(offset, offset + EVENT_BATCH_SIZE));
        }
        if (batches.length === 0) batches.push([]);
        for (let index = 0; index < batches.length; index += 1) {
          ensureCurrent();
          const batch = batches[index];
          // 旧版每日次数只在整轮第一批发一次，避免多批重复。
          const legacyBatch = index === 0 ? pending.legacy : [];
          const result = await syncCommunityPersonalPractice(
            accountId,
            batch.map(toUploadEvent),
            legacyBatch.map(toUploadLegacyDay),
            signal,
          );
          ensureCurrent();
          const latest = loadAccountState(accountId);
          const next = applyUploadResult(
            accountId,
            {
              ...latest,
              pendingClaims: mergePendingClaims(latest.pendingClaims, accountState.pendingClaims),
            },
            batch,
            legacyBatch,
            result,
          );
          const mergedNext: PersonalAccountState = {
            ...next,
            initializedServer: true,
          };
          saveAccountState(accountId, mergedNext);
          accountState = mergedNext;
          refreshView();
        }
      }

      const generationBeforePull = generation;
      let cache = cacheAccountId === accountId
        ? cacheForAccount ?? await loadPersonalPracticeCache(accountId)
        : await loadPersonalPracticeCache(accountId);
      if (!cache) {
        cache = { accountId, cursor: 0, events: [], legacyDays: [], syncedAt: null };
      }
      for (;;) {
        ensureCurrent();
        if (generationBeforePull !== accountGeneration) {
          throw new DOMException('社区账号已切换', 'AbortError');
        }
        const page = await getCommunityPersonalPracticePage(accountId, cache.cursor, PAGE_LIMIT, signal);
        ensureCurrent();
        if (page.cursor < cache.cursor || (page.hasMore && page.cursor <= cache.cursor)) {
          throw new Error(copy.personalPracticeSyncError);
        }
        const merged = mergePageIntoCache(cache, page);
        const nextCache: PersonalPracticeCache = {
          ...merged,
          cursor: page.cursor,
          syncedAt: Date.now(),
        };
        // 先成功写入副本与游标，再更新内存状态。
        await savePersonalPracticeCache(nextCache);
        cache = nextCache;
        cacheAccountId = accountId;
        cacheForAccount = nextCache;
        refreshView();
        if (!page.hasMore) break;
      }

      ensureCurrent();
      const completedAt = Date.now();
      const savedCache: PersonalPracticeCache = {
        ...cache,
        syncedAt: completedAt,
      };
      // 先保存带同步时间的云端副本，再记录队列状态的最近同步时间。
      await savePersonalPracticeCache(savedCache);
      ensureCurrent();
      cacheForAccount = savedCache;
      cacheAccountId = accountId;
      const latest = loadAccountState(accountId);
      const savedState: PersonalAccountState = {
        ...latest,
        initializedServer: true,
        lastSyncedAt: completedAt,
      };
      saveAccountState(accountId, savedState);
      refreshView('ready', null);
      setState({ ...state, accountId, syncing: false, status: 'ready', error: null });
    });
  } catch (error) {
    const aborted = error instanceof DOMException && error.name === 'AbortError';
    if (!aborted && getPracticeAccount()?.id === accountId && generation === accountGeneration) {
      const message = error instanceof Error && error.message ? error.message : copy.personalPracticeSyncError;
      refreshView('error', message);
      setState({ ...state, syncing: false, status: 'error', error: message });
    } else if (!aborted) {
      // 切号后的迟到失败不得覆盖新账号状态。
    }
    throw error;
  } finally {
    if (generation === accountGeneration) {
      setState({ ...state, syncing: false });
    }
  }
}

function mergePendingClaims(
  latest: readonly PersonalPracticeEventSnapshot[],
  original: readonly PersonalPracticeEventSnapshot[],
): readonly PersonalPracticeEventSnapshot[] {
  if (original.length === 0) return latest;
  const ids = new Set(latest.map(item => item.id));
  const merged = [...latest];
  for (const item of original) {
    if (ids.has(item.id)) continue;
    merged.push(item);
    ids.add(item.id);
  }
  return merged;
}

/** 立即执行一轮个人同步；同账号并发调用会合并为同一任务。 */
export function syncPersonalPracticeNow(): Promise<void> {
  ensureInitialized();
  const account = getPracticeAccount();
  if (!account || !communityConfigured) {
    refreshView();
    return Promise.resolve();
  }
  if (activeAccountId !== account.id) beginAccountSession(account.id);
  if (syncPromise) {
    const active = syncPromiseAccount;
    if (active && active.id === account.id && active.signal === account.signal && !active.signal.aborted) {
      return syncPromise;
    }
    return syncPromise.catch(() => undefined).then(() => syncPersonalPracticeNow());
  }
  const promise = cacheReady.catch(() => undefined).then(() => {
    const current = getPracticeAccount();
    if (!current || current.id !== account.id) return undefined;
    return runPersonalSync(current);
  }).then(() => undefined).finally(() => {
    if (syncPromise === promise) {
      syncPromise = null;
      syncPromiseAccount = null;
      const dirty = syncDirty;
      syncDirty = false;
      if (dirty && getPracticeAccount()?.id === account.id) {
        void syncPersonalPracticeNow().catch(() => undefined);
      }
    }
  });
  syncPromise = promise;
  syncPromiseAccount = account;
  return promise;
}

/** 本机练习写入、时长补写或扫描合并后刷新视图，并合并短时间内的重复同步请求。 */
export function queuePersonalPracticeSync(delayMs = SYNC_DEBOUNCE_MS): void {
  ensureInitialized();
  refreshView();
  const account = getPracticeAccount();
  if (!account || !communityConfigured) return;
  if (syncTimer !== null) clearTimeout(syncTimer);
  syncTimer = setTimeout(() => {
    syncTimer = null;
    if (getPracticeAccount()?.id === account.id) {
      if (syncPromise && syncPromiseAccount?.id === account.id) syncDirty = true;
      void syncPersonalPracticeNow().catch(() => undefined);
    }
  }, Math.max(0, delayMs));
}

/** 立即刷新本机练习视图并在不阻塞调用方时尝试同步。 */
export function notifyPersonalPracticeChanged(): void {
  queuePersonalPracticeSync();
}

// ============================================================
// 历史合并确认
// ============================================================

export async function dismissPersonalPracticeMerge(accountId: string): Promise<void> {
  ensureInitialized();
  if (getPracticeAccount()?.id !== accountId) return;
  const current = loadAccountState(accountId);
  saveAccountState(accountId, { ...current, mergePromptDismissed: true });
  refreshView();
}

/** 只合并用户预览过的那批未归属会话与旧版每日次数。 */
export async function confirmPersonalPracticeMerge(
  accountId: string,
  preview: PersonalPracticeMergePreview,
): Promise<void> {
  ensureInitialized();
  if (getPracticeAccount()?.id !== accountId) throw new DOMException('社区账号已切换', 'AbortError');
  const current = loadAccountState(accountId);
  const conflictIds = new Set(current.conflictIds);
  const additions = preview.sessionEvents.filter(event => !conflictIds.has(event.id) && isValidSnapshot(event));
  const pendingClaims = [...current.pendingClaims];
  for (const event of additions) {
    if (!pendingClaims.some(item => item.id === event.id)) pendingClaims.push(event);
  }
  const hasLegacy = Object.values(preview.legacyDays).some(count => count > 0);
  const existingClaim = getLegacyPracticeClaim();
  if (hasLegacy && existingClaim !== null && existingClaim.accountId !== accountId) {
    throw new Error(copy.personalPracticeMergeError);
  }
  saveAccountState(accountId, {
    ...current,
    pendingClaims,
    mergePromptDismissed: true,
  });
  if (hasLegacy && existingClaim === null) {
    if (!claimLegacyPracticeForAccount(accountId, preview.legacyDays)) {
      throw new Error(copy.personalPracticeMergeError);
    }
  }
  refreshView();
  try {
    await syncPersonalPracticeNow();
  } catch {
    // 网络失败时待传批次已保存，界面显示失败并可重试，不重复确认。
  }
}

/** 放弃本机存储时清空待传队列与确认状态；已同步的个人云端副本保留。 */
export function clearPersonalPracticeLocalState(): void {
  if (syncTimer !== null) {
    clearTimeout(syncTimer);
    syncTimer = null;
  }
  syncDirty = false;
  try {
    const keys: string[] = [];
    for (let index = 0; index < localStorage.length; index += 1) {
      const key = localStorage.key(index);
      if (key && key.startsWith(ACCOUNT_STATE_PREFIX)) keys.push(key);
    }
    for (const key of keys) localStorage.removeItem(key);
  } catch {
    // 忽略清理失败。
  }
  if (activeAccountId) cacheForAccount = null;
  refreshView();
}

/** 练习时长补写后同步本机会话并刷新视图（供播放时钟直接调用）。 */
export function refreshAfterSessionDurationUpdate(sessionId: string, durationSec: number): void {
  try {
    const updated = updatePracticeSessionDuration(sessionId, durationSec);
    if (updated) queuePersonalPracticeSync();
  } catch {
    // 时长存储失败不打断播放或录音。
  }
}
