import { parse } from '../../../packages/core/dist/parser/index.js';

const equal = (a, b) => JSON.stringify(a) === JSON.stringify(b);

// 顺序对齐，漏项只影响其实际范围。距离由调用者定义。
export function align(expected, actual, distance) {
  const width = actual.length + 1;
  const costs = new Float64Array((expected.length + 1) * width);
  const back = new Uint8Array(costs.length);
  for (let i = 0; i <= expected.length; i += 1) {
    for (let j = 0; j <= actual.length; j += 1) {
      if (!i && !j) continue;
      const at = i * width + j;
      const match = i && j ? costs[at - width - 1] + distance(expected[i - 1], actual[j - 1]) : Infinity;
      const miss = i ? costs[at - width] + 1 : Infinity;
      const extra = j ? costs[at - 1] + 1 : Infinity;
      costs[at] = Math.min(match, miss, extra);
      back[at] = costs[at] === match ? 1 : costs[at] === miss ? 2 : 3;
    }
  }
  const pairs = [];
  for (let i = expected.length, j = actual.length; i || j;) {
    const step = back[i * width + j];
    pairs.push([step === 3 ? null : expected[--i], step === 2 ? null : actual[--j]]);
  }
  return pairs.reverse();
}

const pitch = note => [note.type, note.pitch, note.isGrace ?? false];
const octave = note => [note.octave, note.accidental];
const rhythm = note => [note.duration, note.dot ?? false, note.graceType];
const mark = note => [note.trillType, note.articulation, note.barlineSide];
const sounding = note => note.type === 'note' && !note.isGrace;

function topology(score, key) {
  const groups = new Map();
  for (const note of score.measures.flatMap(measure => measure.notes)) {
    if (note[key] === undefined) continue;
    const items = groups.get(note[key]) ?? [];
    items.push(note);
    groups.set(note[key], items);
  }
  return new Map([...groups.values()].flatMap(items => items.map((note, index) =>
    [note, items.length === 1 ? 'single' : index === 0 ? 'start' : index === items.length - 1 ? 'end' : 'inside'])));
}

function rows(source, score, imageRows) {
  const grouped = new Map();
  for (const measure of score?.measures ?? []) {
    const parts = grouped.get(measure.sourceLine) ?? [];
    parts.push(measure);
    grouped.set(measure.sourceLine, parts);
  }
  const sourceLines = source.split('\n').flatMap((line, index) => /^Q\s+\S/.test(line) ? [index + 1] : []);
  return [...grouped].map(([line, measures]) => ({
    line, measures, region: imageRows?.[sourceLines.indexOf(line)],
  }));
}

function sequenceDistance(expected, actual) {
  const a = expected.map(note => pitch(note).join(':'));
  const b = actual.map(note => pitch(note).join(':'));
  return align(a, b, (left, right) => left === right ? 0 : 1)
    .filter(([left, right]) => left !== right).length / Math.max(a.length, b.length, 1);
}

const measureDistance = (a, b) => 1.75 * sequenceDistance(a.notes, b.notes);
const shared = (a, b) => Math.max(0, Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top));

function rowDistance(a, b) {
  const distance = sequenceDistance(a.measures.flatMap(m => m.notes), b.measures.flatMap(m => m.notes));
  if (!a.region || !b.region) return distance * 1.85;
  const overlap = shared(a.region, b.region);
  return overlap ? distance * 1.5 + .45 * (1 - overlap / Math.min(a.region.bottom - a.region.top, b.region.bottom - b.region.top))
    : distance === 0 ? 1.8 : 2.05;
}

const border = (measure, source) => [
  !!measure.repeatStart, !!measure.repeatEnd, !!measure.combinedRepeat, !!measure.finalBarline,
  source.slice(measure.sourceRange?.to).match(/^(?:[ \t]*[()])*[ \t]*(\|\|?|:\|\|:?)/)?.[1] ?? '',
];
const verses = measure => measure.lyricLines ?? (measure.lyrics ? [measure.lyrics] : []);
const strip = syllable => syllable && { ...syllable, text: syllable.text.replace(/\p{P}/gu, '') };

export function evaluateScore(sample, result, failure) {
  const { reference: ref } = sample;
  const reference = parse(ref.source);
  if (!reference.score?.measures.length || reference.score.secondaryVoice) throw new Error('Reference requires a parsed single voice');
  const recognized = result ? parse(result.source) : null;
  const expected = rows(ref.source, reference.score);
  const actual = rows(result?.source ?? '', recognized?.score, result?.rows);
  // Only reuse draft positions when the reference preserves its row count.
  if (ref.scope === 'page' && expected.length === sample.draft?.rows.length) {
    for (const [i, row] of expected.entries()) row.region = sample.draft.rows[i];
  }
  let referenceRows = expected;
  let foundRows = actual;
  if (ref.scope === 'row') {
    referenceRows = expected.filter(row => row.line === ref.row.line);
    if (!referenceRows.length) throw new Error('Confirmed line does not contain a measure');
    referenceRows[0].region = ref.row;
    const candidates = actual.filter(row => row.region && shared(ref.row, row.region));
    // If detection splits one printed line, align the best match and report extra candidates.
    foundRows = candidates;
  }
  const exclusions = new Set(ref.unsupported);
  const selected = new Set(referenceRows.flatMap(row => row.measures.map(m => m.number)));
  if ([...exclusions].some(number => !selected.has(number))) throw new Error('Excluded measure is outside the confirmed range');
  const totals = {
    rows: referenceRows.length, missingRows: 0, extraRows: 0,
    measures: 0, correct: 0, extraMeasures: 0, excluded: 0,
    lyrics: 0, correctLyrics: 0, correctLyricsWithoutPunctuation: 0, extraLyrics: 0,
  };
  const errors = [];
  const measureResults = {};
  const issue = (category, where, expectedValue, actualValue) => {
    errors.push({ category, ...where, expected: expectedValue ?? null, actual: actualValue ?? null });
  };
  if (failure || !recognized?.score) issue('recognition-failed', {}, '识别到曲谱', failure ?? '无法解析');
  const eSlurs = topology(reference.score, 'slurGroup');
  const aSlurs = recognized?.score ? topology(recognized.score, 'slurGroup') : new Map();
  const eBeam = topology(reference.score, 'beamGroup');
  const aBeam = recognized?.score ? topology(recognized.score, 'beamGroup') : new Map();
  const rowPairs = align(referenceRows, foundRows, rowDistance);
  for (const [expectedRow, actualRow] of rowPairs) {
    const where = { line: expectedRow?.line, region: expectedRow?.region ?? actualRow?.region ?? null };
    if (!expectedRow || !actualRow) {
      totals[expectedRow ? 'missingRows' : 'extraRows'] += 1;
      issue(expectedRow ? 'missing-row' : 'extra-row', where, expectedRow?.line, actualRow?.line);
    }
    for (const [e, a] of align(expectedRow?.measures ?? [], actualRow?.measures ?? [], measureDistance)) {
      const location = { ...where, measure: e?.number, actualMeasure: a?.number };
      if (e && exclusions.has(e.number)) {
        totals.excluded += 1;
        issue('unsupported', location, '当前语法无法表达', null);
        continue;
      }
      if (!e) {
        totals.extraMeasures += 1;
        issue('extra-measure', location, null, a.notes.map(pitch));
        continue;
      }
      totals.measures += 1;
      const before = errors.length;
      if (!a) {
        issue('missing-measure', location, e.notes.map(pitch), null);
      } else {
        const expectedBorder = border(e, ref.source);
        const actualBorder = border(a, result.source);
        if (!equal(expectedBorder, actualBorder)) issue('barline', location, expectedBorder, actualBorder);
      }
      const lyricDiffs = [];
      let eIndex = -1;
      let aIndex = -1;
      for (const [en, an] of align(e.notes, a?.notes ?? [], (l, r) =>
        (equal(pitch(l), pitch(r)) ? 0 : 1.1) + (equal(rhythm(l), rhythm(r)) ? 0 : .2))) {
        const noteLocation = { ...location, noteOffset: en?.sourceRange?.from };
        if (en && an) {
          for (const [category, left, right] of [
            ['pitch', pitch(en), pitch(an)], ['octave', octave(en), octave(an)],
            ['duration', rhythm(en), rhythm(an)], ['mark', mark(en), mark(an)],
            ['beam', eBeam.get(en), aBeam.get(an)], ['slur-endpoint', eSlurs.get(en), aSlurs.get(an)],
          ]) if (!equal(left, right)) issue(category, noteLocation, left, right);
        } else if (a) {
          issue(en ? 'missing-note' : 'extra-note', noteLocation, en && pitch(en), an && pitch(an));
        }
        if (!ref.lyrics) continue;
        const eSings = en && sounding(en);
        const aSings = an && sounding(an);
        if (eSings) eIndex += 1;
        if (aSings) aIndex += 1;
        const expectedVerses = verses(e);
        const actualVerses = a ? verses(a) : [];
        for (let verse = 0; verse < Math.max(expectedVerses.length, actualVerses.length); verse += 1) {
          const l = eSings ? expectedVerses[verse]?.syllables[eIndex] : undefined;
          const read = aSings ? actualVerses[verse]?.syllables[aIndex] : undefined;
          const r = l || !read?.isPlaceholder ? read : undefined;
          if (l) {
            totals.lyrics += 1;
            totals.correctLyrics += Number(equal(l, r));
            totals.correctLyricsWithoutPunctuation += Number(equal(strip(l), strip(r)));
          } else if (r) totals.extraLyrics += 1;
          if (!equal(l, r)) lyricDiffs.push({ where: { ...noteLocation, verse: verse + 1 }, l, r });
        }
      }
      const correct = errors.length === before && Boolean(recognized?.score);
      totals.correct += Number(correct);
      measureResults[e.number] = correct;
      for (const item of lyricDiffs) issue('lyric', item.where, item.l, item.r);
    }
  }
  if (ref.scope === 'page' && recognized?.score) {
    for (const key of ['key', 'timeSignature', 'tempo']) {
      const e = reference.score.metadata[key];
      const a = recognized.score.metadata[key];
      if (!equal(e, a)) issue(key, {}, e, a);
    }
  }
  return { totals, measureResults, errors, diagnostics: recognized?.errors ?? [], referenceDiagnostics: reference.errors };
}
