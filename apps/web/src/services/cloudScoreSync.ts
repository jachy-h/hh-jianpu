/**
 * 「我的谱子」云同步引擎。
 *
 * - 按「社区账号 + 本设备」保存开关与同步元数据，默认关闭；
 * - 开启后在本机写入、启动、联网与手动触发时自动同步；
 * - 上传前校验额度，超出上限的本机曲谱保持本地，不删除云端已有曲谱；
 * - 删除 / 移出通过云端墓碑区分，冲突沿用「较新保留原 ID + 冲突副本」策略。
 */
import { createTimedScoreId } from '@hh-jianpu/score-library';
import {
  applyRemoteCloudScores,
  loadMyScores,
  readScoreLibraryStrict,
  type MyScore,
} from './myScores';
import { normalizeScoreCommunityLink } from './communityScoreLink';
import { scoreSourceHash, sha256Hex } from './scoreHash';
import { communityConfigured } from './communityScores';
import { cloudScoresText as copy, CLOUD_SCORE_DEFAULT_LIMIT, CLOUD_SCORE_PUSH_BATCH_SIZE, type CloudScoreItemStatus } from '../cloudScoresConfig';
import {
  fetchCloudScoreSnapshot,
  pushCloudScoreChanges,
  validateCloudScoreFields,
  type CloudScoreChange,
  type CloudScorePushResponse,
  type CloudScoreRow,
  type CloudScoreSnapshot,
  type CloudScoreUpsertChange,
} from './cloudScores';
import { withBrowserLock } from './browserLock';
import { getPracticeAccount, subscribePracticeAccount, type PracticeAccount } from './practiceAccount';
import { subscribeLocalScoresChanged } from './scoreEvents';

const META_KEY_PREFIX = 'hh-jianpu-cloud-scores:';
const SYNC_DEBOUNCE_MS = 1500;
const RETRY_BASE_MS = 30_000;
const RETRY_MAX_MS = 300_000;
const CONFLICT_COPY_SUFFIX = '（冲突副本）';
const MAX_CONFLICT_COPY_TITLE = 300;

interface SyncedRecord {
  readonly fingerprint: string;
  readonly sourceHash: string;
  readonly revision: number;
}

interface CloudScoreMeta {
  readonly enabled: boolean;
  readonly synced: Record<string, SyncedRecord>;
  readonly localOnlyIds: readonly string[];
  readonly lastSyncedAt: number | null;
  readonly limit: number;
  readonly defaultLimit: number;
  readonly used: number;
  readonly overLimit: boolean;
}

export interface CloudScoreItemState {
  readonly status: CloudScoreItemStatus;
  readonly reason: string | null;
}

export type CloudScoreSyncStatus = 'guest' | 'disabled' | 'syncing' | 'ready' | 'error';

export interface CloudScoreSyncState {
  readonly accountId: string | null;
  readonly enabled: boolean;
  readonly status: CloudScoreSyncStatus;
  readonly syncing: boolean;
  readonly limit: number;
  readonly defaultLimit: number;
  readonly used: number;
  readonly overLimit: boolean;
  readonly lastSyncedAt: number | null;
  readonly pendingCount: number;
  readonly error: string | null;
  readonly itemStates: Readonly<Record<string, CloudScoreItemState>>;
}

export interface CloudScoreEnableCandidate {
  readonly id: string;
  readonly title: string;
  readonly updatedAt: number;
}

export interface CloudScoreEnablePreview {
  readonly localCount: number;
  readonly cloudCount: number;
  readonly used: number;
  readonly limit: number;
  readonly defaultLimit: number;
  readonly overLimit: boolean;
  readonly availableSlots: number;
  readonly candidates: readonly CloudScoreEnableCandidate[];
  readonly defaultSelectedIds: readonly string[];
  readonly uploadCount: number;
  readonly downloadCount: number;
  readonly updateCount: number;
  readonly conflictCount: number;
  readonly cloudDeleteCount: number;
  readonly invalidCount: number;
}

interface RemoteInfo {
  readonly row: CloudScoreRow;
  readonly score: MyScore;
  readonly fingerprint: string;
}

function emptyMeta(): CloudScoreMeta {
  return {
    enabled: false,
    synced: {},
    localOnlyIds: [],
    lastSyncedAt: null,
    limit: CLOUD_SCORE_DEFAULT_LIMIT,
    defaultLimit: CLOUD_SCORE_DEFAULT_LIMIT,
    used: 0,
    overLimit: false,
  };
}

function emptyState(): CloudScoreSyncState {
  return {
    accountId: null,
    enabled: false,
    status: 'guest',
    syncing: false,
    limit: CLOUD_SCORE_DEFAULT_LIMIT,
    defaultLimit: CLOUD_SCORE_DEFAULT_LIMIT,
    used: 0,
    overLimit: false,
    lastSyncedAt: null,
    pendingCount: 0,
    error: null,
    itemStates: {},
  };
}

let state: CloudScoreSyncState = emptyState();
let initialized = false;
let activeAccountId: string | null = null;
let generation = 0;
let syncing = false;
let lastError: string | null = null;
let syncPromise: Promise<void> | null = null;
let syncPromiseAccountId: string | null = null;
let syncDirty = false;
let syncTimer: ReturnType<typeof setTimeout> | null = null;
let retryTimer: ReturnType<typeof setTimeout> | null = null;
let retryAttempt = 0;
let syncAbort: AbortController | null = null;
let applyingRemote = false;
const listeners = new Set<() => void>();

function notify(): void {
  for (const listener of listeners) {
    try {
      listener();
    } catch {
      // 单个订阅失败不影响其他界面。
    }
  }
}

function setState(next: CloudScoreSyncState): void {
  const previous = state;
  if (previous.accountId === next.accountId
      && previous.enabled === next.enabled
      && previous.status === next.status
      && previous.syncing === next.syncing
      && previous.limit === next.limit
      && previous.defaultLimit === next.defaultLimit
      && previous.used === next.used
      && previous.overLimit === next.overLimit
      && previous.lastSyncedAt === next.lastSyncedAt
      && previous.pendingCount === next.pendingCount
      && previous.error === next.error
      && sameItemStates(previous.itemStates, next.itemStates)) {
    return;
  }
  state = next;
  notify();
}

function sameItemStates(
  left: Readonly<Record<string, CloudScoreItemState>>,
  right: Readonly<Record<string, CloudScoreItemState>>,
): boolean {
  const leftKeys = Object.keys(left);
  const rightKeys = Object.keys(right);
  if (leftKeys.length !== rightKeys.length) return false;
  for (const key of leftKeys) {
    const a = left[key];
    const b = right[key];
    if (!a || !b || a.status !== b.status || a.reason !== b.reason) return false;
  }
  return true;
}

function metaKey(accountId: string): string {
  return META_KEY_PREFIX + accountId;
}

function sanitizeSynced(value: unknown): Record<string, SyncedRecord> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return {};
  const result: Record<string, SyncedRecord> = {};
  for (const [id, raw] of Object.entries(value as Record<string, unknown>)) {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) continue;
    const record = raw as Record<string, unknown>;
    if (typeof record.fingerprint !== 'string' || !/^[0-9a-f]{64}$/.test(record.fingerprint)) continue;
    if (typeof record.sourceHash !== 'string' || !/^[0-9a-f]{64}$/.test(record.sourceHash)) continue;
    if (typeof record.revision !== 'number' || !Number.isFinite(record.revision)
        || record.revision < 1 || Math.floor(record.revision) !== record.revision) continue;
    result[id] = { fingerprint: record.fingerprint, sourceHash: record.sourceHash, revision: record.revision };
  }
  return result;
}

function sanitizeMeta(value: unknown): CloudScoreMeta {
  const base = emptyMeta();
  if (!value || typeof value !== 'object' || Array.isArray(value)) return base;
  const record = value as Record<string, unknown>;
  const limit = typeof record.limit === 'number' && Number.isFinite(record.limit) && record.limit >= 0
    ? Math.floor(record.limit) : base.limit;
  const defaultLimit = typeof record.defaultLimit === 'number' && Number.isFinite(record.defaultLimit)
    && record.defaultLimit >= 0 ? Math.floor(record.defaultLimit) : base.defaultLimit;
  const used = typeof record.used === 'number' && Number.isFinite(record.used) && record.used >= 0
    ? Math.floor(record.used) : base.used;
  const localOnlyIds = Array.isArray(record.localOnlyIds)
    ? [...new Set(record.localOnlyIds.filter((id): id is string => typeof id === 'string' && id.length > 0))]
    : [];
  const lastSyncedAt = typeof record.lastSyncedAt === 'number' && Number.isFinite(record.lastSyncedAt)
    ? record.lastSyncedAt : null;
  return {
    enabled: record.enabled === true,
    synced: sanitizeSynced(record.synced),
    localOnlyIds,
    lastSyncedAt,
    limit,
    defaultLimit,
    used,
    overLimit: record.overLimit === true,
  };
}

function loadMeta(accountId: string): CloudScoreMeta {
  try {
    const raw = localStorage.getItem(metaKey(accountId));
    return raw ? sanitizeMeta(JSON.parse(raw)) : emptyMeta();
  } catch {
    return emptyMeta();
  }
}

function saveMeta(accountId: string, meta: CloudScoreMeta): void {
  localStorage.setItem(metaKey(accountId), JSON.stringify(meta));
}

function normalizedPayload(score: Pick<MyScore, 'title' | 'source' | 'community'>): {
  readonly title: string;
  readonly source: string;
  readonly community: ReturnType<typeof normalizeScoreCommunityLink> | null;
} {
  return {
    title: score.title,
    source: score.source,
    community: normalizeScoreCommunityLink(score.community) ?? null,
  };
}

function scoreFingerprint(score: Pick<MyScore, 'title' | 'source' | 'community'>): string {
  const payload = normalizedPayload(score);
  return sha256Hex(JSON.stringify([payload.title, payload.source, payload.community]));
}

function invalidReasonFor(score: MyScore): string | null {
  const payload = normalizedPayload(score);
  const key = validateCloudScoreFields({
    id: score.id,
    title: payload.title,
    source: payload.source,
    community: payload.community,
    createdAt: score.createdAt,
    updatedAt: score.updatedAt,
  });
  if (!key) return null;
  return copy.invalidReason[key as keyof typeof copy.invalidReason] ?? copy.itemTooltip.invalid;
}

function remoteScoreFromRow(row: CloudScoreRow, fallbackSource?: string): MyScore | null {
  const source = row.source ?? (fallbackSource !== undefined && scoreSourceHash(fallbackSource) === row.sourceHash
    ? fallbackSource : null);
  if (source === null) return null;
  const community = normalizeScoreCommunityLink(row.community);
  return {
    id: row.id,
    title: row.title,
    source,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
    ...(community ? { community } : {}),
  };
}

function buildConflictCopy(score: Pick<MyScore, 'title' | 'source'>, usedIds: Set<string>): MyScore {
  let id = createTimedScoreId('m');
  for (let attempt = 0; attempt < 10 && usedIds.has(id); attempt += 1) id = createTimedScoreId('m');
  usedIds.add(id);
  const characters = Array.from(score.title);
  const suffixLength = Array.from(CONFLICT_COPY_SUFFIX).length;
  const title = characters.length + suffixLength > MAX_CONFLICT_COPY_TITLE
    ? characters.slice(0, Math.max(1, MAX_CONFLICT_COPY_TITLE - suffixLength)).join('') + CONFLICT_COPY_SUFFIX
    : `${score.title}${CONFLICT_COPY_SUFFIX}`;
  const now = Date.now();
  return { id, title, source: score.source, createdAt: now, updatedAt: now };
}

function clearTimer(timer: ReturnType<typeof setTimeout> | null): null {
  if (timer !== null) clearTimeout(timer);
  return null;
}

function unrefTimer(timer: ReturnType<typeof setTimeout>): ReturnType<typeof setTimeout> {
  (timer as unknown as { readonly unref?: () => void }).unref?.();
  return timer;
}

function computeItemStates(
  meta: CloudScoreMeta,
  localScores: readonly MyScore[],
): { readonly itemStates: Record<string, CloudScoreItemState>; readonly pendingCount: number } {
  if (!meta.enabled) return { itemStates: {}, pendingCount: 0 };
  const localOnly = new Set(meta.localOnlyIds);
  const localIds = new Set(localScores.map(score => score.id));
  const itemStates: Record<string, CloudScoreItemState> = {};
  let pendingCount = 0;
  for (const score of localScores) {
    const invalidReason = invalidReasonFor(score);
    if (localOnly.has(score.id)) {
      itemStates[score.id] = { status: 'local_only', reason: null };
      continue;
    }
    const entry = meta.synced[score.id];
    if (entry) {
      if (invalidReason) {
        itemStates[score.id] = { status: 'invalid', reason: invalidReason };
      } else if (scoreFingerprint(score) === entry.fingerprint) {
        itemStates[score.id] = { status: 'synced', reason: null };
      } else {
        itemStates[score.id] = { status: 'pending', reason: null };
        pendingCount += 1;
      }
      continue;
    }
    if (invalidReason) {
      itemStates[score.id] = { status: 'invalid', reason: invalidReason };
    } else if (meta.overLimit || meta.used >= meta.limit) {
      itemStates[score.id] = { status: 'quota', reason: null };
    } else {
      itemStates[score.id] = { status: 'pending', reason: null };
      pendingCount += 1;
    }
  }
  for (const id of Object.keys(meta.synced)) {
    if (!localIds.has(id)) pendingCount += 1;
  }
  return { itemStates, pendingCount };
}

function refreshView(): void {
  const account = getPracticeAccount();
  const accountId = account?.id ?? null;
  if (accountId !== activeAccountId) {
    beginAccountSession(accountId);
    return;
  }
  if (!accountId || !communityConfigured) {
    setState({ ...emptyState(), accountId: null });
    return;
  }
  const meta = loadMeta(accountId);
  const { itemStates, pendingCount } = computeItemStates(meta, loadMyScores());
  const status: CloudScoreSyncStatus = !meta.enabled
    ? 'disabled'
    : syncing ? 'syncing'
      : lastError ? 'error' : 'ready';
  setState({
    accountId,
    enabled: meta.enabled,
    status,
    syncing: syncing && meta.enabled,
    limit: meta.limit,
    defaultLimit: meta.defaultLimit,
    used: meta.used,
    overLimit: meta.overLimit,
    lastSyncedAt: meta.lastSyncedAt,
    pendingCount,
    error: lastError,
    itemStates,
  });
}

export function getCloudScoreSyncState(): CloudScoreSyncState {
  ensureInitialized();
  return state;
}

export function subscribeCloudScoreSync(listener: () => void): () => void {
  ensureInitialized();
  listeners.add(listener);
  return () => listeners.delete(listener);
}

function beginAccountSession(accountId: string | null): void {
  generation += 1;
  syncTimer = clearTimer(syncTimer);
  retryTimer = clearTimer(retryTimer);
  syncAbort?.abort();
  syncAbort = null;
  syncPromise = null;
  syncPromiseAccountId = null;
  syncing = false;
  syncDirty = false;
  retryAttempt = 0;
  lastError = null;
  activeAccountId = accountId;
  refreshView();
  if (accountId && communityConfigured && loadMeta(accountId).enabled) {
    queueCloudScoreSync(0);
  }
}

function ensureInitialized(): void {
  if (initialized) return;
  initialized = true;
  subscribePracticeAccount((account) => {
    beginAccountSession(account?.id ?? null);
  });
  subscribeLocalScoresChanged(() => {
    if (applyingRemote) return;
    refreshView();
    const account = getPracticeAccount();
    if (account && communityConfigured && loadMeta(account.id).enabled) {
      queueCloudScoreSync();
    }
  });
  if (typeof window !== 'undefined') {
    window.addEventListener('online', () => {
      const account = getPracticeAccount();
      if (account && communityConfigured && loadMeta(account.id).enabled) queueCloudScoreSync(0);
    });
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState !== 'visible') return;
      const account = getPracticeAccount();
      if (account && communityConfigured && loadMeta(account.id).enabled) queueCloudScoreSync(0);
    });
  }
  const current = getPracticeAccount();
  activeAccountId = current?.id ?? null;
  if (activeAccountId && communityConfigured) {
    beginAccountSession(activeAccountId);
  } else {
    refreshView();
  }
}

/** 启动云同步监听；可在应用启动副作用中调用，重复调用无副作用。 */
export function initializeCloudScoreSync(): void {
  ensureInitialized();
}

function queueCloudScoreSync(delayMs = SYNC_DEBOUNCE_MS): void {
  ensureInitialized();
  const account = getPracticeAccount();
  if (!account || !communityConfigured || !loadMeta(account.id).enabled) return;
  syncTimer = clearTimer(syncTimer);
  const timer = unrefTimer(setTimeout(() => {
    syncTimer = null;
    const current = getPracticeAccount();
    if (current?.id === account.id && loadMeta(account.id).enabled) {
      void syncCloudScoresNow().catch(() => undefined);
    }
  }, Math.max(0, delayMs)));
  syncTimer = timer;
}

function scheduleRetry(accountId: string, sessionGeneration: number): void {
  if (retryTimer !== null) return;
  retryAttempt += 1;
  const delay = Math.min(RETRY_MAX_MS, RETRY_BASE_MS * 2 ** Math.max(0, retryAttempt - 1));
  const timer = unrefTimer(setTimeout(() => {
    retryTimer = null;
    if (sessionGeneration !== generation || getPracticeAccount()?.id !== accountId) return;
    if (!loadMeta(accountId).enabled) return;
    void syncCloudScoresNow().catch(() => undefined);
  }, delay));
  retryTimer = timer;
}

function createSyncController(account: PracticeAccount): AbortController {
  const controller = new AbortController();
  const abort = () => controller.abort();
  if (account.signal.aborted) controller.abort();
  else account.signal.addEventListener('abort', abort, { once: true });
  return controller;
}

function assertCurrent(accountId: string, sessionGeneration: number, signal: AbortSignal): void {
  if (signal.aborted || sessionGeneration !== generation || getPracticeAccount()?.id !== accountId) {
    throw new DOMException('社区账号已切换', 'AbortError');
  }
}

/** 立即执行一轮云同步；同账号并发调用共享同一任务。 */
export function syncCloudScoresNow(): Promise<void> {
  ensureInitialized();
  const account = getPracticeAccount();
  if (!account || !communityConfigured) {
    refreshView();
    return Promise.resolve();
  }
  if (activeAccountId !== account.id) beginAccountSession(account.id);
  const meta = loadMeta(account.id);
  if (!meta.enabled) {
    refreshView();
    return Promise.resolve();
  }
  if (syncPromise && syncPromiseAccountId === account.id) {
    syncDirty = true;
    return syncPromise;
  }
  const promise = runSync(account, generation).finally(() => {
    if (syncPromise === promise) {
      syncPromise = null;
      syncPromiseAccountId = null;
      const dirty = syncDirty;
      syncDirty = false;
      const current = getPracticeAccount();
      if (dirty && current?.id === account.id && loadMeta(account.id).enabled) {
        queueCloudScoreSync(0);
      }
    }
  });
  syncPromise = promise;
  syncPromiseAccountId = account.id;
  return promise;
}

async function runSync(account: PracticeAccount, sessionGeneration: number): Promise<void> {
  retryTimer = clearTimer(retryTimer);
  const controller = createSyncController(account);
  syncAbort = controller;
  const signal = controller.signal;
  syncing = true;
  lastError = null;
  refreshView();

  try {
    await withBrowserLock(`community-cloud-scores-sync-${account.id}`, async () => {
      assertCurrent(account.id, sessionGeneration, signal);
      let meta = loadMeta(account.id);
      if (!meta.enabled) return;

      let localScores: MyScore[];
      try {
        localScores = readScoreLibraryStrict();
      } catch {
        throw new Error(copy.readLibraryError);
      }
      const librarySignature = buildLibrarySignature(localScores);
      const localMap = new Map(localScores.map(score => [score.id, score]));
      const knownHashes: Record<string, string> = {};
      for (const [id, entry] of Object.entries(meta.synced)) {
        const local = localMap.get(id);
        if (!local) continue;
        if (scoreFingerprint(local) === entry.fingerprint) knownHashes[id] = entry.sourceHash;
      }

      let snapshot = await fetchCloudScoreSnapshot(knownHashes, signal);
      assertCurrent(account.id, sessionGeneration, signal);
      if (!snapshotSourcesAvailable(snapshot, localMap)) {
        snapshot = await fetchCloudScoreSnapshot({}, signal);
        assertCurrent(account.id, sessionGeneration, signal);
        if (!snapshotSourcesAvailable(snapshot, localMap)) throw new Error(copy.syncError);
      }

      // 拉取期间本机谱库若发生变化，丢弃这一轮结果，稍后按最新本机数据重新同步。
      let reread: MyScore[];
      try {
        reread = readScoreLibraryStrict();
      } catch {
        throw new Error(copy.readLibraryError);
      }
      if (buildLibrarySignature(reread) !== librarySignature) {
        syncDirty = true;
        return;
      }

      const result = await applySyncRound({
        account,
        meta,
        localScores,
        snapshot,
        signal,
        sessionGeneration,
      });
      if (result.dirty) {
        syncDirty = true;
        return;
      }
      meta = result.meta;
      saveMeta(account.id, meta);
      syncing = false;
      lastError = null;
      retryAttempt = 0;
      refreshView();
    });
  } catch (error) {
    const aborted = error instanceof DOMException && error.name === 'AbortError';
    const current = getPracticeAccount();
    if (!aborted && current?.id === account.id && sessionGeneration === generation) {
      const message = error instanceof Error && error.message ? error.message : copy.errorFallback;
      lastError = message;
      syncing = false;
      refreshView();
      scheduleRetry(account.id, sessionGeneration);
    } else if (!aborted && sessionGeneration !== generation) {
      // 账号已切换，丢弃迟到失败。
    }
    throw error;
  } finally {
    if (syncAbort === controller) syncAbort = null;
    if (sessionGeneration === generation) {
      syncing = false;
      refreshView();
    }
  }
}

function buildLibrarySignature(scores: readonly MyScore[]): string {
  return scores
    .map(score => `${score.id}:${scoreFingerprint(score)}`)
    .sort()
    .join('\n');
}

function snapshotSourcesAvailable(snapshot: CloudScoreSnapshot, localMap: ReadonlyMap<string, MyScore>): boolean {
  for (const row of snapshot.scores) {
    if (row.source !== null) continue;
    const local = localMap.get(row.id);
    if (!local || scoreSourceHash(local.source) !== row.sourceHash) return false;
  }
  return true;
}

interface SyncRoundInput {
  readonly account: PracticeAccount;
  readonly meta: CloudScoreMeta;
  readonly localScores: readonly MyScore[];
  readonly snapshot: CloudScoreSnapshot;
  readonly signal: AbortSignal;
  readonly sessionGeneration: number;
}

interface SyncRoundResult {
  readonly meta: CloudScoreMeta;
  readonly dirty?: boolean;
}

async function applySyncRound(input: SyncRoundInput): Promise<SyncRoundResult> {
  const { account, meta, localScores, snapshot, signal, sessionGeneration } = input;
  const localMap = new Map(localScores.map(score => [score.id, score]));
  const remoteMap = new Map<string, RemoteInfo>();
  for (const row of snapshot.scores) {
    const local = localMap.get(row.id);
    const score = remoteScoreFromRow(row, local?.source);
    if (!score) throw new Error(copy.syncError);
    remoteMap.set(row.id, { row, score, fingerprint: scoreFingerprint(score) });
  }
  const tombstoneMap = new Map(snapshot.tombstones.map(tombstone => [tombstone.id, tombstone]));
  const usedIds = new Set<string>([
    ...localScores.map(score => score.id),
    ...snapshot.scores.map(row => row.id),
  ]);

  const nextSynced: Record<string, SyncedRecord> = { ...meta.synced };
  const localOnly = new Set(meta.localOnlyIds);
  const localUpserts = new Map<string, MyScore>();
  const localDeletions = new Set<string>();
  const deleteOps: CloudScoreChange[] = [];
  const upsertOps: CloudScoreUpsertChange[] = [];
  const upsertInfo = new Map<string, { readonly fingerprint: string; readonly sourceHash: string }>();
  const handledLocal = new Set<string>();
  const handledRemote = new Set<string>();
  const addedLocal: MyScore[] = [];
  const newCandidates: MyScore[] = [];
  let conflictCount = 0;

  function pushUpsert(score: MyScore, baseRevision: number): void {
    if (upsertInfo.has(score.id)) return;
    const payload = normalizedPayload(score);
    upsertInfo.set(score.id, {
      fingerprint: scoreFingerprint(score),
      sourceHash: scoreSourceHash(score.source),
    });
    upsertOps.push({
      op: 'upsert',
      id: score.id,
      title: payload.title,
      source: payload.source,
      community: payload.community,
      created_at: score.createdAt,
      updated_at: score.updatedAt,
      base_revision: baseRevision,
    });
  }

  // 1. 墓碑：只影响本机已经同步过的曲谱；本机改动过则保留为冲突副本。
  for (const tombstone of snapshot.tombstones) {
    const local = localMap.get(tombstone.id);
    const entry = meta.synced[tombstone.id];
    if (!local) {
      if (entry) delete nextSynced[tombstone.id];
      continue;
    }
    if (!entry) {
      // 本机从未同步过同 ID 曲谱（或移出后用户再次要求上传）：忽略旧墓碑，按本机曲谱处理。
      continue;
    }
    handledLocal.add(tombstone.id);
    const localFp = scoreFingerprint(local);
    if (localFp === entry.fingerprint) {
      if (tombstone.kind === 'deleted') {
        localDeletions.add(tombstone.id);
      } else {
        localOnly.add(tombstone.id);
      }
      delete nextSynced[tombstone.id];
      continue;
    }
    // 本机自上次同步后有改动：保留本地内容，不静默丢失。
    if (tombstone.kind === 'deleted') {
      const copyScore = buildConflictCopy(local, usedIds);
      addedLocal.push(copyScore);
      localUpserts.set(copyScore.id, copyScore);
      localDeletions.add(tombstone.id);
    } else {
      localOnly.add(tombstone.id);
    }
    delete nextSynced[tombstone.id];
  }

  // 2. 本机曲谱：与云端快照逐条比较。
  for (const score of localScores) {
    if (handledLocal.has(score.id)) continue;
    if (localOnly.has(score.id)) {
      const remote = remoteMap.get(score.id);
      if (remote) {
        handledRemote.add(score.id);
        deleteOps.push({ op: 'release', id: score.id, base_revision: remote.row.revision });
      }
      delete nextSynced[score.id];
      continue;
    }
    const invalidReason = invalidReasonFor(score);
    if (invalidReason) {
      if (remoteMap.has(score.id)) handledRemote.add(score.id);
      continue;
    }
    const remote = remoteMap.get(score.id);
    const localFp = scoreFingerprint(score);
    if (remote) {
      handledRemote.add(score.id);
      if (localFp === remote.fingerprint) {
        nextSynced[score.id] = {
          fingerprint: localFp,
          sourceHash: remote.row.sourceHash,
          revision: remote.row.revision,
        };
        continue;
      }
      const entry = meta.synced[score.id];
      if (entry && localFp === entry.fingerprint) {
        // 仅云端改动：应用云端。
        localUpserts.set(score.id, remote.score);
        nextSynced[score.id] = {
          fingerprint: remote.fingerprint,
          sourceHash: remote.row.sourceHash,
          revision: remote.row.revision,
        };
        continue;
      }
      if (entry && remote.fingerprint === entry.fingerprint) {
        // 仅本机改动：上传更新。
        pushUpsert(score, entry.revision);
        continue;
      }
      // 两边都改或没有共同基线：较新保留原 ID，较旧另存冲突副本。
      if (score.updatedAt > remote.score.updatedAt) {
        const remoteCopy = buildConflictCopy(remote.score, usedIds);
        addedLocal.push(remoteCopy);
        localUpserts.set(remoteCopy.id, remoteCopy);
        pushUpsert(score, remote.row.revision);
      } else {
        localUpserts.set(score.id, remote.score);
        const localCopy = buildConflictCopy(score, usedIds);
        addedLocal.push(localCopy);
        localUpserts.set(localCopy.id, localCopy);
      }
      nextSynced[score.id] = {
        fingerprint: remote.fingerprint,
        sourceHash: remote.row.sourceHash,
        revision: remote.row.revision,
      };
      conflictCount += 1;
      continue;
    }

    const entry = meta.synced[score.id];
    if (entry) {
      // 云端行消失且没有墓碑（如墓碑已过期）：安全起见保留本机并转为仅本机。
      localOnly.add(score.id);
      delete nextSynced[score.id];
      continue;
    }
    newCandidates.push(score);
  }

  // 3. 云端独有曲谱：仅本机标记则移出云端；本机曾同步过视为本机删除；否则下载到本机。
  for (const [id, remote] of remoteMap) {
    if (handledRemote.has(id)) continue;
    if (localOnly.has(id)) {
      deleteOps.push({ op: 'release', id, base_revision: remote.row.revision });
      continue;
    }
    const entry = meta.synced[id];
    if (entry) {
      deleteOps.push({ op: 'delete', id, base_revision: entry.revision });
      continue;
    }
    if (tombstoneMap.has(id) && handledLocal.has(id)) continue;
    localUpserts.set(id, remote.score);
    nextSynced[id] = {
      fingerprint: remote.fingerprint,
      sourceHash: remote.row.sourceHash,
      revision: remote.row.revision,
    };
  }

  // 4. 冲突副本加入候选上传；额度按本次可释放数量计算。
  for (const score of addedLocal) {
    if (localOnly.has(score.id)) continue;
    const invalidReason = invalidReasonFor(score);
    if (invalidReason) continue;
    if (remoteMap.has(score.id)) continue;
    newCandidates.push(score);
  }
  const freedByOps = deleteOps.length;
  let availableSlots = Math.max(0, snapshot.limit - snapshot.used + freedByOps);
  const sortedCandidates = [...newCandidates]
    .filter(score => !localOnly.has(score.id))
    .sort((left, right) => right.updatedAt - left.updatedAt || left.id.localeCompare(right.id));
  const seenCandidateIds = new Set<string>();
  for (const candidate of sortedCandidates) {
    if (availableSlots <= 0) break;
    if (seenCandidateIds.has(candidate.id)) continue;
    seenCandidateIds.add(candidate.id);
    if (localMap.has(candidate.id) && meta.synced[candidate.id] && !localUpserts.has(candidate.id)) {
      // 已在上方作为更新处理，不重复作为新上传。
      continue;
    }
    if (upsertInfo.has(candidate.id)) continue;
    pushUpsert(candidate, 0);
    availableSlots -= 1;
  }

  // 5. 先写回本机，再推送云端。
  if (localUpserts.size > 0 || localDeletions.size > 0) {
    applyingRemote = true;
    try {
      applyRemoteCloudScores({
        upserts: [...localUpserts.values()],
        deletions: [...localDeletions],
      });
    } finally {
      applyingRemote = false;
    }
  }

  const orderedChanges: CloudScoreChange[] = [...deleteOps, ...upsertOps];
  const latestMetaBase = {
    ...meta,
    synced: nextSynced,
    localOnlyIds: [...localOnly],
  };
  let workingMeta: CloudScoreMeta = latestMetaBase;
  let used = snapshot.used;
  let limit = snapshot.limit;
  let defaultLimit = snapshot.defaultLimit;
  let overLimit = snapshot.overLimit;
  const postUpserts = new Map<string, MyScore>();

  for (let offset = 0; offset < orderedChanges.length; offset += CLOUD_SCORE_PUSH_BATCH_SIZE) {
    assertCurrent(account.id, sessionGeneration, signal);
    const batch = orderedChanges.slice(offset, offset + CLOUD_SCORE_PUSH_BATCH_SIZE);
    const response = await pushCloudScoreChanges(batch, signal);
    assertCurrent(account.id, sessionGeneration, signal);
    used = response.used;
    limit = response.limit;
    defaultLimit = response.defaultLimit;
    overLimit = response.overLimit;
    const applied = applyPushResults({
      response,
      workingMeta,
      upsertInfo,
      postUpserts,
      isReleaseConflict: (id) => localOnly.has(id),
    });
    workingMeta = applied.meta;
    conflictCount += applied.conflicts;
  }

  if (postUpserts.size > 0) {
    applyingRemote = true;
    try {
      const currentLocal = new Map(readScoreLibraryStrict().map(score => [score.id, score]));
      const safeUpserts: MyScore[] = [];
      for (const [id, score] of postUpserts) {
        const current = currentLocal.get(id);
        if (current && scoreFingerprint(current) !== scoreFingerprint(score)) continue;
        safeUpserts.push(score);
      }
      if (safeUpserts.length > 0) applyRemoteCloudScores({ upserts: safeUpserts, deletions: [] });
    } catch {
      // 冲突回写失败时保留原元数据，下一次同步会重新拉取。
    } finally {
      applyingRemote = false;
    }
  }

  workingMeta = {
    ...workingMeta,
    synced: { ...workingMeta.synced },
    localOnlyIds: [...new Set(workingMeta.localOnlyIds)],
    lastSyncedAt: Date.now(),
    limit,
    defaultLimit,
    used,
    overLimit,
  };
  if (conflictCount > 0) {
    // 并发冲突留下待同步项，下一次手动或自动触发时继续合并。
    workingMeta = { ...workingMeta };
  }
  return { meta: workingMeta };
}

interface ApplyPushInput {
  readonly response: CloudScorePushResponse;
  readonly workingMeta: CloudScoreMeta;
  readonly upsertInfo: ReadonlyMap<string, { readonly fingerprint: string; readonly sourceHash: string }>;
  readonly postUpserts: Map<string, MyScore>;
  readonly isReleaseConflict: (id: string) => boolean;
}

function applyPushResults(input: ApplyPushInput): { readonly meta: CloudScoreMeta; readonly conflicts: number } {
  const { response, upsertInfo, postUpserts, isReleaseConflict } = input;
  const synced: Record<string, SyncedRecord> = { ...input.workingMeta.synced };
  const localOnly = new Set(input.workingMeta.localOnlyIds);
  let conflicts = 0;
  for (const result of response.results) {
    const id = result.id;
    if (!id) continue;
    if (result.status === 'invalid') continue;
    if (result.status === 'quota_exceeded') continue;
    if (result.op === 'upsert') {
      const info = upsertInfo.get(id);
      if (result.status === 'applied' || result.status === 'unchanged') {
        if (info && result.revision !== null) {
          synced[id] = { fingerprint: info.fingerprint, sourceHash: info.sourceHash, revision: result.revision };
        }
        continue;
      }
      conflicts += 1;
      if (result.status === 'conflict' && result.row) {
        const rowScore = remoteScoreFromRow(result.row);
        const infoFingerprint = info?.fingerprint ?? null;
        if (rowScore) {
          const remoteFingerprint = scoreFingerprint(rowScore);
          if (infoFingerprint && remoteFingerprint === infoFingerprint) {
            synced[id] = {
              fingerprint: infoFingerprint,
              sourceHash: result.row.sourceHash,
              revision: result.row.revision,
            };
          }
        }
      }
      continue;
    }
    if (result.op === 'delete') {
      if (result.status === 'applied' || result.status === 'unchanged') {
        delete synced[id];
        continue;
      }
      conflicts += 1;
      if (result.status === 'conflict' && result.row) {
        const rowScore = remoteScoreFromRow(result.row);
        if (rowScore) {
          postUpserts.set(id, rowScore);
          synced[id] = {
            fingerprint: scoreFingerprint(rowScore),
            sourceHash: result.row.sourceHash,
            revision: result.row.revision,
          };
        }
      }
      continue;
    }
    if (result.op === 'release') {
      if (result.status === 'applied' || result.status === 'unchanged') {
        delete synced[id];
        localOnly.add(id);
        continue;
      }
      conflicts += 1;
      // 移出冲突：保留 localOnly，下一次同步按最新 revision 重试。
      if (isReleaseConflict(id)) continue;
    }
  }
  return {
    meta: { ...input.workingMeta, synced, localOnlyIds: [...localOnly] },
    conflicts,
  };
}

async function requireAccount(): Promise<{ account: PracticeAccount; meta: CloudScoreMeta }> {
  ensureInitialized();
  if (!communityConfigured) throw new Error(copy.unavailable);
  const account = getPracticeAccount();
  if (!account) throw new Error(copy.accountRequired);
  if (activeAccountId !== account.id) beginAccountSession(account.id);
  return { account, meta: loadMeta(account.id) };
}

function remoteScoreMapForPreview(
  snapshot: CloudScoreSnapshot,
  localMap: ReadonlyMap<string, MyScore>,
): Map<string, RemoteInfo> {
  const remoteMap = new Map<string, RemoteInfo>();
  for (const row of snapshot.scores) {
    const local = localMap.get(row.id);
    const score = remoteScoreFromRow(row, local?.source);
    if (!score) throw new Error(copy.syncError);
    remoteMap.set(row.id, { row, score, fingerprint: scoreFingerprint(score) });
  }
  return remoteMap;
}

/** 计算开启云同步前的合并预览；不写入本机或云端。 */
export async function previewCloudScoreEnable(): Promise<CloudScoreEnablePreview> {
  const { account, meta } = await requireAccount();
  const localScores = readScoreLibraryStrict();
  const localMap = new Map(localScores.map(score => [score.id, score]));
  const knownHashes: Record<string, string> = {};
  for (const [id, entry] of Object.entries(meta.synced)) {
    const local = localMap.get(id);
    if (local && scoreFingerprint(local) === entry.fingerprint) knownHashes[id] = entry.sourceHash;
  }
  let snapshot = await fetchCloudScoreSnapshot(knownHashes, account.signal);
  if (!snapshotSourcesAvailable(snapshot, localMap)) {
    snapshot = await fetchCloudScoreSnapshot({}, account.signal);
    if (!snapshotSourcesAvailable(snapshot, localMap)) throw new Error(copy.syncError);
  }
  const remoteMap = remoteScoreMapForPreview(snapshot, localMap);
  const tombstoneMap = new Map(snapshot.tombstones.map(tombstone => [tombstone.id, tombstone]));
  const excluded = new Set(meta.localOnlyIds);
  const invalidIds: string[] = [];
  const candidates: MyScore[] = [];
  let updateCount = 0;
  let conflictCount = 0;
  let cloudDeleteCount = 0;
  let downloadCount = 0;

  for (const score of localScores) {
    if (excluded.has(score.id)) continue;
    const invalidReason = invalidReasonFor(score);
    if (invalidReason) {
      invalidIds.push(score.id);
      continue;
    }
    const syncedEntry = meta.synced[score.id];
    if (tombstoneMap.has(score.id) && localMap.has(score.id) && syncedEntry) {
      const localFp = scoreFingerprint(score);
      if (localFp !== syncedEntry.fingerprint && tombstoneMap.get(score.id)?.kind === 'deleted') {
        candidates.push(score);
      }
      continue;
    }
    const remote = remoteMap.get(score.id);
    if (remote) {
      const localFp = scoreFingerprint(score);
      if (localFp === remote.fingerprint) continue;
      const entry = meta.synced[score.id];
      if (!entry) {
        conflictCount += 1;
      } else if (localFp === entry.fingerprint || remote.fingerprint === entry.fingerprint) {
        updateCount += 1;
      } else {
        conflictCount += 1;
      }
      continue;
    }
    const entry = meta.synced[score.id];
    if (entry) {
      // 云端已无记录，按仅本机处理。
      continue;
    }
    candidates.push(score);
  }

  for (const id of remoteMap.keys()) {
    if (localMap.has(id)) {
      if (excluded.has(id)) cloudDeleteCount += 1;
      continue;
    }
    if (tombstoneMap.has(id)) continue;
    if (meta.synced[id]) cloudDeleteCount += 1;
    else downloadCount += 1;
  }

  const sortedCandidates = [...candidates]
    .sort((left, right) => right.updatedAt - left.updatedAt || left.id.localeCompare(right.id))
    .map(score => ({ id: score.id, title: score.title, updatedAt: score.updatedAt }));
  const availableSlots = Math.max(0, snapshot.limit - snapshot.used + cloudDeleteCount);
  const defaultSelectedIds = sortedCandidates.slice(0, availableSlots).map(candidate => candidate.id);
  return {
    localCount: localScores.length,
    cloudCount: snapshot.scores.length,
    used: snapshot.used,
    limit: snapshot.limit,
    defaultLimit: snapshot.defaultLimit,
    overLimit: snapshot.overLimit,
    availableSlots,
    candidates: sortedCandidates,
    defaultSelectedIds,
    uploadCount: sortedCandidates.length,
    downloadCount,
    updateCount,
    conflictCount,
    cloudDeleteCount,
    invalidCount: invalidIds.length,
  };
}

/** 开启当前账号的云同步；excludeIds 为首次开启时未勾选的本机曲谱。 */
export async function enableCloudScoreSync(options?: {
  readonly excludeIds?: readonly string[];
}): Promise<void> {
  const { account, meta } = await requireAccount();
  const excludeIds = (options?.excludeIds ?? []).filter(id => typeof id === 'string' && id.length > 0);
  const localOnlyIds = [...new Set([...meta.localOnlyIds, ...excludeIds])];
  const nextMeta: CloudScoreMeta = { ...meta, enabled: true, localOnlyIds };
  saveMeta(account.id, nextMeta);
  lastError = null;
  syncDirty = false;
  refreshView();
  try {
    await syncCloudScoresNow();
  } catch {
    // 开启已经生效；同步失败由状态区显示错误并自动重试。
  }
}

/** 关闭当前设备的云同步；保留云端数据与本机元数据。 */
export function disableCloudScoreSync(): void {
  ensureInitialized();
  const account = getPracticeAccount();
  if (!account) return;
  generation += 1;
  syncTimer = clearTimer(syncTimer);
  retryTimer = clearTimer(retryTimer);
  syncAbort?.abort();
  syncAbort = null;
  syncPromise = null;
  syncPromiseAccountId = null;
  syncing = false;
  syncDirty = false;
  retryAttempt = 0;
  lastError = null;
  const meta = loadMeta(account.id);
  saveMeta(account.id, { ...meta, enabled: false });
  refreshView();
}

/** 将单首曲谱从云端移出并设为仅本机；本机曲谱保留。 */
export async function releaseCloudScore(scoreId: string): Promise<void> {
  const { account, meta } = await requireAccount();
  const synced = { ...meta.synced };
  delete synced[scoreId];
  const localOnlyIds = [...new Set([...meta.localOnlyIds, scoreId])];
  saveMeta(account.id, { ...meta, synced, localOnlyIds });
  refreshView();
  try {
    await syncCloudScoresNow();
  } catch {
    throw new Error(copy.releaseError);
  }
}

/** 取消「仅本机」标记并尝试同步到云端。 */
export async function requestCloudScoreUpload(scoreId: string): Promise<void> {
  const { account, meta } = await requireAccount();
  const localOnlyIds = meta.localOnlyIds.filter(id => id !== scoreId);
  saveMeta(account.id, { ...meta, localOnlyIds });
  refreshView();
  try {
    await syncCloudScoresNow();
  } catch {
    throw new Error(copy.uploadError);
  }
}

/** 清空云端全部谱子并关闭本设备同步；本机曲谱保留。 */
export async function clearCloudScores(): Promise<void> {
  const { account, meta } = await requireAccount();
  generation += 1;
  syncTimer = clearTimer(syncTimer);
  retryTimer = clearTimer(retryTimer);
  syncAbort?.abort();
  syncAbort = null;
  syncPromise = null;
  syncPromiseAccountId = null;
  syncing = false;
  syncDirty = false;
  lastError = null;
  const sessionGeneration = generation;
  try {
    await withBrowserLock(`community-cloud-scores-sync-${account.id}`, async () => {
      assertCurrent(account.id, sessionGeneration, account.signal);
      const snapshot = await fetchCloudScoreSnapshot({}, account.signal);
      assertCurrent(account.id, sessionGeneration, account.signal);
      let pendingRetries: CloudScoreChange[] = snapshot.scores.map(row => ({
        op: 'release',
        id: row.id,
        base_revision: row.revision,
      }));
      let limit = snapshot.limit;
      let defaultLimit = snapshot.defaultLimit;
      for (let attempt = 0; attempt < 2 && pendingRetries.length > 0; attempt += 1) {
        const nextRetries: CloudScoreChange[] = [];
        for (let offset = 0; offset < pendingRetries.length; offset += CLOUD_SCORE_PUSH_BATCH_SIZE) {
          const batch = pendingRetries.slice(offset, offset + CLOUD_SCORE_PUSH_BATCH_SIZE);
          const response = await pushCloudScoreChanges(batch, account.signal);
          assertCurrent(account.id, sessionGeneration, account.signal);
          limit = response.limit;
          defaultLimit = response.defaultLimit;
          for (const result of response.results) {
            if (result.status === 'conflict' && result.row && result.id) {
              nextRetries.push({ op: 'release', id: result.id, base_revision: result.row.revision });
            } else if (result.status === 'invalid') {
              throw new Error(copy.clearError);
            }
          }
        }
        pendingRetries = nextRetries;
      }
      if (pendingRetries.length > 0) throw new Error(copy.clearError);
      const cleared: CloudScoreMeta = {
        ...emptyMeta(),
        enabled: false,
        limit,
        defaultLimit,
        used: 0,
        overLimit: false,
      };
      saveMeta(account.id, cleared);
      refreshView();
    });
  } catch (error) {
    generation += 1;
    saveMeta(account.id, meta);
    lastError = null;
    refreshView();
    if (error instanceof DOMException && error.name === 'AbortError') throw error;
    throw new Error(copy.clearError);
  }
}

/** 放弃本机存储时调用：清除本机所有云同步元数据并停止请求，不删除云端。 */
export function clearCloudScoreLocalState(): void {
  ensureInitialized();
  generation += 1;
  syncTimer = clearTimer(syncTimer);
  retryTimer = clearTimer(retryTimer);
  syncAbort?.abort();
  syncAbort = null;
  syncPromise = null;
  syncPromiseAccountId = null;
  syncing = false;
  syncDirty = false;
  retryAttempt = 0;
  lastError = null;
  try {
    const keys: string[] = [];
    for (let index = 0; index < localStorage.length; index += 1) {
      const key = localStorage.key(index);
      if (key && key.startsWith(META_KEY_PREFIX)) keys.push(key);
    }
    for (const key of keys) localStorage.removeItem(key);
  } catch {
    // 忽略清理失败。
  }
  refreshView();
}
