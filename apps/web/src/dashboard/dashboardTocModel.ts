export interface TocPosition {
  readonly id: string;
  readonly top: number;
}

/** 按各区块标题相对视口顶部的位置，计算当前应高亮的目录项。 */
export function resolveActiveTocItem(
  entries: readonly TocPosition[],
  marker: number,
  atBottom: boolean,
): string | null {
  if (entries.length === 0) return null;
  if (atBottom) return entries[entries.length - 1]?.id ?? null;
  let current = entries[0]?.id ?? null;
  for (const entry of entries) {
    if (entry.top <= marker) current = entry.id;
  }
  return current;
}
