/**
 * 社区曲谱练习摘要：按社区曲谱同步本设备的练习时间，并批量读取公开摘要。
 *
 * 仅登录社区账号且参与社区统计时上传；公开读取只返回人数、
 * 最多 3 个参与者头像与昵称，以及最近一次练习时间，不返回账号或设备 ID。
 */

import {
  COMMUNITY_SCORE_PRACTICE_AVATAR_LIMIT,
  COMMUNITY_SCORE_PRACTICE_BATCH_LIMIT,
  COMMUNITY_SCORE_PRACTICE_SYNC_LIMIT,
  communityScorePracticeText as copy,
} from '../communityScorePracticeConfig';
import { isCommunityAvatarUrl } from '../communityAvatars';
import { communityConfigured, getCommunityClient } from './communityScores';

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const MAX_NICKNAME_LENGTH = 32;

export interface CommunityScorePracticeEntry {
  readonly score_id: string;
  readonly last_practiced_at: string;
}

export type CommunityScorePracticeParticipantAvatar = string | null;
export type CommunityScorePracticeParticipantNickname = string | null;

export interface CommunityScorePracticeSummary {
  readonly scoreId: string;
  readonly participantCount: number;
  readonly participantAvatars: readonly CommunityScorePracticeParticipantAvatar[];
  readonly participantNicknames: readonly CommunityScorePracticeParticipantNickname[];
  readonly lastPracticedAt: string;
}

function isValidUuid(value: unknown): value is string {
  return typeof value === 'string' && UUID_PATTERN.test(value);
}

function parsePositiveInteger(value: unknown): number | null {
  if (typeof value === 'number') {
    return Number.isSafeInteger(value) && value > 0 ? value : null;
  }
  if (typeof value === 'string' && /^\d+$/.test(value)) {
    const parsed = Number(value);
    return Number.isSafeInteger(parsed) && parsed > 0 ? parsed : null;
  }
  return null;
}

function parseAvatars(value: unknown): readonly CommunityScorePracticeParticipantAvatar[] {
  if (value === undefined || value === null) return [];
  if (!Array.isArray(value)) throw new Error(copy.invalidData);
  const avatars: CommunityScorePracticeParticipantAvatar[] = [];
  for (const item of value.slice(0, COMMUNITY_SCORE_PRACTICE_AVATAR_LIMIT)) {
    if (item === null || item === undefined) {
      avatars.push(null);
      continue;
    }
    if (!isCommunityAvatarUrl(item)) throw new Error(copy.invalidData);
    avatars.push(item);
  }
  return avatars;
}

function parseNicknames(value: unknown): readonly CommunityScorePracticeParticipantNickname[] {
  if (value === undefined || value === null) return [];
  if (!Array.isArray(value)) throw new Error(copy.invalidData);
  const nicknames: CommunityScorePracticeParticipantNickname[] = [];
  for (const item of value.slice(0, COMMUNITY_SCORE_PRACTICE_AVATAR_LIMIT)) {
    if (item === null || item === undefined) {
      nicknames.push(null);
      continue;
    }
    if (typeof item !== 'string') throw new Error(copy.invalidData);
    const nickname = item.trim();
    if (!nickname) {
      nicknames.push(null);
      continue;
    }
    if (Array.from(nickname).length > MAX_NICKNAME_LENGTH || /[\p{Cc}\u2028\u2029]/u.test(nickname)) {
      throw new Error(copy.invalidData);
    }
    nicknames.push(nickname);
  }
  return nicknames;
}

/** 校验公开摘要 RPC 返回值；异常格式、重复曲谱或超过 3 个的展示资料会被拒绝/截断。 */
export function parseCommunityScorePracticeSummaries(data: unknown): readonly CommunityScorePracticeSummary[] {
  if (!Array.isArray(data)) throw new Error(copy.invalidData);
  const seen = new Set<string>();
  const summaries: CommunityScorePracticeSummary[] = [];
  for (const item of data) {
    if (!item || typeof item !== 'object' || Array.isArray(item)) throw new Error(copy.invalidData);
    const record = item as Record<string, unknown>;
    if (!isValidUuid(record.score_id)) throw new Error(copy.invalidData);
    const scoreId = record.score_id.toLowerCase();
    if (seen.has(scoreId)) throw new Error(copy.invalidData);
    const participantCount = parsePositiveInteger(record.participant_count);
    if (participantCount === null) throw new Error(copy.invalidData);
    const participantAvatars = parseAvatars(record.participant_avatars);
    const participantNicknames = parseNicknames(record.participant_nicknames);
    if (participantAvatars.length !== participantNicknames.length) {
      throw new Error(copy.invalidData);
    }
    const lastPracticedAt = record.last_practiced_at;
    if (typeof lastPracticedAt !== 'string' || !Number.isFinite(new Date(lastPracticedAt).getTime())) {
      throw new Error(copy.invalidData);
    }
    seen.add(scoreId);
    summaries.push({
      scoreId,
      participantCount,
      participantAvatars,
      participantNicknames,
      lastPracticedAt,
    });
  }
  return summaries;
}

function combineAbortSignals(signal: AbortSignal | undefined, timeoutMs: number): AbortSignal {
  const timeout = AbortSignal.timeout(timeoutMs);
  if (!signal) return timeout;
  if (typeof AbortSignal.any === 'function') return AbortSignal.any([signal, timeout]);
  return signal;
}

/** 批量读取公开的社区曲谱练习摘要；空列表不发请求。 */
export async function getCommunityScorePracticeSummaries(
  scoreIds: readonly string[],
  signal?: AbortSignal,
): Promise<readonly CommunityScorePracticeSummary[]> {
  const unique: string[] = [];
  for (const id of scoreIds) {
    if (!isValidUuid(id)) throw new Error(copy.invalidData);
    const normalized = id.toLowerCase();
    if (!unique.includes(normalized)) unique.push(normalized);
  }
  if (unique.length === 0) return [];
  if (unique.length > COMMUNITY_SCORE_PRACTICE_BATCH_LIMIT) throw new Error(copy.invalidData);
  if (!communityConfigured) throw new Error(copy.loadError);
  const client = await getCommunityClient();
  const { data, error } = await client.rpc('get_community_score_practice_summaries', {
    p_score_ids: unique,
  }).abortSignal(combineAbortSignals(signal, 15000));
  if (error) throw error;
  return parseCommunityScorePracticeSummaries(data ?? []);
}

/** 同步本设备练习过的社区曲谱最近时间；空数组会清空该设备已同步的按曲谱记录。 */
export async function syncCommunityScorePractices(
  deviceId: string,
  entries: readonly CommunityScorePracticeEntry[],
): Promise<void> {
  if (!isValidUuid(deviceId)) throw new Error(copy.invalidPracticeEntry);
  if (entries.length > COMMUNITY_SCORE_PRACTICE_SYNC_LIMIT) throw new Error(copy.invalidPracticeEntry);
  const seen = new Set<string>();
  const payload: CommunityScorePracticeEntry[] = [];
  for (const entry of entries) {
    if (!isValidUuid(entry.score_id)) throw new Error(copy.invalidPracticeEntry);
    const scoreId = entry.score_id.toLowerCase();
    if (seen.has(scoreId)) throw new Error(copy.invalidPracticeEntry);
    if (!Number.isFinite(new Date(entry.last_practiced_at).getTime())) {
      throw new Error(copy.invalidPracticeEntry);
    }
    seen.add(scoreId);
    payload.push({ score_id: scoreId, last_practiced_at: entry.last_practiced_at });
  }
  if (!communityConfigured) return;
  const client = await getCommunityClient();
  const { error } = await client.rpc('sync_community_practice_scores', {
    p_device_id: deviceId,
    p_scores: payload,
  }).abortSignal(AbortSignal.timeout(15000));
  if (error) throw error;
}
