export type TagMergeResult =
  | { readonly ok: true; readonly tags: string[] }
  | { readonly ok: false };

/** 回车、空格或中英文逗号均确认当前标签。 */
export function isTagCommitKey(key: string): boolean {
  return key === 'Enter' || key === ' ' || key === ',' || key === '，';
}

/**
 * 把输入框中的草稿合并进已有标签：支持逗号、中文逗号与空白分隔，
 * 校验控制字符、单个长度与总数上限，按原顺序去重。
 */
export function mergeTagDraft(
  tags: readonly string[],
  draft: string,
  maxTags: number,
  maxTagLength: number,
): TagMergeResult {
  if (/[\p{Cc}\u2028\u2029]/u.test(draft)) return { ok: false };
  const parts = draft.split(/[\s,，]+/u).map(part => part.trim()).filter(Boolean);
  if (parts.length === 0) return { ok: true, tags: [...tags] };
  const next = [...tags];
  for (const part of parts) {
    if (Array.from(part).length > maxTagLength) return { ok: false };
    if (!next.includes(part)) next.push(part);
  }
  if (next.length > maxTags) return { ok: false };
  return { ok: true, tags: next };
}
