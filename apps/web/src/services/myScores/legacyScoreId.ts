/** 旧版本本地曲谱 ID：`score-<十进制毫秒>-<36进制随机串>`。 */
const LEGACY_LOCAL_SCORE_ID_PATTERN = /^score-(\d{13})-([0-9a-z]{1,6})$/;
const SCORE_ID_RANDOM_RANGE = 36 ** 4;

export function isLegacyLocalScoreId(id: string): boolean {
  return LEGACY_LOCAL_SCORE_ID_PATTERN.test(id);
}

/**
 * 把旧本地曲谱 ID 转成现行 `m_` 短 ID 候选。
 *
 * 时间戳转 36 进制并补足 8 位，随机部分取旧后缀前 4 位；
 * 生成结果与已有 ID 冲突时在 4 位 36 进制范围内顺延，找不到空位返回 null。
 */
export function legacyLocalScoreIdCandidate(
  id: string,
  usedIds: ReadonlySet<string>,
): string | null {
  const match = LEGACY_LOCAL_SCORE_ID_PATTERN.exec(id);
  if (!match) return null;
  const timestamp = Number(match[1]);
  if (!Number.isSafeInteger(timestamp)) return null;
  const timestampPart = timestamp.toString(36).padStart(8, '0');
  const randomPart = match[2].padStart(4, '0').slice(0, 4);
  let value = Number.parseInt(randomPart, 36);
  for (let offset = 0; offset < SCORE_ID_RANDOM_RANGE; offset += 1) {
    const suffix = value.toString(36).padStart(4, '0');
    const candidate = `m_${timestampPart}${suffix}`;
    if (!usedIds.has(candidate)) return candidate;
    value = (value + 1) % SCORE_ID_RANDOM_RANGE;
  }
  return null;
}
