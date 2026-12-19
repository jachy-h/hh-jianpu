import { communityConfigured, getCommunityClient } from './communityScores';

const encoder = new TextEncoder();

/** 按注册接口的规则归一邀请码，再计算 SHA-256 小写十六进制哈希。 */
export async function hashCommunityInvite(code: string): Promise<string> {
  const subtle = globalThis.crypto?.subtle;
  if (!subtle) throw new Error('SHA-256 unavailable');
  const digest = await subtle.digest('SHA-256', encoder.encode(code.trim().toLowerCase()));
  return Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, '0')).join('');
}

/**
 * 把 RPC 返回的可用性行映射回候选邀请码，保持配置顺序并去重。
 * 只保留 `available === true` 的哈希。
 */
export function resolveAvailableCommunityInvites(
  codes: readonly string[],
  hashByCode: ReadonlyMap<string, string>,
  rows: readonly unknown[],
): readonly string[] {
  const availableHashes = new Set<string>();
  for (const row of rows) {
    if (typeof row !== 'object' || row === null) continue;
    const { code_hash: codeHash, available } = row as Record<string, unknown>;
    if (typeof codeHash === 'string' && available === true) {
      availableHashes.add(codeHash.toLowerCase());
    }
  }

  const result: string[] = [];
  const seen = new Set<string>();
  for (const code of codes) {
    const normalized = code.trim().toLowerCase();
    if (!normalized || seen.has(normalized)) continue;
    seen.add(normalized);
    const hash = hashByCode.get(normalized);
    if (hash && availableHashes.has(hash)) result.push(normalized);
  }
  return result;
}

/** 实时查询候选邀请码中仍未使用且未撤销的码。 */
export async function listAvailableCommunityInvites(codes: readonly string[]): Promise<readonly string[]> {
  const normalized = Array.from(new Set(
    codes.map(code => code.trim().toLowerCase()).filter(Boolean),
  ));
  if (normalized.length === 0) return [];
  if (!communityConfigured) throw new Error('Community unavailable');

  const hashes = await Promise.all(normalized.map(code => hashCommunityInvite(code)));
  const uniqueHashes = Array.from(new Set(hashes));
  if (uniqueHashes.length > 20) throw new Error('Too many invite hashes');
  const hashByCode = new Map(normalized.map((code, index) => [code, hashes[index]]));

  const client = await getCommunityClient();
  const { data, error } = await client.rpc('community_invite_availability', {
    p_hashes: uniqueHashes,
  }).abortSignal(AbortSignal.timeout(10000));
  if (error) throw error;
  if (!Array.isArray(data)) throw new Error('Invalid invite availability response');
  return resolveAvailableCommunityInvites(codes, hashByCode, data);
}
