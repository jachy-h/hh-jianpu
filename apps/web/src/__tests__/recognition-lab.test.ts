import { describe, expect, it } from 'vitest';
import { applyImageRepair, checkRowRepair, enforceMeasureScope, errorTargets, measureScope, repairKnownErrors, selectedTargets } from '../features/recognition-lab/repairs';
import { parse } from '@hh-jianpu/core';
import { additionalDiagnostics, melodyLines, replaceLine, slashWhitespaceFix } from '../features/recognition-lab/recognition';

describe('recognition lab source edits', () => {
  it('accepts reviewed intro brackets with nested slurs and validates cross-row groups in the full score', () => {
    const source = ['Q [(1 2) 3 4 |', 'Q 5] 6 7 1 |'].join('\n');
    expect(parse(source).errors).toEqual([]);
  });

  it('repairs a detached duration marker when the whole score validates afterward', () => {
    const source = '---\n拍号：3/4\n---\nQ 1 / 2/ 3 4 |';
    const diagnostic = parse(source).errors.find(item => item.message.startsWith('修饰符 /'));
    expect(diagnostic).toBeDefined();
    const fixed = diagnostic && slashWhitespaceFix(source, diagnostic);
    expect(fixed).toBe('---\n拍号：3/4\n---\nQ 1/ 2/ 3 4 |');
    expect(parse(fixed ?? '').errors).toEqual([]);
  });

  it('does not offer a fix that would create a new timing error', () => {
    const source = 'Q 1 / 2 3 4 |';
    const diagnostic = parse(source).errors.find(item => item.message.startsWith('修饰符 /'));
    expect(diagnostic && slashWhitespaceFix(source, diagnostic)).toBeNull();
  });

  it('replaces only the selected row and finds newly introduced diagnostics', () => {
    const source = '---\n标题：练习\n---\nQ 1 2 3 4 |\nQ 5 6 7 1\' ||\nC 一 二 三 四';
    const [, second] = melodyLines(source);
    const changed = replaceLine(source, second, 'Q (5 6 7 1\' ||');
    expect(changed).toBe(source.replace('Q 5', 'Q (5'));
    expect(additionalDiagnostics(parse(source).errors, parse(changed).errors).map(item => item.message))
      .toContain('圆滑线左括号未闭合');
  });
});

describe('review scopes', () => {
  it('applies image-backed fixes within the selection and preserves edits on another row', () => {
    const source = 'Q 1 1 2 3 4 |\nC 甲 乙 丙 丁\nQ 5 6 7 1 2 |';
    const localRepair = 'Q 1 2 3 4 |\nC 甲 乙 丙 丁\nQ 5 6 7 1 |';
    const draft = { source, localRepair, rows: [], issues: [] };
    const selection = selectedTargets(source, { from: 2, to: 6 });
    const first = applyImageRepair(source, draft, selection);
    expect(first).toBe(source.replace('1 1', '1'));
    expect(applyImageRepair(first, draft)).toBe(localRepair);
    const manuallyEdited = source.replace('Q 1 1', 'Q 2 1');
    expect(applyImageRepair(manuallyEdited, draft)).toBe(localRepair.replace('Q 1', 'Q 2 1'));
    expect(applyImageRepair(source, { ...draft, localRepair: localRepair.replace(' 乙', '') })).toBe(source);
  });

  it('protects triplet bars, other untargeted bars, and their boundaries from cloud edits', () => {
    const source = 'Q 1 2 3 4 5 | 1 2 3 4 5 | 1 2 3 4 |';
    const imageRow = { top: 0, bottom: 1, issues: [], protectedMeasures: { count: 3, indexes: [1] } };
    const { protectedNumbers } = measureScope(parse(source).score, 1, imageRow);
    expect([...protectedNumbers]).toEqual([2]);
    expect([...measureScope(parse('Q 1 2 3 4 | 1 2 3 4 |').score, 1, imageRow).protectedNumbers]).toEqual([1, 2]);
    const repaired = source.replace('4 5', '4');
    const allowed = new Set([1]);
    expect(() => enforceMeasureScope(source, repaired, 1, allowed)).not.toThrow();
    expect(() => enforceMeasureScope(source, repaired.replace('4 5', '4'), 1, allowed)).toThrow('需要保留');
    expect(() => enforceMeasureScope(source, repaired.replace(/4 \|$/, '5 |'), 1, allowed)).toThrow('需要保留');
    expect(() => enforceMeasureScope(source, repaired.replace(/\|$/, '||'), 1, allowed)).toThrow('小节线');
  });

  it('limits replacements to the exact selection and preserves lyrics', () => {
    const source = 'Q 1 2 3 4 |\nC 甲 乙 丙 丁\nQ 5 6 7 1 ||';
    const [target] = selectedTargets(source, { from: 4, to: 7 });
    expect(checkRowRepair(source, target, "Q 1 2' 3 4 |")).toBe(source.replace('2 3', "2' 3"));
    expect(() => checkRowRepair(source, target, 'Q 7 2 3 4 |')).toThrow('选区');
    expect(() => checkRowRepair(source, target, 'Q 1 2/ 3 4 |')).toThrow('诊断');
  });

  it('runs safe edits before collecting only unresolved error rows', () => {
    const source = '---\n拍号：3/4\n---\nQ 1 / 2/ 3 4 |\nC 甲 乙 丙 丁\nQ 5 6 |';
    const repaired = repairKnownErrors(source);
    expect(repaired).toBe(source.replace('1 /', '1/'));
    expect(errorTargets(repaired)).toEqual([{ index: 1 }]);
  });
});
