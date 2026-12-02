import { isLyricNote, parse, type Measure, type ParseError, type Score } from '@hh-jianpu/core';
import { additionalDiagnostics, melodyLines, replaceLine, slashWhitespaceFix, type ImageRow, type RecognitionDraft } from './recognition';

export interface SelectionRange {
  readonly from: number;
  readonly to: number;
}

export interface RepairTarget {
  readonly index: number;
  readonly range?: SelectionRange;
}

export interface RowChange {
  readonly number: number;
  readonly before: string;
  readonly after: string;
}

export function selectedTargets(source: string, selection: SelectionRange | null): RepairTarget[] {
  if (!selection) return [];
  return melodyLines(source).flatMap((line, index) => {
    const prefixLength = /^Q\s+/.exec(line.text)?.[0].length ?? 0;
    const from = Math.max(line.from + prefixLength, selection.from) - line.from;
    const to = Math.min(line.to, selection.to) - line.from;
    return from < to ? [{ index, range: { from, to } }] : [];
  });
}

function staysInSelection(before: string, after: string, { from, to }: SelectionRange): boolean {
  return after.startsWith(before.slice(0, from)) && after.endsWith(before.slice(to))
    && after.length >= from + before.length - to;
}

/** A proposal can only modify rows whose source still matches the image draft. */
export function applyImageRepair(source: string, draft: RecognitionDraft | null, targets?: readonly RepairTarget[]): string {
  if (!draft?.localRepair) return source;
  const originals = draft.source.split('\n');
  const proposals = draft.localRepair.split('\n');
  if (originals.length !== proposals.length || originals.some((line, index) =>
    line !== proposals[index] && !(line.startsWith('Q ') && proposals[index].startsWith('Q ')))) return source;

  const currentRows = melodyLines(source);
  const draftRows = melodyLines(draft.source);
  if (currentRows.length !== draftRows.length) return source;
  let result = source;
  for (let index = currentRows.length - 1; index >= 0; index -= 1) {
    const row = currentRows[index];
    const draftRow = draftRows[index];
    const proposal = proposals[draftRow.number - 1];
    const range = targets?.find(target => target.index === index)?.range;
    if (row.text === draftRow.text && row.text !== proposal &&
        (!targets || (range && staysInSelection(row.text, proposal, range)))) {
      result = replaceLine(result, row, proposal);
    }
  }
  if (result === source) return source;
  const before = parse(source);
  const after = parse(result);
  if (!after.score || before.score?.measures.length !== after.score.measures.length ||
      after.errors.length >= before.errors.length || additionalDiagnostics(before.errors, after.errors).length) return source;
  return result;
}

export function measureScope(score: Score | null, lineNumber: number, imageRow?: ImageRow) {
  const measures = (score?.measures ?? []).filter(measure => measure.sourceLine === lineNumber);
  const protectedInfo = imageRow?.protectedMeasures;
  const protectedNumbers = new Set(protectedInfo
    ? measures.filter((_, index) => measures.length !== protectedInfo.count || protectedInfo.indexes.includes(index)).map(m => m.number)
    : []);
  return { measures, protectedNumbers };
}

export function measureHasDiagnostic(measure: Measure, diagnostic: ParseError): boolean {
  const offset = diagnostic.position.offset;
  const range = measure.sourceRange;
  return !!range && offset !== undefined && offset >= range.from && offset < range.to;
}

/** Preserve barline and repeat markers as well as the contents of bars outside the review. */
export function enforceMeasureScope(source: string, candidate: string, lineNumber: number, allowed: ReadonlySet<number>): void {
  const before = measureScope(parse(source).score, lineNumber).measures;
  const after = measureScope(parse(candidate).score, lineNumber).measures;
  const content = (text: string, range: SelectionRange | undefined) => range && text.slice(range.from, range.to).trim();
  const originalLine = melodyLines(source).find(line => line.number === lineNumber);
  const candidateLine = melodyLines(candidate).find(line => line.number === lineNumber);
  const barlines = (line: typeof originalLine) => line?.text.match(/:\|\|:|:\|\||\|\|:|\|\||\|/g)?.join(' ');
  if (barlines(originalLine) !== barlines(candidateLine) || before.length !== after.length ||
      before.some((measure, i) => !allowed.has(measure.number) &&
        content(source, measure.sourceRange) !== content(candidate, after[i].sourceRange))) {
    throw new Error('云端建议改动了需要保留的小节或小节线，已跳过。');
  }
}

export function repairKnownErrors(source: string): string {
  let current = source;
  for (;;) {
    const errors = parse(current).errors;
    const repaired = errors.map(error => slashWhitespaceFix(current, error)).find(Boolean);
    if (!repaired) return current;
    current = repaired;
  }
}

export function errorTargets(source: string): RepairTarget[] {
  const lineNumbers = new Set(parse(source).errors.map(error => error.position.line));
  return melodyLines(source).flatMap((line, index) => lineNumbers.has(line.number) ? [{ index }] : []);
}

export function checkRowRepair(source: string, target: RepairTarget, replacement: string): string {
  const line = melodyLines(source)[target.index];
  const range = target.range;
  if (range && !staysInSelection(line.text, replacement, range)) {
    throw new Error('建议改动超出了源码选区，已跳过。');
  }
  const candidate = replaceLine(source, line, replacement);
  const newErrors = additionalDiagnostics(parse(source).errors, parse(candidate).errors);
  if (newErrors.length) throw new Error('建议会引入新的诊断，已跳过。');
  return candidate;
}

export function changedRows(before: string, after: string): RowChange[] {
  const originals = melodyLines(before);
  return melodyLines(after).flatMap((row, index) => row.text === originals[index]?.text ? []
    : [{ number: row.number, before: originals[index]?.text ?? '', after: row.text }]);
}

export function lyricAlignmentMayChange(before: string, after: string): boolean {
  if (!/^C[0-9]*[ \t]+\S/m.test(before)) return false;
  const soundedByLine = (source: string) => {
    const counts = new Map<number, number>();
    for (const measure of parse(source).score?.measures ?? []) {
      if (measure.sourceLine === undefined) continue;
      const count = measure.notes.filter(isLyricNote).length;
      counts.set(measure.sourceLine, (counts.get(measure.sourceLine) ?? 0) + count);
    }
    return melodyLines(source).map(line => counts.get(line.number) ?? 0);
  };
  const original = soundedByLine(before);
  return soundedByLine(after).some((count, index) => count !== original[index]);
}
