/**
 * 「我的谱子」云同步 RPC 封装与返回值解析。
 *
 * 云端只存每个社区账号的私有曲谱，读取 / 推送均通过 authenticated RPC 完成。
 */
import { getCommunityClient } from './communityScores';
import {
  CLOUD_SCORE_COMMUNITY_LIMIT,
  CLOUD_SCORE_SOURCE_LIMIT,
  CLOUD_SCORE_TITLE_LIMIT,
} from '../cloudScoresConfig';

export interface CloudScoreRow {
  readonly id: string;
  readonly title: string;
  readonly sourceHash: string;
  readonly source: string | null;
  readonly community: unknown;
  readonly createdAt: number;
  readonly updatedAt: number;
  readonly revision: number;
  readonly serverUpdatedAt: string | null;
}

export type CloudScoreTombstoneKind = 'deleted' | 'released';

export interface CloudScoreTombstone {
  readonly id: string;
  readonly kind: CloudScoreTombstoneKind;
  readonly revision: number;
  readonly createdAt: string | null;
}

export interface CloudScoreSnapshot {
  readonly limit: number;
  readonly defaultLimit: number;
  readonly used: number;
  readonly overLimit: boolean;
  readonly scores: readonly CloudScoreRow[];
  readonly tombstones: readonly CloudScoreTombstone[];
}

export interface CloudScoreUpsertChange {
  readonly op: 'upsert';
  readonly id: string;
  readonly title: string;
  readonly source: string;
  readonly community: unknown;
  readonly created_at: number;
  readonly updated_at: number;
  readonly base_revision: number;
}

export interface CloudScoreDeleteChange {
  readonly op: 'delete' | 'release';
  readonly id: string;
  readonly base_revision: number;
}

export type CloudScoreChange = CloudScoreUpsertChange | CloudScoreDeleteChange;

export type CloudScorePushStatus =
  | 'applied'
  | 'unchanged'
  | 'conflict'
  | 'quota_exceeded'
  | 'invalid';

export interface CloudScorePushResult {
  readonly id: string | null;
  readonly op: string | null;
  readonly status: CloudScorePushStatus;
  readonly revision: number | null;
  readonly serverUpdatedAt: string | null;
  readonly row: CloudScoreRow | null;
  readonly tombstone: CloudScoreTombstoneKind | null;
  readonly reason: string | null;
}

export interface CloudScorePushResponse {
  readonly limit: number;
  readonly defaultLimit: number;
  readonly used: number;
  readonly overLimit: boolean;
  readonly results: readonly CloudScorePushResult[];
}

const SCORE_ID_PATTERN = /^[A-Za-z0-9_-]{1,128}$/;
const SOURCE_HASH_PATTERN = /^[0-9a-f]{64}$/;

function asRecord(value: unknown): Record<string, unknown> | null {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? value as Record<string, unknown>
    : null;
}

function positiveInteger(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0 && Math.floor(value) === value
    ? value
    : null;
}

function readLimit(value: unknown): number {
  const parsed = positiveInteger(value);
  if (parsed === null) throw new Error('invalid cloud score snapshot');
  return parsed;
}

function parseRow(value: unknown): CloudScoreRow | null {
  const record = asRecord(value);
  if (!record) return null;
  if (typeof record.id !== 'string' || !SCORE_ID_PATTERN.test(record.id)) return null;
  if (typeof record.title !== 'string') return null;
  if (typeof record.source_hash !== 'string' || !SOURCE_HASH_PATTERN.test(record.source_hash)) return null;
  const source = record.source === null || record.source === undefined
    ? null
    : typeof record.source === 'string' ? record.source : null;
  if (record.source !== null && record.source !== undefined && typeof record.source !== 'string') return null;
  const createdAt = positiveInteger(record.created_at);
  const updatedAt = positiveInteger(record.updated_at);
  const revision = positiveInteger(record.revision);
  if (createdAt === null || updatedAt === null || revision === null || revision < 1) return null;
  return {
    id: record.id,
    title: record.title,
    sourceHash: record.source_hash,
    source,
    community: record.community ?? null,
    createdAt,
    updatedAt,
    revision,
    serverUpdatedAt: typeof record.server_updated_at === 'string' ? record.server_updated_at : null,
  };
}

function parseTombstone(value: unknown): CloudScoreTombstone | null {
  const record = asRecord(value);
  if (!record) return null;
  if (typeof record.id !== 'string' || !SCORE_ID_PATTERN.test(record.id)) return null;
  if (record.kind !== 'deleted' && record.kind !== 'released') return null;
  const revision = positiveInteger(record.revision);
  if (revision === null || revision < 1) return null;
  return {
    id: record.id,
    kind: record.kind,
    revision,
    createdAt: typeof record.created_at === 'string' ? record.created_at : null,
  };
}

export function parseCloudScoreSnapshot(data: unknown): CloudScoreSnapshot {
  const record = asRecord(data);
  if (!record) throw new Error('invalid cloud score snapshot');
  const limit = readLimit(record.limit);
  const defaultLimit = readLimit(record.default_limit);
  const used = readLimit(record.used);
  if (!Array.isArray(record.scores) || !Array.isArray(record.tombstones)) {
    throw new Error('invalid cloud score snapshot');
  }
  const scores: CloudScoreRow[] = [];
  for (const raw of record.scores) {
    const row = parseRow(raw);
    if (!row) throw new Error('invalid cloud score row');
    scores.push(row);
  }
  const tombstones: CloudScoreTombstone[] = [];
  for (const raw of record.tombstones) {
    const tombstone = parseTombstone(raw);
    if (!tombstone) throw new Error('invalid cloud score tombstone');
    tombstones.push(tombstone);
  }
  return {
    limit,
    defaultLimit,
    used,
    overLimit: record.over_limit === true,
    scores,
    tombstones,
  };
}

const PUSH_STATUSES: readonly CloudScorePushStatus[] = [
  'applied', 'unchanged', 'conflict', 'quota_exceeded', 'invalid',
];

export function parseCloudScorePushResponse(data: unknown): CloudScorePushResponse {
  const record = asRecord(data);
  if (!record || !Array.isArray(record.results)) throw new Error('invalid cloud score push response');
  const results: CloudScorePushResult[] = [];
  for (const raw of record.results) {
    const item = asRecord(raw);
    if (!item) throw new Error('invalid cloud score push result');
    const status = item.status;
    if (typeof status !== 'string' || !(PUSH_STATUSES as readonly string[]).includes(status)) {
      throw new Error('invalid cloud score push status');
    }
    const revision = item.revision === null || item.revision === undefined
      ? null : positiveInteger(item.revision);
    const row = item.row === null || item.row === undefined ? null : parseRow(item.row);
    const tombstone = item.tombstone === 'deleted' || item.tombstone === 'released'
      ? item.tombstone : null;
    results.push({
      id: typeof item.id === 'string' ? item.id : null,
      op: typeof item.op === 'string' ? item.op : null,
      status: status as CloudScorePushStatus,
      revision,
      serverUpdatedAt: typeof item.server_updated_at === 'string' ? item.server_updated_at : null,
      row,
      tombstone,
      reason: typeof item.reason === 'string' ? item.reason : null,
    });
  }
  return {
    limit: readLimit(record.limit),
    defaultLimit: readLimit(record.default_limit),
    used: readLimit(record.used),
    overLimit: record.over_limit === true,
    results,
  };
}

function requestSignal(signal: AbortSignal | undefined, timeoutMs = 15000): AbortSignal {
  const timeout = AbortSignal.timeout(timeoutMs);
  if (!signal) return timeout;
  if (typeof AbortSignal.any === 'function') return AbortSignal.any([signal, timeout]);
  return signal;
}

export async function fetchCloudScoreSnapshot(
  knownHashes: Readonly<Record<string, string>>,
  signal?: AbortSignal,
): Promise<CloudScoreSnapshot> {
  const client = await getCommunityClient();
  const { data, error } = await client.rpc('get_community_personal_scores', {
    p_known_hashes: knownHashes,
  }).abortSignal(requestSignal(signal));
  if (error) throw error;
  return parseCloudScoreSnapshot(data);
}

export async function pushCloudScoreChanges(
  changes: readonly CloudScoreChange[],
  signal?: AbortSignal,
): Promise<CloudScorePushResponse> {
  const client = await getCommunityClient();
  const { data, error } = await client.rpc('push_community_personal_scores', {
    p_changes: changes,
  }).abortSignal(requestSignal(signal, 20000));
  if (error) throw error;
  return parseCloudScorePushResponse(data);
}

/** 本地校验与云端一致的字段限制，返回错误原因键（用于界面说明）。 */
export function validateCloudScoreFields(input: {
  readonly id: string;
  readonly title: string;
  readonly source: string;
  readonly community: unknown;
  readonly createdAt: number;
  readonly updatedAt: number;
}): string | null {
  if (!SCORE_ID_PATTERN.test(input.id)) return 'id';
  const title = input.title;
  if (title.length < 1 || Array.from(title).length > CLOUD_SCORE_TITLE_LIMIT
      || !title.trim() || /[\p{Cc}\u2028\u2029]/u.test(title)) return 'title';
  if (!input.source) return 'sourceEmpty';
  if (new TextEncoder().encode(input.source).length > CLOUD_SCORE_SOURCE_LIMIT) return 'source';
  if (input.community !== null && input.community !== undefined) {
    if (typeof input.community !== 'object' || Array.isArray(input.community)) return 'community';
    if (new TextEncoder().encode(JSON.stringify(input.community)).length > CLOUD_SCORE_COMMUNITY_LIMIT) {
      return 'community';
    }
  }
  const inRange = (value: number) => Number.isFinite(value)
    && value >= 946684800000 && value <= 4102444800000;
  if (!inRange(input.createdAt) || !inRange(input.updatedAt)) return 'timestamp';
  return null;
}
