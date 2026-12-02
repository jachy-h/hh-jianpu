import { readFile, writeFile } from 'node:fs/promises';
import { recognizeMusicppDetailed } from './vendor/jpeditor/dist-cli/omr.js';

function rowToSource(row) {
  const tokens = [];
  let nextBar = 0;
  const doubleBars = new Set(row.doubleBarXs);
  if (row.finalBarline && row.barlineXs.length) doubleBars.add(row.barlineXs.at(-1));
  // The engine exposes both physical strokes and labels their right edge.
  const noteWidths = row.nums.map((note) => note.bbox.w).sort((a, b) => a - b);
  const medianWidth = noteWidths[Math.floor(noteWidths.length / 2)];
  const bars = row.barlineXs.filter((x, i, all) =>
    !(doubleBars.has(all[i + 1]) && all[i + 1] - x < medianWidth * 0.7));
  for (const note of row.nums) {
    const center = note.bbox.x + note.bbox.w / 2;
    while (bars[nextBar] < center) {
      tokens.push(doubleBars.has(bars[nextBar]) ? '||' : '|');
      nextBar += 1;
    }
    const grace = (note.grace ?? []).map((n) =>
      '^' + n.digit + octave(n.octave) + '/'.repeat(n.div)).join('');
    // Compare geometry of both arc types. The production serializer needs to
    // retain the distinction between slurs and same-note ties.
    const opens = (note.slurStart ?? 0) + Number(Boolean(note.tieStart));
    const closes = (note.slurStop ?? 0) + Number(Boolean(note.tieStop));
    const accidental = { sharp: '#', flat: 'b' }[note.accidental] ?? '';
    tokens.push('('.repeat(opens) + grace + accidental + note.digit + octave(note.octave)
      + '/'.repeat(note.div) + '.'.repeat(note.dot) + ')'.repeat(closes));
    for (let i = 0; i < note.augment; i += 1) tokens.push('-');
  }
  for (const x of bars.slice(nextBar)) tokens.push(doubleBars.has(x) ? '||' : '|');
  return tokens.join(' ');
}

function octave(steps) {
  return steps >= 0 ? "'".repeat(steps) : ','.repeat(-steps);
}

const cases = [];
for (const file of ['manifest.json', 'print.json', 'print-dense.json']) {
  cases.push(...JSON.parse(await readFile(new URL(file, import.meta.url), 'utf8')));
}
const results = [];
for (const item of cases) {
  const image = await readFile(new URL('samples/' + item.file, import.meta.url));
  const start = performance.now();
  const mime = item.file.endsWith('.jpg') ? 'image/jpeg' : 'image/png';
  const { score } = await recognizeMusicppDetailed(image, mime);
  const seconds = (performance.now() - start) / 1000;
  const rows = score.rows.map(rowToSource);
  results.push({ ...item, jpeditor_rows: rows, seconds, score });
  process.stderr.write(`${item.file} ${seconds.toFixed(3)} sec, ${rows.length} rows\n`);
}
await writeFile(new URL('results/jpeditor.json', import.meta.url), JSON.stringify(results, null, 2) + '\n');
