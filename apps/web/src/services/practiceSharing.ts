/**
 * 练习数据分享：本地每日汇总、匿名设备 ID 与跨设备同步。
 *
 * 上传练习会话的统计字段，旧版只有每日次数的记录随原设备迁移。
 */

import {
  communityConfigured,
  getCommunityPracticeSharing,
  getCommunityClient,
  syncCommunityPracticeEvents,
  type CommunityPracticeEvent,
  type CommunityPracticeDay,
  type CommunityPracticeSharing,
} from './communityScores';
import type { CommunityScorePracticeEntry } from './communityScorePractice';
import { withBrowserLock } from './browserLock';
import {
  beginPracticeAuthRestore, cancelPracticeAccountRequests, finishPracticeAuthRestore,
  getLegacyPracticeClaim, getLegacyPracticeDaysForAccount, getPracticeAccount,
  getPracticeSessionOwner, setPracticeAccount,
} from './practiceAccount';
import { COMMUNITY_SCORE_PRACTICE_SYNC_LIMIT } from '../communityScorePracticeConfig';
import { loadLegacyPracticeLog } from './practiceLog';
import { loadPracticeSessions, practiceSessionDateKey } from './practiceSessions';

export const PRACTICE_DEVICE_ID_KEY = 'hh-jianpu-practice-device-id';
export const PRACTICE_SHARE_ENABLED_CACHE_KEY = 'hh-jianpu-practice-share-enabled';
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const MAX_SHARE_DAYS = 3660;
const MAX_DAILY_COUNT = 1_000_000;
const MAX_DAILY_DURATION_SECONDS = 86_400;
const MAX_EVENT_BATCH = 20_000;

export interface LocalPracticeSharingSummary {
  readonly days: readonly CommunityPracticeDay[];
  readonly practice_count: number;
  readonly practice_duration_seconds: number;
  readonly active_days: number;
  readonly last_practiced_at: string | null;
  /** 按社区曲谱聚合的最近一次练习时间，仅记录从社区曲谱页发起的练习。 */
  readonly scores: readonly CommunityScorePracticeEntry[];
}

function createDeviceId(): string {
  const cryptoApi = typeof crypto !== 'undefined' ? crypto : undefined;
  if (cryptoApi && typeof cryptoApi.randomUUID === 'function') return cryptoApi.randomUUID();
  const bytes = new Uint8Array(16);
  if (cryptoApi && typeof cryptoApi.getRandomValues === 'function') {
    cryptoApi.getRandomValues(bytes);
  } else {
    for (let index = 0; index < bytes.length; index += 1) bytes[index] = Math.floor(Math.random() * 256);
  }
  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = Array.from(bytes, byte => byte.toString(16).padStart(2, '0')).join('');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

let memoryDeviceId: string | null = null;

/** 读取或生成当前浏览器的匿名设备 ID，仅用于账号内多设备聚合去重。 */
export function getPracticeDeviceId(): string {
  try {
    const existing = localStorage.getItem(PRACTICE_DEVICE_ID_KEY);
    if (existing && UUID_PATTERN.test(existing)) return existing;
    const next = createDeviceId();
    localStorage.setItem(PRACTICE_DEVICE_ID_KEY, next);
    return next;
  } catch {
    memoryDeviceId ??= createDeviceId();
    return memoryDeviceId;
  }
}

/** 缓存最近一次读取/设置的社区统计开启状态；未写入缓存时按默认开启处理。 */
export function cachePracticeSharingEnabled(enabled: boolean): void {
  try {
    localStorage.setItem(PRACTICE_SHARE_ENABLED_CACHE_KEY, enabled ? '1' : '0');
  } catch {
    // 存储不可用时不缓存，社区统计开关仍以服务端为准。
  }
}

/** 退出登录时清除缓存，下个账号按默认参与社区统计处理。 */
export function clearPracticeSharingCache(): void {
  try {
    localStorage.removeItem(PRACTICE_SHARE_ENABLED_CACHE_KEY);
  } catch {
    // 存储不可用时无需清理。
  }
}

export function isPracticeSharingCachedEnabled(): boolean {
  try {
    return localStorage.getItem(PRACTICE_SHARE_ENABLED_CACHE_KEY) !== '0';
  } catch {
    return true;
  }
}

/** 汇总当前浏览器保留的练习记录：仅包含当前视图所属的会话与已确认归属的旧版记录。 */
export function summarizeLocalPracticeSharing(
  scopeAccountId: string | null = getPracticeAccount()?.id ?? null,
): LocalPracticeSharingSummary {
  const snapshot = loadPracticeSessions();
  const legacy: Record<string, number> = {};
  if (scopeAccountId) {
    const claimed = getLegacyPracticeDaysForAccount(scopeAccountId);
    const source = claimed === undefined ? {} : claimed === null ? loadLegacyPracticeLog() : claimed;
    for (const [date, count] of Object.entries(source)) {
      if (!Number.isFinite(count) || count <= 0) continue;
      legacy[date] = Math.floor(count);
    }
  } else if (getLegacyPracticeClaim() === null) {
    for (const [date, count] of Object.entries(loadLegacyPracticeLog())) {
      if (!Number.isFinite(count) || count <= 0) continue;
      legacy[date] = Math.floor(count);
    }
  }
  const counts: Record<string, number> = { ...legacy };
  const durations: Record<string, number> = {};
  const scorePracticeAt: Record<string, number> = {};
  let lastPracticedAt = 0;

  for (const session of snapshot.sessions) {
    const owner = getPracticeSessionOwner(session.id);
    if (scopeAccountId ? owner !== scopeAccountId : owner !== null) continue;
    const dateKey = practiceSessionDateKey(session);
    counts[dateKey] = (counts[dateKey] ?? 0) + 1;
    const duration = typeof session.durationSec === 'number' && Number.isFinite(session.durationSec) && session.durationSec > 0
      ? session.durationSec : 0;
    durations[dateKey] = (durations[dateKey] ?? 0) + duration;
    if (session.at > lastPracticedAt) lastPracticedAt = session.at;
    if (session.communityScoreId && (!scorePracticeAt[session.communityScoreId] || session.at > scorePracticeAt[session.communityScoreId])) {
      scorePracticeAt[session.communityScoreId] = session.at;
    }
  }
  if (!scopeAccountId) {
    for (const baseline of Object.values(snapshot.baselines)) {
      if (baseline.lastPracticedAt > lastPracticedAt) lastPracticedAt = baseline.lastPracticedAt;
    }
  }

  const dateKeys = [...new Set([...Object.keys(counts), ...Object.keys(durations)])].sort();
  const days: CommunityPracticeDay[] = [];
  for (const date of dateKeys) {
    const rawCount = counts[date] ?? 0;
    const practiceCount = Number.isFinite(rawCount) && rawCount > 0
      ? Math.min(MAX_DAILY_COUNT, Math.floor(rawCount)) : 0;
    if (practiceCount <= 0) continue;
    const rawDuration = durations[date] ?? 0;
    const durationSeconds = Number.isFinite(rawDuration) && rawDuration > 0
      ? Math.min(MAX_DAILY_DURATION_SECONDS, Math.round(rawDuration)) : 0;
    days.push({ date, practice_count: practiceCount, duration_seconds: durationSeconds });
  }

  if (lastPracticedAt === 0 && dateKeys.length > 0) {
    const latestDate = new Date(`${dateKeys[dateKeys.length - 1]}T00:00:00`).getTime();
    if (Number.isFinite(latestDate)) lastPracticedAt = latestDate;
  }

  const trimmedDays = days.length > MAX_SHARE_DAYS ? days.slice(-MAX_SHARE_DAYS) : days;
  const practiceCount = trimmedDays.reduce((total, day) => total + day.practice_count, 0);
  const practiceDuration = trimmedDays.reduce((total, day) => total + day.duration_seconds, 0);
  const scores: CommunityScorePracticeEntry[] = Object.entries(scorePracticeAt)
    .sort((left, right) => right[1] - left[1] || left[0].localeCompare(right[0]))
    .slice(0, COMMUNITY_SCORE_PRACTICE_SYNC_LIMIT)
    .map(([scoreId, at]) => ({
      score_id: scoreId,
      last_practiced_at: new Date(at).toISOString(),
    }));
  return {
    days: trimmedDays,
    practice_count: practiceCount,
    practice_duration_seconds: practiceDuration,
    active_days: trimmedDays.length,
    last_practiced_at: lastPracticedAt > 0 ? new Date(lastPracticedAt).toISOString() : null,
    scores,
  };
}

function updatePracticeAccount(id: string | null): boolean {
  if (!setPracticeAccount(id)) return false;
  clearPracticeSharingCache();
  return true;
}

/** 监听恢复登录、切号和退出。离开认证回调后再请求社区接口。 */
export async function observeCommunityPracticeAccount(signal: AbortSignal): Promise<void> {
  if (!communityConfigured || signal.aborted) return;
  beginPracticeAuthRestore();
  let client;
  try {
    client = await getCommunityClient();
  } catch (error) {
    finishPracticeAuthRestore();
    throw error;
  }
  if (signal.aborted) {
    finishPracticeAuthRestore();
    return;
  }
  const { data: { subscription } } = client.auth.onAuthStateChange((_event, session) => {
    if (signal.aborted || !updatePracticeAccount(session?.user.id ?? null) || !session) return;
    setTimeout(() => {
      if (signal.aborted) return;
      void import('./practiceSync')
        .then(module => module.syncPracticeCloud())
        .catch(() => undefined);
    }, 0);
  });
  signal.addEventListener('abort', () => subscription.unsubscribe(), { once: true });
}

async function syncPracticeAccount(
  account: NonNullable<ReturnType<typeof getPracticeAccount>>,
  enabled: boolean | null,
): Promise<CommunityPracticeSharing> {
  return withBrowserLock('community-practice-sync', async () => {
    account.signal.throwIfAborted();
    if (enabled === null) {
      const current = await getCommunityPracticeSharing(account.signal);
      account.signal.throwIfAborted();
      cachePracticeSharingEnabled(current.enabled);
      if (!current.enabled) return current;
    }

    const events: CommunityPracticeEvent[] = [];
    let legacyDays: CommunityPracticeDay[] = [];
    if (enabled !== false) {
      const earliest = Date.UTC(2000, 0, 1);
      const latest = Date.now() + 86_400_000;
      for (const session of loadPracticeSessions().sessions) {
        if (session.at < earliest || session.at > latest || session.id.length > 128
            || getPracticeSessionOwner(session.id) !== account.id) continue;
        const at = new Date(session.at);
        events.push({
          id: session.id,
          date: practiceSessionDateKey(session),
          practiced_at: at.toISOString(),
          duration_seconds: Math.round(session.durationSec ?? 0),
          ...(session.communityScoreId ? { score_id: session.communityScoreId } : {}),
        });
      }
      const claimedLegacy = getLegacyPracticeDaysForAccount(account.id);
      const legacySource = claimedLegacy === undefined
        ? {}
        : claimedLegacy === null ? loadLegacyPracticeLog() : claimedLegacy;
      const legacy = Object.entries(legacySource).sort(([left], [right]) => left.localeCompare(right));
      legacyDays = legacy.slice(-MAX_SHARE_DAYS)
        .filter(([date, count]) => {
          const parsed = new Date(date);
          return count >= 1 && parsed.getTime() >= earliest && parsed.getTime() <= latest
            && parsed.toISOString().slice(0, 10) === date;
        })
        .map(([date, count]) => ({
          date, practice_count: Math.min(MAX_DAILY_COUNT, count), duration_seconds: 0,
        }));
    }
    account.signal.throwIfAborted();
    const device = getPracticeDeviceId();
    let result = await syncCommunityPracticeEvents(
      account.id, device, events.slice(0, MAX_EVENT_BATCH), legacyDays, enabled, account.signal,
    );
    for (let offset = MAX_EVENT_BATCH; result.enabled && offset < events.length; offset += MAX_EVENT_BATCH) {
      account.signal.throwIfAborted();
      result = await syncCommunityPracticeEvents(
        account.id, device, events.slice(offset, offset + MAX_EVENT_BATCH), legacyDays, null, account.signal,
      );
    }
    account.signal.throwIfAborted();
    cachePracticeSharingEnabled(result.enabled);
    return result;
  });
}

async function requirePracticeAccount(): Promise<NonNullable<ReturnType<typeof getPracticeAccount>>> {
  const client = await getCommunityClient();
  const previous = getPracticeAccount();
  const { data, error } = await client.auth.getSession();
  if (error) throw error;
  const id = data.session?.user.id ?? null;
  if (getPracticeAccount() !== previous && getPracticeAccount()?.id !== id) {
    throw new DOMException('社区账号已切换', 'AbortError');
  }
  updatePracticeAccount(id);
  const account = getPracticeAccount();
  if (!account) throw new Error('请先登录社区账号。');
  return account;
}

export async function loadCommunityPracticeSharing(): Promise<CommunityPracticeSharing> {
  return syncPracticeAccount(await requirePracticeAccount(), null);
}

export async function updateCommunityPracticeSharing(enabled: boolean): Promise<CommunityPracticeSharing> {
  const account = await requirePracticeAccount();
  if (enabled) return syncPracticeAccount(account, true);
  account.signal.throwIfAborted();
  const disableRequest = cancelPracticeAccountRequests();
  if (!disableRequest) throw new DOMException('社区账号已退出', 'AbortError');
  const wasEnabled = isPracticeSharingCachedEnabled();
  cachePracticeSharingEnabled(false);
  try {
    return await syncPracticeAccount(disableRequest, false);
  } catch (error) {
    if (!disableRequest.signal.aborted) cachePracticeSharingEnabled(wasEnabled);
    throw error;
  } finally {
    // 关闭公开统计会中止账号请求，但个人同步应立即重新开始，不受公开开关影响。
    void import('./practicePersonal')
      .then(module => module.queuePersonalPracticeSync(0))
      .catch(() => undefined);
  }
}

/** 当前登录账号在起播结束或联网恢复后尝试同步。 */
export function syncSharedPracticeIfEnabled(): Promise<void> {
  const account = getPracticeAccount();
  if (!account || !communityConfigured || !isPracticeSharingCachedEnabled()) return Promise.resolve();
  return syncPracticeAccount(account, null).then(() => undefined, () => undefined);
}
