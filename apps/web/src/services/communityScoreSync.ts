import {
  communityConfigured,
  getCommunityScore,
  type CommunityScore,
  type CommunityScoreSummary,
} from './communityScores';
import {
  communityPracticeLinkForScore,
  normalizeScoreCommunityLink,
  type ScoreCommunityLink,
} from './communityScoreLink';
import { scoreSourceHash } from './scoreHash';
import {
  applyCommunityUpdate,
  createMyScore,
  findMyScore,
  findMyScoreByCommunityId,
  findMyScoreBySourceHash,
  findUnlinkedMyScoreBySourceHash,
  forkCommunityScore,
  setScoreCommunityLink,
  type MyScore,
} from './myScores';

export type CommunityRefreshResult =
  | { readonly status: 'updated'; readonly score: MyScore; readonly entry: CommunityScore }
  | { readonly status: 'unchanged'; readonly score: MyScore }
  | { readonly status: 'forked'; readonly score: MyScore }
  | { readonly status: 'removed'; readonly score: MyScore }
  | { readonly status: 'skipped' };

export interface ResolvedCommunityOpen {
  readonly localId: string;
  readonly created: boolean;
  readonly bound: boolean;
}

export function parentLinkFromSummary(entry: CommunityScoreSummary): ScoreCommunityLink['parent'] {
  if (!entry.parent_id || !entry.parent_version) return undefined;
  return {
    scoreId: entry.parent_id,
    ...(entry.parent_short_id ? { shortId: entry.parent_short_id } : {}),
    version: entry.parent_version,
  };
}

function linkFromEntry(entry: CommunityScore, role: 'subscriber'): ScoreCommunityLink | undefined {
  const parent = parentLinkFromSummary(entry);
  return normalizeScoreCommunityLink({
    scoreId: entry.id,
    shortId: entry.short_id,
    version: entry.version,
    sourceHash: scoreSourceHash(entry.source),
    role,
    syncedTitle: entry.title,
    ...(entry.tags ? { syncedTags: entry.tags } : {}),
    ...(parent ? { parent } : {}),
  });
}

/** 从社区曲谱读取结果或发布/更新返回值生成 owner 关联。 */
export function ownerLinkFromCommunityResult(
  result: CommunityScoreSummary & { readonly source_hash?: string | null },
  source: string,
): ScoreCommunityLink | undefined {
  const computedHash = scoreSourceHash(source);
  const sourceHash = typeof result.source_hash === 'string' && /^[0-9a-f]{64}$/.test(result.source_hash)
    ? result.source_hash : computedHash;
  if (sourceHash !== computedHash) return undefined;
  const parent = result.parent_id && result.parent_version
    ? {
      scoreId: result.parent_id,
      ...(result.parent_short_id ? { shortId: result.parent_short_id } : {}),
      version: result.parent_version,
    }
    : undefined;
  return normalizeScoreCommunityLink({
    scoreId: result.id,
    shortId: result.short_id,
    version: result.version,
    sourceHash,
    role: 'owner',
    syncedTitle: result.title,
    ...(result.tags ? { syncedTags: result.tags } : {}),
    ...(parent ? { parent } : {}),
  });
}

/**
 * 打开社区曲谱路由时解析本地副本：
 * 1. 已有绑定该社区 ID 的本地谱直接复用；
 * 2. 没有绑定时优先把未关联且源码一致的本地谱绑定为订阅副本；
 * 3. 仍没有则创建带本地 ID 的订阅副本。
 */
export function resolveCommunityScoreOpen(entry: CommunityScore): ResolvedCommunityOpen {
  const linked = findMyScoreByCommunityId(entry.id);
  if (linked) return { localId: linked.id, created: false, bound: false };

  const entryHash = scoreSourceHash(entry.source);
  const unlinked = findUnlinkedMyScoreBySourceHash(entryHash);
  if (unlinked) {
    const link = linkFromEntry(entry, 'subscriber');
    if (link) setScoreCommunityLink(unlinked.id, link);
    return { localId: unlinked.id, created: false, bound: Boolean(link) };
  }

  // 已关联其他社区曲谱的同源码本地谱不被抢占，直接打开原本地谱。
  const otherLinked = findMyScoreBySourceHash(entryHash);
  if (otherLinked) return { localId: otherLinked.id, created: false, bound: false };

  const created = createMyScore(entry.source, entry.title);
  const link = linkFromEntry(entry, 'subscriber');
  if (link) setScoreCommunityLink(created.id, link);
  return { localId: created.id, created: true, bound: Boolean(link) };
}

/**
 * 检查并自动更新本地订阅副本。
 * 仅 subscriber 且本地内容未被改动时替换；否则转为 fork 保护本地内容或跳过。
 */
export async function refreshCommunityLinkedScore(
  localId: string,
  options?: { readonly entry?: CommunityScore; readonly signal?: AbortSignal },
): Promise<CommunityRefreshResult> {
  const score = findMyScore(localId);
  const link = score?.community;
  if (!score || !link) return { status: 'skipped' };
  if (link.role !== 'subscriber') return { status: 'skipped' };
  if (scoreSourceHash(score.source) !== link.sourceHash) {
    const forked = forkCommunityScore(localId);
    return forked ? { status: 'forked', score: forked } : { status: 'skipped' };
  }
  let entry = options?.entry;
  if (!entry) {
    if (!communityConfigured) return { status: 'skipped' };
    entry = await getCommunityScore(link.scoreId, options?.signal) ?? undefined;
    if (!entry) return { status: 'removed', score };
  }
  const remoteHash = scoreSourceHash(entry.source);
  if (entry.version < link.version) return { status: 'unchanged', score };
  if (entry.version === link.version && remoteHash === link.sourceHash && entry.title === score.title) {
    return { status: 'unchanged', score };
  }
  const parent = parentLinkFromSummary(entry);
  const updated = applyCommunityUpdate(localId, {
    title: entry.title,
    source: entry.source,
    version: entry.version,
    sourceHash: remoteHash,
    shortId: entry.short_id,
    ...(entry.tags ? { tags: entry.tags } : {}),
    ...(parent ? { parent } : {}),
  });
  if (!updated) return { status: 'skipped' };
  return { status: 'updated', score: updated, entry };
}

/** 本地谱当前是否可作为社区曲谱练习来源。 */
export function practiceBindingForLocalScore(score: MyScore): { readonly id: string; readonly sourceHash: string } | null {
  const link = communityPracticeLinkForScore(score);
  if (!link) return null;
  return { id: link.scoreId, sourceHash: link.sourceHash };
}

/** 读取本地谱社区关联状态（供路由与界面复用）。 */
export function readScoreCommunityLink(score: MyScore | null | undefined): ScoreCommunityLink | null {
  return score?.community ?? null;
}
