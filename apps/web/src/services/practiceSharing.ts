/**
 * 练习数据分享：本地每日汇总、匿名设备 ID 与跨设备同步。
 *
 * 只上传按本地日期汇总的练习次数/时长，不读取录音，也不上传曲谱内容。
 * 同一账号下每台设备只替换自己的每日行，账号聚合由 Supabase RPC 完成。
 */

import {
  communityConfigured,
  getCommunityPracticeSharing,
  setCommunityPracticeSharing,
  syncCommunityPracticeStats,
  type CommunityPracticeDay,
  type CommunityPracticeSharing,
} from './communityScores';
import {
  syncCommunityScorePractices,
  type CommunityScorePracticeEntry,
} from './communityScorePractice';
import { COMMUNITY_SCORE_PRACTICE_SYNC_LIMIT } from '../communityScorePracticeConfig';
import { toPracticeDateKey } from './practiceDate';
import { loadPracticeLog } from './practiceLog';
import { loadPracticeSessions } from './practiceSessions';

export const PRACTICE_DEVICE_ID_KEY = 'hh-jianpu-practice-device-id';
export const PRACTICE_SHARE_ENABLED_CACHE_KEY = 'hh-jianpu-practice-share-enabled';
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const MAX_SHARE_DAYS = 3660;
const MAX_DAILY_COUNT = 1_000_000;
const MAX_DAILY_DURATION_SECONDS = 86_400;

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

/** 汇总当前浏览器保留的练习记录：每日次数沿用练习日志，每日时长与按曲谱时间来自会话。 */
export function summarizeLocalPracticeSharing(): LocalPracticeSharingSummary {
  const counts = loadPracticeLog();
  const snapshot = loadPracticeSessions();
  const durations: Record<string, number> = {};
  const scorePracticeAt: Record<string, number> = {};
  let lastPracticedAt = 0;

  for (const session of snapshot.sessions) {
    const dateKey = toPracticeDateKey(new Date(session.at));
    const duration = typeof session.durationSec === 'number' && Number.isFinite(session.durationSec) && session.durationSec > 0
      ? session.durationSec : 0;
    durations[dateKey] = (durations[dateKey] ?? 0) + duration;
    if (session.at > lastPracticedAt) lastPracticedAt = session.at;
    if (session.communityScoreId && (!scorePracticeAt[session.communityScoreId] || session.at > scorePracticeAt[session.communityScoreId])) {
      scorePracticeAt[session.communityScoreId] = session.at;
    }
  }
  for (const baseline of Object.values(snapshot.baselines)) {
    if (baseline.lastPracticedAt > lastPracticedAt) lastPracticedAt = baseline.lastPracticedAt;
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

/** 读取账号分享状态；若已开启，顺便把本设备的每日汇总与按曲谱记录同步进账号聚合。 */
export async function loadCommunityPracticeSharing(): Promise<CommunityPracticeSharing> {
  const sharing = await getCommunityPracticeSharing();
  if (!sharing.enabled) {
    cachePracticeSharingEnabled(false);
    return sharing;
  }
  const summary = summarizeLocalPracticeSharing();
  const synced = await syncCommunityPracticeStats(
    getPracticeDeviceId(), summary.days, summary.last_practiced_at,
  );
  cachePracticeSharingEnabled(synced.enabled);
  if (synced.enabled) {
    await syncCommunityScorePractices(getPracticeDeviceId(), summary.scores).catch(() => undefined);
  }
  return synced;
}

/** 开启或关闭账号级练习数据分享；关闭时服务端会删除该账号所有设备数据。 */
export async function updateCommunityPracticeSharing(enabled: boolean): Promise<CommunityPracticeSharing> {
  const summary = summarizeLocalPracticeSharing();
  const result = enabled
    ? await setCommunityPracticeSharing(true, getPracticeDeviceId(), summary.days, summary.last_practiced_at)
    : await setCommunityPracticeSharing(false, getPracticeDeviceId(), [], null);
  cachePracticeSharingEnabled(result.enabled);
  if (result.enabled) {
    await syncCommunityScorePractices(getPracticeDeviceId(), summary.scores).catch(() => undefined);
  }
  return result;
}

let syncChain: Promise<void> = Promise.resolve();

/**
 * 练习结束后尝试同步本设备每日汇总与按曲谱记录。
 *
 * 只有本地缓存为已开启且社区服务已配置时才发请求；服务端在分享已关闭时不会写入。
 */
export function syncSharedPracticeIfEnabled(): Promise<void> {
  if (!isPracticeSharingCachedEnabled() || !communityConfigured) return Promise.resolve();
  const run = async () => {
    if (!isPracticeSharingCachedEnabled() || !communityConfigured) return;
    const summary = summarizeLocalPracticeSharing();
    const result = await syncCommunityPracticeStats(
      getPracticeDeviceId(), summary.days, summary.last_practiced_at,
    );
    cachePracticeSharingEnabled(result.enabled);
    if (result.enabled) {
      await syncCommunityScorePractices(getPracticeDeviceId(), summary.scores);
    }
  };
  syncChain = syncChain.then(run, run).catch(() => undefined);
  return syncChain;
}
