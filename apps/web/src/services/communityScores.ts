import type { SupabaseClient } from '@supabase/supabase-js';
import { parse } from '@hh-jianpu/core';
import { COMMUNITY_SHORT_ID_PATTERN } from '@hh-jianpu/score-library';
import {
  COMMUNITY_PAGE_SIZE, COMMUNITY_PASSWORD_MIN_LENGTH, COMMUNITY_SOURCE_LIMIT, COMMUNITY_TAG_LENGTH_LIMIT,
  COMMUNITY_TAG_LIMIT, COMMUNITY_TITLE_LIMIT, communityLoginEmail, communityText, isValidCommunityEmail,
  normalizeCommunityEmail,
} from '../communityScoresConfig';
import { communityAvatarText, isCommunityAvatarUrl } from '../communityAvatars';
import { fetchRandomCommunityAvatar } from './communityAvatarApi';
import { scoreSourceHash } from './scoreHash';

const url = import.meta.env.VITE_SUPABASE_URL?.trim();
const key = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY?.trim();

export const communityClientConfig = url && key ? { url, key } : null;
export const communityConfigured = Boolean(communityClientConfig);
let clientPromise: Promise<SupabaseClient> | undefined;

export async function getCommunityClient(): Promise<SupabaseClient> {
  if (!url || !key) throw new Error(communityText.unavailable);
  clientPromise ??= import('@supabase/supabase-js')
    .then(({ createClient }) => createClient(url, key))
    .catch(error => { clientPromise = undefined; throw error; });
  return clientPromise;
}

export interface CommunityScoreParentInfo {
  readonly parent_id?: string | null;
  readonly parent_short_id?: string | null;
  readonly parent_version?: number | null;
  readonly parent_title?: string | null;
}

export interface CommunityScoreSummary extends CommunityScoreParentInfo {
  readonly id: string;
  readonly short_id: string;
  readonly title: string;
  readonly version: number;
  readonly updated_at: string;
  readonly nickname?: string | null;
  /** 社区列表用于本地计算源码摘要；读取接口兼容旧数据时可缺省。 */
  readonly source?: string;
  /** 旧社区数据与未迁移接口可能没有该字段。 */
  readonly tags?: readonly string[] | null;
  /** 完整源码的 SHA-256 内容摘要；旧接口或未迁移数据可缺省。 */
  readonly source_hash?: string | null;
  readonly created_at?: string | null;
}

export interface CommunityScore extends CommunityScoreSummary {
  readonly source: string;
}

const COMMUNITY_TAG_SEARCH_DEFAULT_LIMIT = 8;
const COMMUNITY_TAG_SEARCH_MAX_LIMIT = 20;

function clampTagSearchLimit(maxResults: number): number {
  const limit = Number.isFinite(maxResults) ? Math.trunc(maxResults) : COMMUNITY_TAG_SEARCH_DEFAULT_LIMIT;
  return Math.min(Math.max(limit, 1), COMMUNITY_TAG_SEARCH_MAX_LIMIT);
}

/** 解析社区标签搜索 RPC 返回值，容忍空值与重复标签。 */
export function parseCommunityTagSearchResults(data: unknown, maxResults = COMMUNITY_TAG_SEARCH_DEFAULT_LIMIT): string[] {
  if (!Array.isArray(data)) return [];
  const limit = clampTagSearchLimit(maxResults);
  const tags: string[] = [];
  for (const row of data) {
    const raw = typeof row === 'string'
      ? row
      : row && typeof row === 'object' && 'tag' in row && typeof row.tag === 'string'
        ? row.tag
        : '';
    const tag = raw.trim();
    if (tag && !tags.includes(tag)) tags.push(tag);
    if (tags.length >= limit) break;
  }
  return tags;
}

/** 输入时搜索社区已有标签；仅返回匹配标签文本，按使用次数排序。 */
export async function searchCommunityTags(
  searchQuery: string,
  maxResults = COMMUNITY_TAG_SEARCH_DEFAULT_LIMIT,
  signal?: AbortSignal,
): Promise<string[]> {
  const client = await getCommunityClient();
  const limit = clampTagSearchLimit(maxResults);
  const query = client.rpc('search_community_tags', {
    search_query: searchQuery,
    max_results: limit,
  });
  const { data, error } = await query.abortSignal(signal ?? AbortSignal.timeout(8000));
  if (error) throw error;
  return parseCommunityTagSearchResults(data, limit);
}

export interface PublishRequest {
  readonly title: string;
  readonly source: string;
  readonly tags: readonly string[];
  readonly submissionId: string;
  /** fork 重新发布时携带来源社区曲谱与基于的版本。 */
  readonly parent?: {
    readonly scoreId: string;
    readonly version: number;
  };
}

export interface UpdateCommunityScoreRequest {
  readonly scoreId: string;
  readonly expectedVersion: number;
  readonly title: string;
  readonly source: string;
  readonly tags: readonly string[];
  readonly submissionId: string;
}

export interface CommunityScoreUpdateConflict extends CommunityScoreSummary {
  readonly status: 'conflict';
  readonly current_version: number;
}

export type PublishResult =
  | { readonly status: 'missing' }
  | (CommunityScoreSummary & { readonly status: 'published'; readonly source_hash?: string | null; readonly owned?: boolean })
  | (CommunityScoreSummary & { readonly status: 'duplicate'; readonly source_hash?: string | null; readonly owned?: boolean });

export type UpdateCommunityScoreResult =
  | { readonly status: 'missing' }
  | (CommunityScoreSummary & { readonly status: 'published'; readonly source_hash?: string | null })
  | CommunityScoreUpdateConflict;

export interface CommunityAccountInfo {
  readonly userId: string;
  readonly nickname: string;
  readonly email: string;
}

export function communityTitleKey(title: string): string {
  return title.trim().replace(/[A-Z]/g, letter => letter.toLowerCase());
}

export type CommunityTagsResult =
  | { readonly tags: readonly string[] }
  | { readonly error: string };

/** 解析分享弹窗中的 Tag 输入：逗号或空白分隔、去空、按原顺序去重、最多 5 个。 */
export function parseCommunityTags(input: string): CommunityTagsResult {
  if (/[\p{Cc}\u2028\u2029]/u.test(input)) {
    return { error: communityText.invalidTags };
  }
  const tags: string[] = [];
  for (const part of input.split(/[\s,，]+/u)) {
    const tag = part.trim();
    if (!tag) continue;
    if (Array.from(tag).length > COMMUNITY_TAG_LENGTH_LIMIT) {
      return { error: communityText.invalidTags };
    }
    if (!tags.includes(tag)) tags.push(tag);
  }
  if (tags.length > COMMUNITY_TAG_LIMIT) {
    return { error: communityText.invalidTags };
  }
  return { tags };
}

/** 把社区已有 Tag 回填到输入框，使用中文逗号分隔。 */
export function formatCommunityTagsInput(tags?: readonly string[] | null): string {
  return (tags ?? []).filter(tag => typeof tag === 'string' && tag.trim()).join('，');
}

type PreparedCommunityScore =
  | { readonly error: string }
  | { readonly title: string; readonly source: string };

export function prepareCommunityScore(source: string, rawTitle: string): PreparedCommunityScore {
  const title = rawTitle.trim();
  if (!title || Array.from(title).length > COMMUNITY_TITLE_LIMIT || /[\p{Cc}\u2028\u2029]/u.test(title)) {
    return { error: communityText.invalidTitle };
  }

  // 分享标题作为独立展示名保存；源码保持原文不变，按完整原文去重。
  if (new TextEncoder().encode(source).length > COMMUNITY_SOURCE_LIMIT) {
    return { error: communityText.sourceTooLarge };
  }
  const parsed = parse(source);
  if (!parsed.score || parsed.errors.length) {
    return { error: communityText.invalidScore };
  }
  return { title, source };
}

/** 按更新时间分页读取社区曲谱；传入 tag 时仅返回含该标签的曲谱。 */
export async function listCommunityScores(
  cursor?: CommunityScoreSummary,
  signal?: AbortSignal,
  tag?: string,
) {
  const client = await getCommunityClient();
  const tagFilter = typeof tag === 'string' ? tag.trim() : '';
  let query = client.from('community_score_feed')
    .select('id,short_id,title,version,updated_at,nickname,source,tags,source_hash,created_at,parent_id,parent_short_id,parent_version,parent_title', cursor ? undefined : { count: 'exact' });
  if (tagFilter) query = query.contains('tags', [tagFilter]);
  query = query
    .order('updated_at', { ascending: false })
    .order('id', { ascending: false })
    .limit(COMMUNITY_PAGE_SIZE + 1);
  if (cursor) {
    query = query.or(`updated_at.lt.${cursor.updated_at},and(updated_at.eq.${cursor.updated_at},id.lt.${cursor.id})`);
  }
  const { data, error, count } = await (signal ? query.abortSignal(signal) : query);
  if (error) throw error;
  return {
    items: data.slice(0, COMMUNITY_PAGE_SIZE),
    hasMore: data.length > COMMUNITY_PAGE_SIZE,
    total: typeof count === 'number' ? count : undefined,
  };
}

/** 仅读取社区曲谱总数，不下载曲谱内容；用于列表页标签角标。 */
export async function countCommunityScores(signal?: AbortSignal): Promise<number | undefined> {
  const client = await getCommunityClient();
  const query = client.from('community_score_feed')
    .select('id', { count: 'exact', head: true });
  const { count, error } = await (signal ? query.abortSignal(signal) : query);
  if (error) throw error;
  return typeof count === 'number' ? count : undefined;
}

const COMMUNITY_UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** 按短码（或兼容旧 UUID）读取社区曲谱；ID 不合法或曲谱不存在时返回 null。 */
export async function getCommunityScore(id: string, signal?: AbortSignal): Promise<CommunityScore | null> {
  const byShortId = COMMUNITY_SHORT_ID_PATTERN.test(id);
  if (!byShortId && !COMMUNITY_UUID_PATTERN.test(id)) return null;
  const client = await getCommunityClient();
  const query = client.from('community_score_feed')
    .select('id,short_id,title,version,updated_at,source,nickname,tags,source_hash,created_at,parent_id,parent_short_id,parent_version,parent_title')
    .eq(byShortId ? 'short_id' : 'id', id);
  const { data, error } = await (signal ? query.abortSignal(signal) : query).maybeSingle();
  if (error) throw error;
  return data ?? null;
}

const SOURCE_HASH_PATTERN = /^[0-9a-f]{64}$/;

/** 按完整源码摘要查找社区已有曲谱；旧重复条目按最早创建的一条作为入口。 */
export async function findCommunityScoreBySourceHash(
  sourceHash: string,
  signal?: AbortSignal,
): Promise<CommunityScoreSummary | null> {
  if (!SOURCE_HASH_PATTERN.test(sourceHash)) return null;
  const client = await getCommunityClient();
  const query = client.from('community_score_feed')
    .select('id,short_id,title,version,updated_at,source,nickname,tags,source_hash,created_at,parent_id,parent_short_id,parent_version,parent_title')
    .eq('source_hash', sourceHash)
    .order('created_at', { ascending: true })
    .order('id', { ascending: true })
    .limit(1);
  const timeout = AbortSignal.timeout(10000);
  const abortSignal = signal && typeof AbortSignal.any === 'function'
    ? AbortSignal.any([signal, timeout])
    : signal ?? timeout;
  const { data, error } = await query.abortSignal(abortSignal).maybeSingle();
  if (error) throw error;
  if (!data || typeof data.source !== 'string' || scoreSourceHash(data.source) !== sourceHash) {
    return null;
  }
  return data;
}

export async function publishCommunityScore(request: PublishRequest): Promise<PublishResult> {
  const client = await getCommunityClient();
  const { data, error } = await client.rpc('publish_community_score', {
    score_title: request.title,
    score_source: request.source,
    submission_id: request.submissionId,
    expected_id: null,
    expected_version: null,
    score_tags: [...request.tags],
    parent_id: request.parent?.scoreId ?? null,
    parent_version: request.parent?.version ?? null,
  }).abortSignal(AbortSignal.timeout(15000));
  if (error) throw error;
  return data;
}

/** 发布者按同一社区 ID 更新标题、谱文与标签；版本不匹配返回 conflict。 */
export async function updateCommunityScore(request: UpdateCommunityScoreRequest): Promise<UpdateCommunityScoreResult> {
  if (!COMMUNITY_UUID_PATTERN.test(request.scoreId)) return { status: 'missing' };
  const client = await getCommunityClient();
  const { data, error } = await client.rpc('update_my_community_score', {
    target_id: request.scoreId,
    expected_version: request.expectedVersion,
    score_title: request.title,
    score_source: request.source,
    submission_id: request.submissionId,
    score_tags: [...request.tags],
  }).abortSignal(AbortSignal.timeout(15000));
  if (error) throw error;
  return data;
}

export interface CommunityCredentials {
  readonly identifier: string;
  readonly password: string;
}

export interface CommunityRegistration {
  readonly email: string;
  readonly password: string;
}

export async function getCommunityAccount(): Promise<CommunityAccountInfo | null> {
  const client = await getCommunityClient();
  const { data: session, error: sessionError } = await client.auth.getSession();
  if (sessionError) throw sessionError;
  if (!session.session) return null;
  const { data, error } = await client.rpc('get_community_profile');
  if (error) throw error;
  return {
    userId: session.session.user.id,
    nickname: typeof data === 'string' ? data : '',
    email: session.session.user.email ?? '',
  };
}

export async function getCommunityNickname(): Promise<string | null> {
  const client = await getCommunityClient();
  const { data: session, error: sessionError } = await client.auth.getSession();
  if (sessionError) throw sessionError;
  if (!session.session) return null;
  const profile = await readCommunityAccountProfile(client);
  if (!profile.avatar_url) void ensureCommunityAccountAvatar();
  return profile.nickname;
}

export async function signInToCommunity({ identifier, password }: CommunityCredentials): Promise<string> {
  const trimmedIdentifier = identifier.trim();
  if (!trimmedIdentifier) throw new Error(communityText.authError);
  const client = await getCommunityClient();
  if (trimmedIdentifier.includes('@')) {
    const email = communityLoginEmail(trimmedIdentifier);
    const { error } = await client.auth.signInWithPassword({ email, password });
    if (error) throw new Error(communityText.authError);
  } else {
    const { data, error } = await client.functions.invoke('community-login', {
      body: { username: trimmedIdentifier, password },
    });
    if (error) {
      const response: unknown = error.context;
      if (response instanceof Response) {
        const body: unknown = await response.json().catch(() => null);
        if (body && typeof body === 'object' && 'code' in body && body.code === 'rate_limited') {
          throw new Error(communityText.rateLimited);
        }
      }
      throw new Error(communityText.authError);
    }
    const payload = data && typeof data === 'object' ? data as Record<string, unknown> : null;
    const accessToken = typeof payload?.access_token === 'string' ? payload.access_token : '';
    const refreshToken = typeof payload?.refresh_token === 'string' ? payload.refresh_token : '';
    if (!accessToken || !refreshToken) throw new Error(communityText.authError);
    const { error: sessionError } = await client.auth.setSession({
      access_token: accessToken,
      refresh_token: refreshToken,
    });
    if (sessionError) throw new Error(communityText.authError);
  }
  const profile = await readCommunityAccountProfile(client);
  if (!profile.nickname) throw new Error(communityText.authError);
  if (!profile.avatar_url) void ensureCommunityAccountAvatar();
  return profile.nickname;
}

export async function registerCommunityAccount(values: CommunityRegistration): Promise<string> {
  const email = normalizeCommunityEmail(values.email);
  if (!isValidCommunityEmail(email)) throw new Error(communityText.invalidEmail);
  if (Array.from(values.password).length < COMMUNITY_PASSWORD_MIN_LENGTH) {
    throw new Error(communityText.invalidFields);
  }
  const client = await getCommunityClient();
  const { error } = await client.functions.invoke('community-register', {
    body: { email, password: values.password },
  });
  if (error) {
    const response: unknown = error.context;
    let failure = communityText.registerError as string;
    if (response instanceof Response) {
      const data: unknown = await response.json().catch(() => null);
      if (data && typeof data === 'object' && 'code' in data) {
        if (data.code === 'invalid_fields') failure = communityText.invalidFields;
        if (data.code === 'email_taken') failure = communityText.emailTaken;
        if (data.code === 'rate_limited') failure = communityText.rateLimited;
      }
    }
    throw new Error(failure);
  }
  return signInToCommunity({ identifier: email, password: values.password });
}

const COMMUNITY_NICKNAME_MAX_LENGTH = 32;
const COMMUNITY_NICKNAME_CONTROL_PATTERN = /[\p{Cc}\u2028\u2029]/u;

/** 本地校验社区昵称，返回具体错误文案；通过时返回 null。 */
export function validateCommunityNickname(value: string): string | null {
  const raw = typeof value === 'string' ? value : '';
  if (COMMUNITY_NICKNAME_CONTROL_PATTERN.test(raw)) return communityText.nicknameInvalidChars;
  const nickname = raw.trim();
  if (!nickname) return communityText.nicknameEmpty;
  if (Array.from(nickname).length > COMMUNITY_NICKNAME_MAX_LENGTH) return communityText.nicknameTooLong;
  return null;
}

export async function updateCommunityNickname(value: string): Promise<string> {
  const validationError = validateCommunityNickname(value);
  if (validationError) throw new Error(validationError);
  const nickname = value.trim();
  const client = await getCommunityClient();
  const { data, error } = await client.rpc('update_community_nickname', { new_nickname: nickname })
    .abortSignal(AbortSignal.timeout(15000));
  if (error) {
    if (error.code === '23505') throw new Error(communityText.nicknameTaken);
    if (error.code === '22023') throw new Error(communityText.nicknameError);
    throw new Error(communityText.nicknameSaveError);
  }
  if (typeof data !== 'string' || !data.trim()) throw new Error(communityText.nicknameSaveError);
  return data;
}

export interface CommunityAccountProfile {
  readonly nickname: string;
  readonly avatar_url: string | null;
}

export function parseCommunityAccountProfile(data: unknown): CommunityAccountProfile {
  if (!data || typeof data !== 'object' || Array.isArray(data)) {
    throw new Error(communityText.profileError);
  }
  const record = data as Record<string, unknown>;
  if (typeof record.nickname !== 'string' || !record.nickname.trim()) {
    throw new Error(communityText.profileError);
  }
  const avatarUrl = record.avatar_url;
  if (avatarUrl !== null && avatarUrl !== undefined && !isCommunityAvatarUrl(avatarUrl)) {
    throw new Error(communityText.profileError);
  }
  return {
    nickname: record.nickname,
    avatar_url: isCommunityAvatarUrl(avatarUrl) ? avatarUrl : null,
  };
}

let avatarBackfillPromise: Promise<string | null> | null = null;

/** 为未设置头像的当前账号获取并保存一个随机头像；并发调用共用同一请求，失败时静默回退 null。 */
function ensureCommunityAccountAvatar(): Promise<string | null> {
  if (!avatarBackfillPromise) {
    avatarBackfillPromise = fetchRandomCommunityAvatar()
      .then(url => updateCommunityAvatarUrl(url))
      .catch(() => null)
      .then((url) => {
        avatarBackfillPromise = null;
        return url;
      });
  }
  return avatarBackfillPromise;
}

async function readCommunityAccountProfile(client: SupabaseClient): Promise<CommunityAccountProfile> {
  const { data, error } = await client.rpc('get_community_account_profile')
    .abortSignal(AbortSignal.timeout(15000));
  if (error) throw error;
  return parseCommunityAccountProfile(data);
}

async function withEnsuredCommunityAvatar(
  profile: CommunityAccountProfile,
): Promise<CommunityAccountProfile> {
  if (profile.avatar_url) return profile;
  const avatarUrl = await ensureCommunityAccountAvatar();
  return avatarUrl ? { ...profile, avatar_url: avatarUrl } : profile;
}

export async function getCommunityAccountProfile(): Promise<CommunityAccountProfile> {
  const client = await getCommunityClient();
  return withEnsuredCommunityAvatar(await readCommunityAccountProfile(client));
}

/** 读取当前登录态社区账号资料；未登录时返回 null，不调用头像 RPC。 */
export async function getCommunityAccountProfileIfSignedIn(): Promise<CommunityAccountProfile | null> {
  const client = await getCommunityClient();
  const { data: session, error: sessionError } = await client.auth.getSession();
  if (sessionError) throw sessionError;
  if (!session.session) return null;
  return withEnsuredCommunityAvatar(await readCommunityAccountProfile(client));
}

export async function updateCommunityAvatarUrl(value: string): Promise<string> {
  if (!isCommunityAvatarUrl(value)) throw new Error(communityAvatarText.randomAvatarError);
  const client = await getCommunityClient();
  const { data, error } = await client.rpc('update_community_avatar_url', { new_avatar_url: value })
    .abortSignal(AbortSignal.timeout(15000));
  if (error || !isCommunityAvatarUrl(data)) throw new Error(communityAvatarText.randomAvatarError);
  return data;
}

export interface MyCommunityScoreSummary extends CommunityScoreParentInfo {
  readonly id: string;
  readonly short_id: string;
  readonly title: string;
  readonly version: number;
  readonly updated_at: string;
  readonly tags?: readonly string[] | null;
  /** 完整源码摘要；未回填新迁移前可能缺失。 */
  readonly source_hash?: string;
}

export interface CommunityPracticeDay {
  readonly date: string;
  readonly practice_count: number;
  readonly duration_seconds: number;
}

export interface CommunityPracticeSharing {
  readonly enabled: boolean;
  readonly practice_count: number;
  readonly practice_duration_seconds: number;
  readonly active_days: number;
  readonly last_practiced_at: string | null;
}

export function parseMyCommunityScoreRows(data: unknown): readonly MyCommunityScoreSummary[] {
  if (!Array.isArray(data)) throw new Error(communityText.myScoresError);
  const rows: MyCommunityScoreSummary[] = [];
  for (const item of data as unknown[]) {
    if (!item || typeof item !== 'object') continue;
    const record = item as Record<string, unknown>;
    if (typeof record.id !== 'string' || typeof record.short_id !== 'string'
        || typeof record.title !== 'string' || typeof record.updated_at !== 'string') continue;
    const version = typeof record.version === 'string' ? Number(record.version) : record.version;
    if (typeof version !== 'number' || !Number.isFinite(version)) continue;
    const tags = Array.isArray(record.tags)
      ? record.tags.filter((tag): tag is string => typeof tag === 'string')
      : null;
    const parentVersion = typeof record.parent_version === 'number' && Number.isFinite(record.parent_version)
      ? Math.floor(record.parent_version)
      : null;
    rows.push({
      id: record.id,
      short_id: record.short_id,
      title: record.title,
      version: Math.floor(version),
      updated_at: record.updated_at,
      tags,
      source_hash: typeof record.source_hash === 'string' ? record.source_hash : '',
      parent_id: typeof record.parent_id === 'string' ? record.parent_id : null,
      parent_short_id: typeof record.parent_short_id === 'string' ? record.parent_short_id : null,
      parent_version: parentVersion,
    });
  }
  return rows;
}

function parseSharingCount(value: unknown): number {
  const number = typeof value === 'string' ? Number(value) : value;
  return typeof number === 'number' && Number.isFinite(number) && number > 0 ? Math.floor(number) : 0;
}

export function parseCommunityPracticeSharing(data: unknown): CommunityPracticeSharing {
  if (!data || typeof data !== 'object' || Array.isArray(data)) {
    throw new Error(communityText.sharingError);
  }
  const record = data as Record<string, unknown>;
  if (typeof record.enabled !== 'boolean') throw new Error(communityText.sharingError);
  const last = record.last_practiced_at;
  return {
    enabled: record.enabled,
    practice_count: parseSharingCount(record.practice_count),
    practice_duration_seconds: parseSharingCount(record.practice_duration_seconds),
    active_days: parseSharingCount(record.active_days),
    last_practiced_at: typeof last === 'string' && last ? last : null,
  };
}

/** 读取当前社区账号分享到社区的曲谱列表（不含源码）。 */
export async function listMyCommunityScores(): Promise<readonly MyCommunityScoreSummary[]> {
  const client = await getCommunityClient();
  const { data, error } = await client.rpc('list_my_community_scores').abortSignal(AbortSignal.timeout(15000));
  if (error) throw error;
  return parseMyCommunityScoreRows(data ?? []);
}

/** 删除当前账号自己的社区曲谱；不存在或不属于自己时返回 false。 */
export async function deleteCommunityScore(id: string): Promise<boolean> {
  if (!COMMUNITY_UUID_PATTERN.test(id)) return false;
  const client = await getCommunityClient();
  const { data, error } = await client.rpc('delete_community_score', { target_id: id })
    .abortSignal(AbortSignal.timeout(15000));
  if (error) throw error;
  return data === true;
}

/** 仅更新当前账号自己分享曲谱的标签；曲谱不存在或不属于本人时返回 null。 */
export async function updateCommunityScoreTags(
  scoreId: string,
  tags: readonly string[],
): Promise<readonly string[] | null> {
  if (!COMMUNITY_UUID_PATTERN.test(scoreId)) return null;
  const client = await getCommunityClient();
  const { data, error } = await client.rpc('update_my_community_score_tags', {
    target_id: scoreId,
    new_tags: [...tags],
  }).abortSignal(AbortSignal.timeout(15000));
  if (error) throw error;
  if (data === null) return null;
  if (!Array.isArray(data)) throw new Error(communityText.scoreTagsUpdateError);
  return data
    .filter((tag): tag is string => typeof tag === 'string')
    .map(tag => tag.trim())
    .filter(Boolean);
}

function practiceRequestSignal(signal?: AbortSignal): AbortSignal {
  const timeout = AbortSignal.timeout(15000);
  if (!signal) return timeout;
  if (signal.aborted) return signal;
  if (typeof AbortSignal.any === 'function') return AbortSignal.any([signal, timeout]);
  const controller = new AbortController();
  for (const source of [signal, timeout]) {
    source.addEventListener('abort', () => controller.abort(source.reason), {
      once: true, signal: controller.signal,
    });
  }
  return controller.signal;
}

export async function getCommunityPracticeSharing(signal?: AbortSignal): Promise<CommunityPracticeSharing> {
  const client = await getCommunityClient();
  const { data, error } = await client.rpc('get_community_practice_sharing')
    .abortSignal(practiceRequestSignal(signal));
  if (error) throw error;
  return parseCommunityPracticeSharing(data);
}

export async function setCommunityPracticeSharing(
  enabled: boolean,
  deviceId: string,
  days: readonly CommunityPracticeDay[],
  lastPracticedAt: string | null,
): Promise<CommunityPracticeSharing> {
  const client = await getCommunityClient();
  const { data, error } = await client.rpc('set_community_practice_sharing', {
    share_enabled: enabled,
    p_device_id: deviceId,
    p_last_practiced_at: lastPracticedAt,
    p_days: [...days],
  }).abortSignal(AbortSignal.timeout(15000));
  if (error) throw error;
  return parseCommunityPracticeSharing(data);
}

export async function syncCommunityPracticeStats(
  deviceId: string,
  days: readonly CommunityPracticeDay[],
  lastPracticedAt: string | null,
): Promise<CommunityPracticeSharing> {
  const client = await getCommunityClient();
  const { data, error } = await client.rpc('sync_community_practice_stats', {
    p_device_id: deviceId,
    p_last_practiced_at: lastPracticedAt,
    p_days: [...days],
  }).abortSignal(AbortSignal.timeout(15000));
  if (error) throw error;
  return parseCommunityPracticeSharing(data);
}

export interface CommunityPracticeEvent {
  readonly id: string;
  readonly date: string;
  readonly practiced_at: string;
  readonly duration_seconds: number;
  readonly score_id?: string;
}

export async function syncCommunityPracticeEvents(
  accountId: string,
  deviceId: string,
  events: readonly CommunityPracticeEvent[],
  legacyDays: readonly CommunityPracticeDay[],
  enabled: boolean | null,
  signal: AbortSignal,
): Promise<CommunityPracticeSharing> {
  const client = await getCommunityClient();
  const { data, error } = await client.rpc('sync_community_practice_events', {
    p_account_id: accountId,
    p_device_id: deviceId,
    p_events: events,
    p_legacy_days: legacyDays,
    p_enabled: enabled,
  }).abortSignal(practiceRequestSignal(signal));
  if (error) throw error;
  return parseCommunityPracticeSharing(data);
}

// ============================================================
// 个人练习记录私有同步
// ============================================================

export interface CommunityPersonalPracticeEvent {
  readonly id: string;
  readonly date: string;
  readonly practiced_at: string;
  readonly duration_seconds: number | null;
  readonly revision: number;
}

export interface CommunityPersonalPracticeLegacyDay {
  readonly date: string;
  readonly practice_count: number;
  readonly duration_seconds: number | null;
  readonly revision: number;
}

export interface CommunityPersonalPracticePage {
  readonly events: readonly CommunityPersonalPracticeEvent[];
  readonly legacyDays: readonly CommunityPersonalPracticeLegacyDay[];
  readonly cursor: number;
  readonly hasMore: boolean;
}

export interface CommunityPersonalPracticeSyncResult {
  readonly acceptedIds: readonly string[];
  readonly conflictedIds: readonly string[];
  readonly conflictedCount: number;
}

const PERSONAL_PRACTICE_ID_PATTERN = /^[A-Za-z0-9_-]{1,128}$/;
const PRACTICE_DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

function parsePersonalPracticeDate(value: unknown): string {
  if (typeof value !== 'string' || !PRACTICE_DATE_PATTERN.test(value)) {
    throw new Error(communityText.personalPracticeSyncError);
  }
  const [year, month, day] = value.split('-').map(Number);
  const parsed = new Date(Date.UTC(year, month - 1, day));
  if (parsed.getUTCFullYear() !== year || parsed.getUTCMonth() !== month - 1 || parsed.getUTCDate() !== day) {
    throw new Error(communityText.personalPracticeSyncError);
  }
  return value;
}

function parsePersonalPracticeDuration(value: unknown): number | null {
  if (value === null || value === undefined) return null;
  const parsed = typeof value === 'string' ? Number(value) : value;
  if (typeof parsed !== 'number' || !Number.isFinite(parsed) || !Number.isInteger(parsed)
      || parsed < 0 || parsed > 86_400) {
    throw new Error(communityText.personalPracticeSyncError);
  }
  return parsed;
}

function parseRevision(value: unknown): number {
  const parsed = typeof value === 'string' ? Number(value) : value;
  if (typeof parsed !== 'number' || !Number.isSafeInteger(parsed) || parsed < 0) {
    throw new Error(communityText.personalPracticeSyncError);
  }
  return parsed;
}

export function parseCommunityPersonalPracticeSyncResult(data: unknown): CommunityPersonalPracticeSyncResult {
  if (!data || typeof data !== 'object' || Array.isArray(data)) {
    throw new Error(communityText.personalPracticeSyncError);
  }
  const record = data as Record<string, unknown>;
  if (!Array.isArray(record.accepted_ids) || !Array.isArray(record.conflicted_ids)) {
    throw new Error(communityText.personalPracticeSyncError);
  }
  const acceptedIds: string[] = [];
  for (const item of record.accepted_ids) {
    if (typeof item !== 'string' || !PERSONAL_PRACTICE_ID_PATTERN.test(item)) {
      throw new Error(communityText.personalPracticeSyncError);
    }
    if (!acceptedIds.includes(item)) acceptedIds.push(item);
  }
  const conflictedIds: string[] = [];
  for (const item of record.conflicted_ids) {
    if (typeof item !== 'string' || !PERSONAL_PRACTICE_ID_PATTERN.test(item)) {
      throw new Error(communityText.personalPracticeSyncError);
    }
    if (!conflictedIds.includes(item)) conflictedIds.push(item);
  }
  const conflictedCount = typeof record.conflicted_count === 'number'
    ? record.conflicted_count : conflictedIds.length;
  if (!Number.isSafeInteger(conflictedCount) || conflictedCount < 0) {
    throw new Error(communityText.personalPracticeSyncError);
  }
  return { acceptedIds, conflictedIds, conflictedCount: Math.max(conflictedCount, conflictedIds.length) };
}

export function parseCommunityPersonalPracticePage(data: unknown): CommunityPersonalPracticePage {
  if (!data || typeof data !== 'object' || Array.isArray(data)) {
    throw new Error(communityText.personalPracticeSyncError);
  }
  const record = data as Record<string, unknown>;
  if (!Array.isArray(record.events) || !Array.isArray(record.legacy_days)
      || typeof record.has_more !== 'boolean') {
    throw new Error(communityText.personalPracticeSyncError);
  }
  const events: CommunityPersonalPracticeEvent[] = [];
  for (const item of record.events) {
    if (!item || typeof item !== 'object' || Array.isArray(item)) {
      throw new Error(communityText.personalPracticeSyncError);
    }
    const row = item as Record<string, unknown>;
    if (typeof row.id !== 'string' || !PERSONAL_PRACTICE_ID_PATTERN.test(row.id)
        || typeof row.practiced_at !== 'string' || !Number.isFinite(new Date(row.practiced_at).getTime())) {
      throw new Error(communityText.personalPracticeSyncError);
    }
    events.push({
      id: row.id,
      date: parsePersonalPracticeDate(row.practice_date),
      practiced_at: row.practiced_at,
      duration_seconds: parsePersonalPracticeDuration(row.duration_seconds),
      revision: parseRevision(row.revision),
    });
  }
  const legacyDays: CommunityPersonalPracticeLegacyDay[] = [];
  for (const item of record.legacy_days) {
    if (!item || typeof item !== 'object' || Array.isArray(item)) {
      throw new Error(communityText.personalPracticeSyncError);
    }
    const row = item as Record<string, unknown>;
    const count = typeof row.practice_count === 'string' ? Number(row.practice_count) : row.practice_count;
    if (typeof count !== 'number' || !Number.isSafeInteger(count) || count < 1 || count > 1_000_000) {
      throw new Error(communityText.personalPracticeSyncError);
    }
    legacyDays.push({
      date: parsePersonalPracticeDate(row.practice_date),
      practice_count: count,
      duration_seconds: parsePersonalPracticeDuration(row.duration_seconds),
      revision: parseRevision(row.revision),
    });
  }
  return {
    events,
    legacyDays,
    cursor: parseRevision(record.cursor),
    hasMore: record.has_more,
  };
}

export async function syncCommunityPersonalPractice(
  accountId: string,
  events: readonly Omit<CommunityPersonalPracticeEvent, 'revision'>[],
  legacyDays: readonly Omit<CommunityPersonalPracticeLegacyDay, 'revision'>[],
  signal: AbortSignal,
): Promise<CommunityPersonalPracticeSyncResult> {
  const client = await getCommunityClient();
  const { data, error } = await client.rpc('sync_community_personal_practice', {
    p_account_id: accountId,
    p_events: events,
    p_legacy_days: legacyDays,
  }).abortSignal(practiceRequestSignal(signal));
  if (error) throw error;
  return parseCommunityPersonalPracticeSyncResult(data);
}

export async function getCommunityPersonalPracticePage(
  accountId: string,
  afterRevision: number,
  limit: number,
  signal: AbortSignal,
): Promise<CommunityPersonalPracticePage> {
  const client = await getCommunityClient();
  const { data, error } = await client.rpc('get_community_personal_practice', {
    p_account_id: accountId,
    p_after_revision: afterRevision,
    p_limit: limit,
  }).abortSignal(practiceRequestSignal(signal));
  if (error) throw error;
  return parseCommunityPersonalPracticePage(data);
}
