/**
 * 曲谱身份判定。
 *
 * 同一首谱在不同环境被分别保存时会拿到不同随机 ID。这里用
 * “曲名 + 规范化谱文”作为归并键，并把同键的多条记录收敛到确定的 canonical ID。
 */

/** 统一换行符，避免 Windows/Unix 换行差异把同一首谱判成不同。 */
export function normalizeScoreSource(source: string): string {
  return source.replace(/\r\n?/g, '\n');
}

export interface ScoreIdentityInput {
  readonly title: string;
  readonly source: string;
}

export interface ScoreClusterInput extends ScoreIdentityInput {
  readonly id: string;
  readonly createdAt: number;
  readonly updatedAt: number;
  readonly lastOpenedAt?: number;
}

/** 同名同谱文才视为同一首。 */
export function scoreIdentityKey(score: ScoreIdentityInput): string {
  return `${score.title.trim()}\u0000${normalizeScoreSource(score.source)}`;
}

export interface ScoreClusterResult<T extends ScoreClusterInput> {
  readonly kept: readonly T[];
  readonly aliases: Readonly<Record<string, string>>;
  readonly removedIds: readonly string[];
}

/**
 * 把同名同谱文的多条记录收敛为一条。
 *
 * canonical 取 `createdAt` 最早的一条，相同则取 ID 字典序最小，保证两个环境
 * 各自扫描同一组候选时得到同一个 ID。已经出现在 `existingAliases` 里的旧 ID
 * 直接忽略，等调用方清理。
 */
export function clusterScores<T extends ScoreClusterInput>(
  scores: readonly T[],
  existingAliases: Readonly<Record<string, string>> = {},
): ScoreClusterResult<T> {
  const groups = new Map<string, T[]>();
  const seenIds = new Set<string>();

  for (const score of scores) {
    if (existingAliases[score.id] || seenIds.has(score.id)) continue;
    seenIds.add(score.id);
    const key = scoreIdentityKey(score);
    const group = groups.get(key);
    if (group) group.push(score);
    else groups.set(key, [score]);
  }

  const kept: T[] = [];
  const aliases: Record<string, string> = { ...existingAliases };
  const removedIds: string[] = [];

  for (const group of groups.values()) {
    const canonical = [...group].sort(
      (a, b) => a.createdAt - b.createdAt || a.id.localeCompare(b.id),
    )[0];
    const updatedAt = group.reduce((latest, score) => Math.max(latest, score.updatedAt), canonical.updatedAt);
    const lastOpenedAt = group.reduce((latest, score) => Math.max(latest, score.lastOpenedAt ?? 0), canonical.lastOpenedAt ?? 0);
    kept.push({ ...canonical, updatedAt, ...(lastOpenedAt > 0 ? { lastOpenedAt } : {}) });
    for (const score of group) {
      if (score.id === canonical.id) continue;
      aliases[score.id] = canonical.id;
      removedIds.push(score.id);
    }
  }

  return { kept, aliases, removedIds };
}
