import type { MyScore } from './myScores/scoreFiles';
import { scoreSourceHash } from './scoreHash';

export type CommunityScoreRole = 'owner' | 'subscriber' | 'fork';

export interface CommunityScoreParentLink {
  readonly scoreId: string;
  readonly shortId?: string;
  readonly version: number;
}

/** 本地曲谱与社区曲谱的持久关联；旧记录可以完全没有该字段。 */
export interface ScoreCommunityLink {
  /** 当前关联的社区曲谱；fork 未再发布时指向被衍生的原社区曲谱。 */
  readonly scoreId: string;
  readonly shortId?: string;
  /** 最近一次同步或发布到的社区版本。 */
  readonly version: number;
  /** 该社区版本对应完整源码的 SHA-256。 */
  readonly sourceHash: string;
  readonly role: CommunityScoreRole;
  /** owner 最近发布/更新时的标题与标签快照，用于本地改动检测与回填。 */
  readonly syncedTitle?: string;
  readonly syncedTags?: readonly string[];
  /** fork 再发布成功后记录的新社区曲谱来源（服务端 parent）。 */
  readonly parent?: CommunityScoreParentLink;
}

const COMMUNITY_UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const COMMUNITY_SHORT_ID_PATTERN = /^c_[0-9a-z]{12,}$/;
const SOURCE_HASH_PATTERN = /^[0-9a-f]{64}$/;

function isPositiveInteger(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value >= 1 && Math.floor(value) === value;
}

function isNonEmptyString(value: unknown): value is string {
  return typeof value === 'string' && value.trim().length > 0;
}

function normalizeParent(value: unknown): CommunityScoreParentLink | undefined {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return undefined;
  const record = value as Record<string, unknown>;
  if (typeof record.scoreId !== 'string' || !COMMUNITY_UUID_PATTERN.test(record.scoreId)) return undefined;
  if (!isPositiveInteger(record.version)) return undefined;
  if (record.shortId !== undefined && record.shortId !== null
      && (typeof record.shortId !== 'string' || !COMMUNITY_SHORT_ID_PATTERN.test(record.shortId))) {
    return undefined;
  }
  return {
    scoreId: record.scoreId,
    ...(typeof record.shortId === 'string' && record.shortId ? { shortId: record.shortId } : {}),
    version: record.version,
  };
}

/** 解析并校验本地曲谱的社区关联；非法字段整体忽略，避免损坏旧数据。 */
export function normalizeScoreCommunityLink(value: unknown): ScoreCommunityLink | undefined {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return undefined;
  const record = value as Record<string, unknown>;
  if (typeof record.scoreId !== 'string' || !COMMUNITY_UUID_PATTERN.test(record.scoreId)) return undefined;
  if (!isPositiveInteger(record.version) || typeof record.sourceHash !== 'string'
      || !SOURCE_HASH_PATTERN.test(record.sourceHash)) return undefined;
  if (record.role !== 'owner' && record.role !== 'subscriber' && record.role !== 'fork') return undefined;
  if (record.shortId !== undefined && record.shortId !== null
      && (typeof record.shortId !== 'string' || !COMMUNITY_SHORT_ID_PATTERN.test(record.shortId))) {
    return undefined;
  }
  const syncedTitle = typeof record.syncedTitle === 'string' && record.syncedTitle.trim()
    ? record.syncedTitle : undefined;
  const syncedTags = Array.isArray(record.syncedTags)
    ? record.syncedTags
      .filter((tag): tag is string => typeof tag === 'string' && tag.trim().length > 0)
      .map(tag => tag.trim())
      .slice(0, 5)
    : undefined;
  const parent = normalizeParent(record.parent);
  return {
    scoreId: record.scoreId,
    ...(typeof record.shortId === 'string' && record.shortId ? { shortId: record.shortId } : {}),
    version: record.version,
    sourceHash: record.sourceHash,
    role: record.role,
    ...(syncedTitle ? { syncedTitle } : {}),
    ...(syncedTags ? { syncedTags } : {}),
    ...(parent ? { parent } : {}),
  };
}

/** 订阅副本在确认修改前保持只读。 */
export function isCommunitySubscriberLocked(score: MyScore | null | undefined): boolean {
  return score?.community?.role === 'subscriber';
}

/** 当前本地内容是否相对 owner 最近发布快照有改动（源码或分享标题）。 */
export function hasLocalCommunityChanges(score: MyScore | null | undefined): boolean {
  const link = score?.community;
  if (!score || !link || link.role !== 'owner') return false;
  if (scoreSourceHash(score.source) !== link.sourceHash) return true;
  return link.syncedTitle !== undefined && score.title !== link.syncedTitle;
}

export function isCommunityParentLink(value: unknown): value is CommunityScoreParentLink {
  return normalizeParent(value) !== undefined;
}

/** 把本地关联序列化前统一整理，保证只写入合法字段。 */
export function serializeScoreCommunityLink(link: ScoreCommunityLink | undefined): ScoreCommunityLink | undefined {
  return normalizeScoreCommunityLink(link);
}

/** 当前源码是否符合绑定到社区曲谱练习统计（fork 修改版不参与原社区曲谱统计）。 */
export function communityPracticeLinkForScore(score: MyScore): ScoreCommunityLink | null {
  const link = score.community;
  if (!link || link.role === 'fork') return null;
  return scoreSourceHash(score.source) === link.sourceHash ? link : null;
}

export function isCommunityScoreId(value: string): boolean {
  return COMMUNITY_UUID_PATTERN.test(value);
}

export function isCommunitySourceHash(value: string): boolean {
  return SOURCE_HASH_PATTERN.test(value);
}

export function isNonEmptyCommunityString(value: unknown): value is string {
  return isNonEmptyString(value);
}
