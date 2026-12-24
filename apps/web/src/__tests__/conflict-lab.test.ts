import { describe, expect, it } from 'vitest';
import type { MyScore } from '../services/myScores';
import {
  buildDiffSections,
  compareSourceRelation,
  diffLineSegments,
  diffScores,
  type DiffRow,
} from '../features/conflict-lab/diff';
import {
  collectConflictPairs,
  conflictBaseTitle,
  isConflictCopy,
  suggestOriginalFor,
} from '../features/conflict-lab/pairing';

function score(
  id: string,
  title: string,
  source: string,
  updatedAt: number,
  createdAt = 1,
): MyScore {
  return { id, title, source, createdAt, updatedAt };
}

describe('冲突副本配对', () => {
  it('只把带「（冲突副本）」后缀的标题识别为冲突副本', () => {
    expect(conflictBaseTitle('江南（冲突副本）')).toBe('江南');
    expect(conflictBaseTitle('江南')).toBeNull();
    expect(isConflictCopy({ title: '江南（冲突副本）' })).toBe(true);
    expect(isConflictCopy({ title: '江南' })).toBe(false);
  });

  it('按去掉后缀后的标题匹配同名原版，并排除副本自身', () => {
    const original = score('original', '江南', 'Q 1 2 3 4 |', 100);
    const copy = score('copy', '江南（冲突副本）', 'Q 1 2 5 4 |', 200);
    const other = score('other', '茉莉花', 'Q 5 6 7 1 |', 300);

    expect(collectConflictPairs([other, copy, original])).toEqual([{ copy, original }]);
  });

  it('存在多个同名原版时取最近更新的一份', () => {
    const older = score('older', '江南', 'Q 1 2 3 4 |', 100);
    const newer = score('newer', '江南', 'Q 1 2 3 4 |', 300);
    const copy = score('copy', '江南（冲突副本）', 'Q 1 2 5 4 |', 200);

    expect(suggestOriginalFor(copy, [older, newer])).toBe(newer);
  });

  it('原版缺失时保留副本并返回未配对结果', () => {
    const copy = score('copy', '江南（冲突副本）', 'Q 1 2 5 4 |', 200);

    expect(collectConflictPairs([copy])).toEqual([{ copy, original: null }]);
  });
});

describe('谱文差异摘要', () => {
  it('识别完全一致与仅标题不同', () => {
    const same = diffScores(
      { title: '江南', source: 'Q 1 2 3 4 |\n5 6 7 1 |' },
      { title: '江南', source: 'Q 1 2 3 4 |\n5 6 7 1 |' },
    );
    expect(same.titleSame).toBe(true);
    expect(same.sourceRelation).toBe('identical');
    expect(same.rows).toHaveLength(2);
    expect(same.stats).toEqual({ added: 0, removed: 0, modified: 0, unchanged: 2 });

    const titleOnly = diffScores(
      { title: '江南', source: 'Q 1 2 3 4 |' },
      { title: '江南（冲突副本）', source: 'Q 1 2 3 4 |' },
    );
    expect(titleOnly.titleSame).toBe(false);
    expect(titleOnly.sourceRelation).toBe('identical');
  });

  it('区分仅换行符不同与仅行尾空白不同', () => {
    expect(compareSourceRelation('Q 1 2\n3 4', 'Q 1 2\r\n3 4')).toBe('line-endings-only');
    expect(compareSourceRelation('Q 1 2 \n3 4', 'Q 1 2\n3 4')).toBe('whitespace-only');

    const lineEndings = diffScores(
      { title: 'A', source: 'Q 1 2\n3 4' },
      { title: 'A', source: 'Q 1 2\r\n3 4' },
    );
    expect(lineEndings.sourceRelation).toBe('line-endings-only');
    expect(lineEndings.rows.every(row => row.kind === 'same')).toBe(true);

    const trailing = diffScores(
      { title: 'A', source: 'Q 1 2 \n3 4' },
      { title: 'A', source: 'Q 1 2\n3 4' },
    );
    expect(trailing.sourceRelation).toBe('whitespace-only');
    expect(trailing.rows.map(row => row.kind)).toEqual(['modified', 'same']);
    expect(trailing.stats).toEqual({ added: 0, removed: 0, modified: 1, unchanged: 1 });
  });

  it('标出修改行并区分新增行与删除行', () => {
    const result = diffScores(
      { title: 'A', source: 'line1\nline2 old\nline3\nline4' },
      { title: 'A', source: 'line1\nline2 new\nline3\ninserted\nline4' },
    );
    expect(result.rows.map(row => row.kind)).toEqual(['same', 'modified', 'same', 'added', 'same']);
    expect(result.stats).toEqual({ added: 1, removed: 0, modified: 1, unchanged: 3 });
    const modified = result.rows[1];
    expect(modified.leftLine).toBe(2);
    expect(modified.rightLine).toBe(2);
    expect(modified.leftSegments).toEqual([
      { kind: 'same', text: 'line2 ' },
      { kind: 'changed', text: 'old' },
    ]);
    expect(modified.rightSegments).toEqual([
      { kind: 'same', text: 'line2 ' },
      { kind: 'changed', text: 'new' },
    ]);

    const removed = diffScores(
      { title: 'A', source: 'line1\nextra\nline2' },
      { title: 'A', source: 'line1\nline2' },
    );
    expect(removed.rows.map(row => row.kind)).toEqual(['same', 'removed', 'same']);
    expect(removed.stats).toEqual({ added: 0, removed: 1, modified: 0, unchanged: 2 });
  });

  it('对修改行只高亮变化的字符', () => {
    const segments = diffLineSegments('1 2 3 4', '1 2 5 4');
    expect(segments.left).toEqual([
      { kind: 'same', text: '1 2 ' },
      { kind: 'changed', text: '3' },
      { kind: 'same', text: ' 4' },
    ]);
    expect(segments.right).toEqual([
      { kind: 'same', text: '1 2 ' },
      { kind: 'changed', text: '5' },
      { kind: 'same', text: ' 4' },
    ]);
    expect(diffLineSegments('1 2', '1 2')).toEqual({
      left: [{ kind: 'same', text: '1 2' }],
      right: [{ kind: 'same', text: '1 2' }],
    });
  });
});

describe('差异分组与折叠', () => {
  const same = (line: number): DiffRow => ({
    kind: 'same',
    leftLine: line,
    rightLine: line,
    leftText: `line ${line}`,
    rightText: `line ${line}`,
  });
  const modified: DiffRow = {
    kind: 'modified',
    leftLine: 7,
    rightLine: 7,
    leftText: 'old',
    rightText: 'new',
  };
  const rows: DiffRow[] = [
    ...Array.from({ length: 6 }, (_, index) => same(index + 1)),
    modified,
    ...Array.from({ length: 6 }, (_, index) => same(index + 8)),
  ];

  it('默认折叠大段相同行，并保留差异附近的上下文', () => {
    const sections = buildDiffSections(rows, 'collapsed');
    expect(sections).toEqual([
      { kind: 'rows', rows: [same(1), same(2)] },
      { kind: 'gap', count: 2 },
      { kind: 'rows', rows: [same(5), same(6), modified, same(8), same(9)] },
      { kind: 'gap', count: 2 },
      { kind: 'rows', rows: [same(12), same(13)] },
    ]);
  });

  it('支持展开全部与只看差异', () => {
    expect(buildDiffSections(rows, 'all')).toEqual([{ kind: 'rows', rows }]);
    expect(buildDiffSections(rows, 'differences')).toEqual([{ kind: 'rows', rows: [modified] }]);
    expect(buildDiffSections([same(1), same(2)], 'differences')).toEqual([]);
  });
});
