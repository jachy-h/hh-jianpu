import type { SupabaseClient } from '@supabase/supabase-js';
import { parse } from '@hh-jianpu/core';
import { COMMUNITY_SHORT_ID_PATTERN } from '@hh-jianpu/score-library';
import { COMMUNITY_PAGE_SIZE, COMMUNITY_SOURCE_LIMIT, COMMUNITY_TITLE_LIMIT, communityText } from '../communityScoresConfig';
import { replaceSourceTitle } from './scoreSource';

const url = import.meta.env.VITE_SUPABASE_URL?.trim();
const key = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY?.trim();

export const communityConfigured = Boolean(url && key);
let clientPromise: Promise<SupabaseClient> | undefined;

export async function getCommunityClient(): Promise<SupabaseClient> {
  if (!url || !key) throw new Error(communityText.unavailable);
  clientPromise ??= import('@supabase/supabase-js')
    .then(({ createClient }) => createClient(url, key))
    .catch(error => { clientPromise = undefined; throw error; });
  return clientPromise;
}

export interface CommunityScoreSummary {
  readonly id: string;
  readonly short_id: string;
  readonly title: string;
  readonly version: number;
  readonly updated_at: string;
  readonly nickname?: string | null;
  /** 社区列表用于本地计算难度星；读取接口兼容旧数据时可缺省。 */
  readonly source?: string;
}

export interface CommunityScore extends CommunityScoreSummary {
  readonly source: string;
}

interface PublishTarget {
  readonly id: string;
  readonly version: number;
}

export interface PublishRequest {
  readonly title: string;
  readonly source: string;
  readonly submissionId: string;
  readonly target?: PublishTarget;
}

export type PublishResult =
  | { readonly status: 'missing' }
  | (CommunityScoreSummary & {
    readonly status: 'published' | 'conflict';
    readonly can_overwrite: boolean;
  });

export function communityTitleKey(title: string): string {
  return title.trim().replace(/[A-Z]/g, letter => letter.toLowerCase());
}

type PreparedCommunityScore =
  | { readonly error: string }
  | { readonly title: string; readonly source: string };

export function prepareCommunityScore(source: string, rawTitle: string): PreparedCommunityScore {
  const title = rawTitle.trim();
  if (!title || Array.from(title).length > COMMUNITY_TITLE_LIMIT || /[\p{Cc}\u2028\u2029]/u.test(title)) {
    return { error: communityText.invalidTitle };
  }

  // 发布副本与社区列表使用同一个标题。
  const rewritten = replaceSourceTitle(source, title);
  if (new TextEncoder().encode(rewritten).length > COMMUNITY_SOURCE_LIMIT) {
    return { error: communityText.sourceTooLarge };
  }
  const parsed = parse(rewritten);
  if (!parsed.score || parsed.errors.length || parsed.score.metadata.title !== title) {
    return { error: communityText.invalidScore };
  }
  return { title, source: rewritten };
}

export async function listCommunityScores(cursor?: CommunityScoreSummary, signal?: AbortSignal) {
  const client = await getCommunityClient();
  let query = client.from('community_score_feed')
    .select('id,short_id,title,version,updated_at,nickname,source', cursor ? undefined : { count: 'exact' })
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

const COMMUNITY_UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** 按短码（或兼容旧 UUID）读取社区曲谱；ID 不合法或曲谱不存在时返回 null。 */
export async function getCommunityScore(id: string, signal?: AbortSignal): Promise<CommunityScore | null> {
  const byShortId = COMMUNITY_SHORT_ID_PATTERN.test(id);
  if (!byShortId && !COMMUNITY_UUID_PATTERN.test(id)) return null;
  const client = await getCommunityClient();
  const query = client.from('community_score_feed')
    .select('id,short_id,title,version,updated_at,source,nickname')
    .eq(byShortId ? 'short_id' : 'id', id);
  const { data, error } = await (signal ? query.abortSignal(signal) : query).maybeSingle();
  if (error) throw error;
  return data ?? null;
}

export async function publishCommunityScore(request: PublishRequest): Promise<PublishResult> {
  const client = await getCommunityClient();
  const { data, error } = await client.rpc('publish_community_score', {
    score_title: request.title,
    score_source: request.source,
    submission_id: request.submissionId,
    expected_id: request.target?.id ?? null,
    expected_version: request.target?.version ?? null,
  }).abortSignal(AbortSignal.timeout(15000));
  if (error) throw error;
  return data;
}

export interface CommunityCredentials {
  readonly username: string;
  readonly password: string;
}

export interface CommunityRegistration extends CommunityCredentials {
  readonly invite: string;
}

export async function getCommunityNickname(): Promise<string | null> {
  const client = await getCommunityClient();
  const { data: session, error: sessionError } = await client.auth.getSession();
  if (sessionError) throw sessionError;
  if (!session.session) return null;
  const { data, error } = await client.rpc('get_community_profile');
  if (error) throw error;
  return typeof data === 'string' ? data : null;
}

export async function signInToCommunity({ username, password }: CommunityCredentials): Promise<string> {
  const client = await getCommunityClient();
  const email = `${username.trim().toLowerCase()}@community.hh-jianpu.invalid`;
  const { error } = await client.auth.signInWithPassword({ email, password });
  if (error) throw new Error(communityText.authError);
  const nickname = await getCommunityNickname();
  if (!nickname) throw new Error(communityText.authError);
  return nickname;
}

export async function registerCommunityAccount(values: CommunityRegistration): Promise<string> {
  const client = await getCommunityClient();
  const { error } = await client.functions.invoke('community-register', { body: values });
  if (error) {
    const response: unknown = error.context;
    let failure = communityText.registerError as string;
    if (response instanceof Response) {
      const data: unknown = await response.json().catch(() => null);
      if (data && typeof data === 'object' && 'code' in data) {
        if (data.code === 'invalid_fields') failure = communityText.invalidFields;
        if (data.code === 'invite_unavailable') failure = communityText.inviteUnavailable;
        if (data.code === 'username_taken') failure = communityText.usernameTaken;
      }
    }
    throw new Error(failure);
  }
  return signInToCommunity(values);
}

export async function updateCommunityNickname(value: string): Promise<string> {
  const nickname = value.trim();
  if (!nickname || Array.from(nickname).length > 32 || /[\p{Cc}\u2028\u2029]/u.test(nickname)) {
    throw new Error(communityText.nicknameError);
  }
  const client = await getCommunityClient();
  const { data, error } = await client.rpc('update_community_nickname', { new_nickname: nickname });
  if (error || typeof data !== 'string') throw new Error(communityText.profileError);
  return data;
}
