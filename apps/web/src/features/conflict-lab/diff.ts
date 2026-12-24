export type DiffSegmentKind = 'same' | 'changed';
export type DiffRowKind = 'same' | 'modified' | 'added' | 'removed';
export type SourceRelation = 'identical' | 'line-endings-only' | 'whitespace-only' | 'different';
export type DiffViewMode = 'collapsed' | 'all' | 'differences';

export interface DiffSegment {
  readonly kind: DiffSegmentKind;
  readonly text: string;
}

export interface DiffRow {
  readonly kind: DiffRowKind;
  readonly leftLine: number | null;
  readonly rightLine: number | null;
  readonly leftText: string | null;
  readonly rightText: string | null;
  readonly leftSegments?: readonly DiffSegment[];
  readonly rightSegments?: readonly DiffSegment[];
}

export interface DiffStats {
  readonly added: number;
  readonly removed: number;
  readonly modified: number;
  readonly unchanged: number;
}

export interface SourceDiff {
  readonly titleSame: boolean;
  readonly sourceRelation: SourceRelation;
  readonly rows: readonly DiffRow[];
  readonly stats: DiffStats;
}

export type DiffSection =
  | { readonly kind: 'rows'; readonly rows: readonly DiffRow[] }
  | { readonly kind: 'gap'; readonly count: number };

export interface ScorePairInput {
  readonly title: string;
  readonly source: string;
}

interface DiffOp {
  readonly kind: 'same' | 'removed' | 'added';
  readonly leftIndex: number | null;
  readonly rightIndex: number | null;
}

const MAX_INLINE_LCS_CELLS = 200_000;

function normalizeLineEndings(source: string): string {
  return source.replace(/\r\n?/g, '\n');
}

function normalizeTrailingWhitespace(source: string): string {
  return normalizeLineEndings(source).replace(/[ \t]+$/gm, '');
}

function splitLines(source: string): string[] {
  return normalizeLineEndings(source).split('\n');
}

/** 判定谱文是实质不同，还是仅换行符、行尾空白等不可见差异。 */
export function compareSourceRelation(left: string, right: string): SourceRelation {
  if (left === right) return 'identical';
  if (normalizeLineEndings(left) === normalizeLineEndings(right)) return 'line-endings-only';
  if (normalizeTrailingWhitespace(left) === normalizeTrailingWhitespace(right)) return 'whitespace-only';
  return 'different';
}

function pushSegment(segments: DiffSegment[], kind: DiffSegmentKind, text: string): void {
  if (!text) return;
  const last = segments[segments.length - 1];
  if (last && last.kind === kind) {
    segments[segments.length - 1] = { kind, text: last.text + text };
  } else {
    segments.push({ kind, text });
  }
}

function appendTokens(
  tokens: readonly string[],
  kind: DiffSegmentKind,
  segments: DiffSegment[],
): void {
  for (const token of tokens) pushSegment(segments, kind, token);
}

/** 对修改行做字符级高亮；超长行只标记整段差异，避免大矩阵卡顿。 */
export function diffLineSegments(
  before: string,
  after: string,
): { readonly left: readonly DiffSegment[]; readonly right: readonly DiffSegment[] } {
  if (before === after) {
    const same: DiffSegment[] = [];
    pushSegment(same, 'same', before);
    return { left: same, right: same };
  }

  const leftChars = Array.from(before);
  const rightChars = Array.from(after);
  let prefix = 0;
  while (prefix < leftChars.length && prefix < rightChars.length && leftChars[prefix] === rightChars[prefix]) {
    prefix += 1;
  }
  let suffix = 0;
  while (
    suffix < leftChars.length - prefix
    && suffix < rightChars.length - prefix
    && leftChars[leftChars.length - 1 - suffix] === rightChars[rightChars.length - 1 - suffix]
  ) {
    suffix += 1;
  }

  const leftMiddle = leftChars.slice(prefix, leftChars.length - suffix);
  const rightMiddle = rightChars.slice(prefix, rightChars.length - suffix);
  const leftSegments: DiffSegment[] = [];
  const rightSegments: DiffSegment[] = [];

  appendTokens(leftChars.slice(0, prefix), 'same', leftSegments);
  appendTokens(rightChars.slice(0, prefix), 'same', rightSegments);

  if (leftMiddle.length * rightMiddle.length > MAX_INLINE_LCS_CELLS) {
    appendTokens(leftMiddle, 'changed', leftSegments);
    appendTokens(rightMiddle, 'changed', rightSegments);
  } else {
    const rows = leftMiddle.length + 1;
    const columns = rightMiddle.length + 1;
    const table: Uint32Array[] = Array.from({ length: rows }, () => new Uint32Array(columns));
    for (let i = leftMiddle.length - 1; i >= 0; i -= 1) {
      for (let j = rightMiddle.length - 1; j >= 0; j -= 1) {
        table[i][j] = leftMiddle[i] === rightMiddle[j]
          ? table[i + 1][j + 1] + 1
          : Math.max(table[i + 1][j], table[i][j + 1]);
      }
    }
    let i = 0;
    let j = 0;
    while (i < leftMiddle.length && j < rightMiddle.length) {
      if (leftMiddle[i] === rightMiddle[j]) {
        pushSegment(leftSegments, 'same', leftMiddle[i]);
        pushSegment(rightSegments, 'same', rightMiddle[j]);
        i += 1;
        j += 1;
      } else if (table[i + 1][j] >= table[i][j + 1]) {
        pushSegment(leftSegments, 'changed', leftMiddle[i]);
        i += 1;
      } else {
        pushSegment(rightSegments, 'changed', rightMiddle[j]);
        j += 1;
      }
    }
    while (i < leftMiddle.length) {
      pushSegment(leftSegments, 'changed', leftMiddle[i]);
      i += 1;
    }
    while (j < rightMiddle.length) {
      pushSegment(rightSegments, 'changed', rightMiddle[j]);
      j += 1;
    }
  }

  const suffixStartLeft = leftChars.length - suffix;
  const suffixStartRight = rightChars.length - suffix;
  appendTokens(leftChars.slice(suffixStartLeft), 'same', leftSegments);
  appendTokens(rightChars.slice(suffixStartRight), 'same', rightSegments);
  return { left: leftSegments, right: rightSegments };
}

function buildLineOps(left: readonly string[], right: readonly string[]): DiffOp[] {
  const rows = left.length + 1;
  const columns = right.length + 1;
  const table: Uint32Array[] = Array.from({ length: rows }, () => new Uint32Array(columns));
  for (let i = left.length - 1; i >= 0; i -= 1) {
    for (let j = right.length - 1; j >= 0; j -= 1) {
      table[i][j] = left[i] === right[j]
        ? table[i + 1][j + 1] + 1
        : Math.max(table[i + 1][j], table[i][j + 1]);
    }
  }

  const ops: DiffOp[] = [];
  let i = 0;
  let j = 0;
  while (i < left.length && j < right.length) {
    if (left[i] === right[j]) {
      ops.push({ kind: 'same', leftIndex: i, rightIndex: j });
      i += 1;
      j += 1;
    } else if (table[i + 1][j] >= table[i][j + 1]) {
      ops.push({ kind: 'removed', leftIndex: i, rightIndex: null });
      i += 1;
    } else {
      ops.push({ kind: 'added', leftIndex: null, rightIndex: j });
      j += 1;
    }
  }
  while (i < left.length) {
    ops.push({ kind: 'removed', leftIndex: i, rightIndex: null });
    i += 1;
  }
  while (j < right.length) {
    ops.push({ kind: 'added', leftIndex: null, rightIndex: j });
    j += 1;
  }
  return ops;
}

function buildRows(left: readonly string[], right: readonly string[]): DiffRow[] {
  const ops = buildLineOps(left, right);
  const rows: DiffRow[] = [];
  let index = 0;
  while (index < ops.length) {
    const op = ops[index];
    if (op.kind === 'same') {
      rows.push({
        kind: 'same',
        leftLine: (op.leftIndex ?? 0) + 1,
        rightLine: (op.rightIndex ?? 0) + 1,
        leftText: left[op.leftIndex ?? 0],
        rightText: right[op.rightIndex ?? 0],
      });
      index += 1;
      continue;
    }
    const removed: number[] = [];
    const added: number[] = [];
    while (index < ops.length && ops[index].kind !== 'same') {
      const changed = ops[index];
      if (changed.kind === 'removed' && changed.leftIndex !== null) removed.push(changed.leftIndex);
      if (changed.kind === 'added' && changed.rightIndex !== null) added.push(changed.rightIndex);
      index += 1;
    }
    const paired = Math.min(removed.length, added.length);
    for (let pair = 0; pair < paired; pair += 1) {
      const leftIndex = removed[pair];
      const rightIndex = added[pair];
      const segments = diffLineSegments(left[leftIndex], right[rightIndex]);
      rows.push({
        kind: 'modified',
        leftLine: leftIndex + 1,
        rightLine: rightIndex + 1,
        leftText: left[leftIndex],
        rightText: right[rightIndex],
        leftSegments: segments.left,
        rightSegments: segments.right,
      });
    }
    for (let rest = paired; rest < removed.length; rest += 1) {
      const leftIndex = removed[rest];
      rows.push({
        kind: 'removed',
        leftLine: leftIndex + 1,
        rightLine: null,
        leftText: left[leftIndex],
        rightText: null,
      });
    }
    for (let rest = paired; rest < added.length; rest += 1) {
      const rightIndex = added[rest];
      rows.push({
        kind: 'added',
        leftLine: null,
        rightLine: rightIndex + 1,
        leftText: null,
        rightText: right[rightIndex],
      });
    }
  }
  return rows;
}

/** 比较两份曲谱的标题与谱文，返回摘要、统计和逐行差异。 */
export function diffScores(left: ScorePairInput, right: ScorePairInput): SourceDiff {
  const leftLines = splitLines(left.source);
  const rightLines = splitLines(right.source);
  const rows = buildRows(leftLines, rightLines);
  const stats = rows.reduce<DiffStats>((counts, row) => {
    if (row.kind === 'added') return { ...counts, added: counts.added + 1 };
    if (row.kind === 'removed') return { ...counts, removed: counts.removed + 1 };
    if (row.kind === 'modified') return { ...counts, modified: counts.modified + 1 };
    return { ...counts, unchanged: counts.unchanged + 1 };
  }, { added: 0, removed: 0, modified: 0, unchanged: 0 });
  return {
    titleSame: left.title === right.title,
    sourceRelation: compareSourceRelation(left.source, right.source),
    rows,
    stats,
  };
}

/** 按显示方式折叠相同行。 */
export function buildDiffSections(
  rows: readonly DiffRow[],
  mode: DiffViewMode,
  context = 2,
): DiffSection[] {
  if (mode === 'all') {
    return rows.length > 0 ? [{ kind: 'rows', rows }] : [];
  }
  if (mode === 'differences') {
    const changed = rows.filter(row => row.kind !== 'same');
    return changed.length > 0 ? [{ kind: 'rows', rows: changed }] : [];
  }

  const sections: DiffSection[] = [];
  let current: DiffRow[] = [];
  const flushRows = () => {
    if (current.length === 0) return;
    sections.push({ kind: 'rows', rows: current });
    current = [];
  };

  let index = 0;
  while (index < rows.length) {
    const row = rows[index];
    if (row.kind !== 'same') {
      current.push(row);
      index += 1;
      continue;
    }
    let end = index + 1;
    while (end < rows.length && rows[end].kind === 'same') end += 1;
    const runLength = end - index;
    if (runLength <= context * 2 + 1) {
      current.push(...rows.slice(index, end));
    } else {
      current.push(...rows.slice(index, index + context));
      flushRows();
      sections.push({ kind: 'gap', count: runLength - context * 2 });
      current = rows.slice(end - context, end);
    }
    index = end;
  }
  flushRows();
  return sections;
}
