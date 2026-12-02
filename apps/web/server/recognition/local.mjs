import { protectedMeasureIndexes, recognizePrintedGroups } from './printed-repair.mjs';
import { access, readFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { basename, dirname, join, resolve } from 'node:path';
import { spawn } from 'node:child_process';

const EXPERIMENT = fileURLToPath(new URL('../../../../experiments/jianpu-omr/', import.meta.url));
const engineFile = () => resolve(process.env.JIANPU_OMR_MODULE || EXPERIMENT + 'vendor/jpeditor/dist-cli/omr.js');
const python = () => process.env.JIANPU_OMR_PYTHON || EXPERIMENT + '.venv/bin/python';

const fingerprint = async files => {
  const hash = createHash('sha256');
  for (const file of files) hash.update(await readFile(file));
  return hash.digest('hex');
};

async function exists(file) {
  try { await access(file); return true; } catch { return false; }
}

async function engineFingerprint() {
  const entry = engineFile();
  const dict = 'ppocrv6_dict.txt';
  for (const dir of [process.env.OMR_MODELS, join(dirname(entry), 'models'),
    join(dirname(entry), '..', 'public', 'redist', 'ocr')].filter(Boolean)) {
    if (await exists(join(dir, dict))) {
      const files = [dict, 'ch_PP-OCRv4_det_infer.onnx', 'ch_PP-OCRv6_small_rec_infer.onnx'].map(file => join(dir, file));
      if ((await Promise.all(files.map(exists))).every(Boolean)) return fingerprint([entry, ...files]);
      break;
    }
  }
  return fingerprint([entry]);
}

export async function getLocalStatus() {
  return {
    local: await exists(engineFile()),
    geometry: await exists(python()) && await exists(EXPERIMENT + 'recognition_input.py'),
  };
}

export async function getConfiguredModel() {
  const file = process.env.JIANPU_OMR_DOT_MODEL;
  if (!file) return null;
  const name = basename(file);
  try {
    const bytes = await readFile(file);
    const model = JSON.parse(bytes);
    const ready = model.version === 1 && model.weights?.length === 240 && Array.isArray(model.weights) &&
      model.weights.every(Number.isFinite) && Number.isFinite(model.bias) && Number.isFinite(model.margin);
    return { name, hash: ready ? createHash('sha256').update(bytes).digest('hex') : null };
  } catch {
    return { name, hash: null };
  }
}

function runPython(script, input) {
  return new Promise((done) => {
    const child = spawn(python(), ['-B', script],
    { cwd: EXPERIMENT, stdio: ['pipe', 'pipe', 'ignore'], timeout: 8000 });
    let output = '';
    child.stdout.setEncoding('utf8').on('data', chunk => { output += chunk; });
    child.stdin.on('error', () => {});
    child.on('error', () => done(null));
    child.on('close', code => {
      try { done(code === 0 ? JSON.parse(output) : null); } catch { done(null); }
    });
    child.stdin.end(input);
  });
}

const octaveText = n => n < 0 ? ','.repeat(-n) : "'".repeat(n);
const center = note => note.bbox.x + note.bbox.w / 2;

function geometryNotes(row) {
  return [...row.source.matchAll(/(\(?)([0-7])([',]*)(\)?)/g)].map(match => ({
    digit: Number(match[2]), octave: match[3].startsWith(',') ? -match[3].length : match[3].length,
    slurStart: Number(Boolean(match[1])), slurStop: Number(Boolean(match[4])),
  }));
}

function serialize(row, geometry, globalIssues, slurState, contrast, printed, pairedTies) {
  const notes = row.nums;
  const issues = new Set();
  if (geometry?.flags.length) issues.add('点线检测存在疑点，请对照原图。');
  const detected = geometry && geometry.flags.every(flag => flag === 'fragmented-arc') ? geometryNotes(geometry) : null;
  const matched = detected?.length === notes.length && detected.every((note, i) => note.digit === notes[i].digit);
  const hasOcrArc = notes.some(note => note.slurStart || note.tieStart || note.tuplet);
  const geometryArc = !contrast && matched && !hasOcrArc && detected.some(note => note.slurStart);
  if (geometryArc) issues.add('几何检测补出了圆滑线，请核对起止音。');
  if (notes.some(note => note.bbox.h < 16)) issues.add('原图音符较小，建议检查音高、时值和圆滑线。');
  const doubles = new Set(row.doubleBarXs);
  if (row.finalBarline && row.barlineXs.length) doubles.add(row.barlineXs.at(-1));
  const widths = notes.map(note => note.bbox.w).sort((a, b) => a - b);
  const width = widths[Math.floor(widths.length / 2)];
  const bars = row.barlineXs.filter((x, i, all) =>
    !(doubles.has(all[i + 1]) && all[i + 1] - x < width * 0.7));
  const recovered = contrast ? recoverArches(notes, contrast.curves, slurState.open) : null;
  if (recovered?.starts.size) issues.add('从原图补出了连续弧线，请核对起止音。');
  const tokens = [];
  let bar = 0;
  let slur = slurState.open;
  let previous = null;
  const lyrics = [];
  for (const [i, note] of notes.entries()) {
    while (bars[bar] < center(note)) {
      const double = doubles.has(bars[bar]);
      if ((!contrast || tokens.length || double) && !tokens.at(-1)?.endsWith('||')) tokens.push(double ? '||' : '|');
      bar += 1;
      previous = null;
    }
    if (note.digit < 0 || note.digit > 7) {
      issues.add('发现无法直接转写的音符，请参照原图补录。');
      continue;
    }
    if (note.timeChange) globalIssues.add('原图有中途变拍，请核对拍号及相应小节。');
    const tieStart = pairedTies.starts.has(note) || (contrast && note.tieStart);
    const tieStop = pairedTies.stops.has(note) || (contrast && note.tieStop);
    if (tieStart || tieStop || note.tieStart || note.tieStop) {
      issues.add(tieStart || tieStop ? '同音弧线暂保留为圆滑线，请核对是否为延音线。'
        : '原图有同音延音线，请对照原图校改。');
    }
    if (note.tuplet || note.endingStart || note.endingStop) {
      issues.add('原图有连音符或房子记号，请对照原图校改。');
    }
    if (note.repeatForward && tokens.at(-1) === '|') tokens.pop();
    if (note.repeatForward) tokens.push(tokens.at(-1) === ':||' ? tokens.pop() + ':' : '||:');
    if (matched && detected[i].octave !== note.octave) issues.add('两种本地方法读出的八度不同，请核对上下方的点。');
    if (!note.inIntro && note.digit !== 0) lyrics.push(note.lyrics ?? []);
    const start = !slur && Boolean(note.slurStart || tieStart || recovered?.starts.has(i) || (geometryArc && detected[i].slurStart));
    if (start) slur = true;
    const end = slur && Boolean(note.slurStop || tieStop || recovered?.stops.has(i) || (geometryArc && detected[i].slurStop));
    if (end) slur = false;
    const grace = note.grace?.[0];
    const prefix = grace && grace.digit > 0 && grace.digit <= 7
      ? '^' + grace.digit + octaveText(grace.octave) + (grace.div > 1 ? '//' : '/')
      : note.ornament === 'lower-mordent' ? '~.' : note.ornament === 'upper-mordent' ? '~' : '';
    const accidental = note.accidental === 'sharp' ? '#' : note.accidental === 'flat' ? 'b' : '';
    if (note.accidental === 'natural' || note.div > 2 || note.dot > 1 || note.grace?.length > 1) {
      issues.add('原图有超出当前语法的修饰记号，请核对近似转写。');
    }
    const short = note.articulation === 'staccato' && !slur && !end && !prefix && !note.augment ? '!' : '';
    const token = (note.introStart ? '[' : '') + (start ? '(' : '') + prefix + accidental + note.digit + octaveText(note.octave)
      + '/'.repeat(Math.min(note.div, 2)) + (note.dot ? '.' : '') + short + (end ? ')' : '');
    if (previous?.div && note.div && shareBeam(previous, note, width, contrast?.beams ?? printed?.beams)) {
      tokens[tokens.length - 1] += token;
    } else {
      tokens.push(token);
    }
    for (let n = 0; n < note.augment; n += 1) tokens.push('-');
    if (note.introEnd) tokens[tokens.length - 1] += ']';
    if (note.repeatBackward) tokens.push(':||');
    previous = note.augment || note.repeatBackward ? null : note;
  }
  for (const x of bars.slice(bar)) {
    if (!tokens.at(-1)?.endsWith('||')) tokens.push(doubles.has(x) ? '||' : '|');
  }
  slurState.open = slur;
  return { text: tokens.join(' '), issues: [...issues], lyrics };
}

function sourceRows(rows) {
  const verses = Math.max(0, ...rows.flatMap(row => row.lyrics.map(note => note.length)));
  const lyricsByRow = rows.map(() => []);
  for (let verse = 0; verse < verses; verse += 1) {
    const groups = rows.map(row => row.lyrics.map(note => {
      const clean = note[verse]?.replace(/[\s()_]/gu, '') ?? '';
      const letters = clean.replace(/\p{P}/gu, punctuation => punctuation === '-' ? punctuation : '');
      if (!letters) return '_';
      return letters.length > 1 ? '(' + clean + ')' : clean;
    }));
    // 同段号的 C 行由解析器依序拼接。有后续歌词时，保留本行尾部的空位。
    let end = groups.length - 1;
    while (end >= 0 && groups[end].every(token => token === '_')) end -= 1;
    if (end < 0) continue;
    while (groups[end].at(-1) === '_') groups[end].pop();
    const tag = verse ? `C${verse + 1}` : 'C';
    for (let i = 0; i <= end; i += 1) {
      if (groups[i].length) lyricsByRow[i].push(tag + ' ' + groups[i].join(' '));
    }
  }
  return rows.flatMap((row, i) => ['Q ' + row.text, ...lyricsByRow[i]]);
}

function recoverArches(notes, curves, open) {
  const starts = new Set();
  const stops = new Set();
  const occupied = notes.map(note => {
    const startsHere = note.slurStart || note.tieStart;
    const stopsHere = note.slurStop || note.tieStop;
    const claimed = open || startsHere || stopsHere || note.tuplet || note.grace?.length;
    open = (open || startsHere) && !stopsHere;
    return Boolean(claimed);
  });
  const closest = (x, bottom) => {
    let index = -1;
    let distance = Infinity;
    for (const [i, note] of notes.entries()) {
      if (!note.digit || occupied[i]) continue;
      const gap = note.bbox.y - bottom;
      const dx = Math.abs(center(note) - x);
      if (dx < distance && dx <= note.bbox.h * .65 && gap >= note.bbox.h * .2 && gap <= note.bbox.h * 2.2) {
        index = i;
        distance = dx;
      }
    }
    return index;
  };
  for (const [left, bottom, right] of curves) {
    const start = closest(left, bottom);
    const stop = closest(right, bottom);
    if (start < 0 || stop <= start || occupied.slice(start, stop + 1).some(Boolean)) continue;
    starts.add(start);
    stops.add(stop);
    occupied.fill(true, start, stop + 1);
  }
  return { starts, stops };
}

/** 有减时线几何时按原图分组；几何缺失或为空时才退回音符间距猜测。 */
export function shareBeam(previous, note, width, beams) {
  if (!beams?.length) return note.bbox.x - (previous.bbox.x + previous.bbox.w) <= width * 0.85;
  const previousX = center(previous);
  const nextX = center(note);
  const previousBottom = previous.bbox.y + previous.bbox.h;
  const nextBottom = note.bbox.y + note.bbox.h;
  return beams.some(([left, leftY, right, rightY = leftY]) => {
    if (left > previousX || right < nextX || left >= right) return false;
    if (leftY === rightY) {
      const bottom = Math.max(previousBottom, nextBottom);
      const height = Math.max(previous.bbox.h, note.bbox.h);
      return leftY >= bottom - 2 && leftY <= bottom + height * .75;
    }
    const yAt = x => leftY + (rightY - leftY) * (x - left) / (right - left);
    const previousGap = yAt(previousX) - previousBottom;
    const nextGap = yAt(nextX) - nextBottom;
    return previousGap >= -2 && previousGap <= previous.bbox.h * .75
      && nextGap >= -2 && nextGap <= note.bbox.h * .75;
  });
}

function pairedSamePitchArches(rows, edgeCurves = []) {
  const notes = rows.flatMap(row => row.nums);
  const starts = new Set();
  const stops = new Set();
  for (const [i, note] of notes.entries()) {
    const next = notes[i + 1];
    if (!note.tieStart || !next?.tieStop || !note.digit || note.digit !== next.digit
        || note.octave !== next.octave || note.accidental !== next.accidental) continue;
    starts.add(note);
    stops.add(next);
  }
  const hasMark = note => Boolean(note.slurStart || note.slurStop || note.tieStart || note.tieStop);
  for (let i = 1; i < rows.length; i += 1) {
    const endRow = rows[i - 1];
    const from = endRow.nums.at(-1);
    const to = rows[i].nums[0];
    const bar = endRow.barlineXs.at(-1);
    if (!from.digit || from.digit !== to.digit || from.octave !== to.octave
        || from.accidental !== to.accidental || hasMark(from) || hasMark(to)
        || !bar || bar <= center(from)) continue;
    const above = (note, bottom) => {
      const gap = note.bbox.y - bottom;
      return gap >= note.bbox.h * .2 && gap <= note.bbox.h * 1.4;
    };
    const outgoing = edgeCurves.some(([left, bottom, right, rising]) => rising && above(from, bottom)
      && Math.abs(left - center(from)) <= from.bbox.h * .5 && Math.abs(right - bar) <= from.bbox.h * .5);
    const incoming = edgeCurves.some(([left, bottom, right, rising]) => !rising && above(to, bottom)
      && left <= center(to) - to.bbox.h * .4 && Math.abs(right - center(to)) <= to.bbox.h * .5);
    if (outgoing && incoming) {
      starts.add(from);
      stops.add(to);
    }
  }
  return { starts, stops };
}

const headerTexts = score => (score.headerRegions ?? []).map(region => region.text.trim());
const keyMark = /^1\s*[=＝]\s*([A-G])\s*([#♯b♭]?)$/i;
const quarterMark = /^♩\s*[=＝]\s*(\d{2,3})$/;

function recheckPrintedText(score, alternate) {
  if (score.rows.length !== alternate.rows.length) return false;
  const matchPosition = (note, other) => Math.abs(center(note) - center(other)) <= note.bbox.h * .5
    && Math.abs(note.bbox.y - other.bbox.y) <= note.bbox.h * .5;
  if (!score.rows.every((row, i) => row.nums[0] && alternate.rows[i].nums[0]
      && Math.abs(row.nums[0].bbox.y - alternate.rows[i].nums[0].bbox.y) <= row.nums[0].bbox.h * .75)) return false;
  const baseRegions = headerTexts(score);
  const alternateKey = headerTexts(alternate).find(text => keyMark.test(text));
  if (alternateKey && baseRegions.includes(alternateKey) && !score.tempo) {
    const speed = alternate.headerRegions.find(region => quarterMark.test(region.text.trim()));
    if (speed) score.headerRegions.push(speed);
  }

  const han = /\p{Script=Han}/u;
  const primary = rows => rows.flatMap(row => row.nums.map(note => note.lyrics?.[0] ?? '')).filter(Boolean);
  const originalLyrics = primary(score.rows);
  if (!originalLyrics.length || originalLyrics.filter(text => han.test(text)).length < originalLyrics.length * .85) return true;
  for (const [i, row] of score.rows.entries()) {
    const original = primary([row]);
    const readAgain = primary([alternate.rows[i]]);
    if (original.length < 2 || !original.some(text => /^[a-z]+$/u.test(text))
        || readAgain.length !== original.length || !readAgain.every(text => han.test(text))) continue;
    const alternateNotes = alternate.rows[i].nums.filter(note => note.lyrics?.[0]);
    const pairs = alternateNotes.map(other => [row.nums.find(note => note.digit === other.digit
      && note.octave === other.octave && matchPosition(note, other)), other]);
    if (pairs.some(([note]) => !note) || new Set(pairs.map(([note]) => note)).size !== alternateNotes.length) continue;
    for (const note of row.nums) {
      if (note.lyrics?.[0]) note.lyrics = ['', ...note.lyrics.slice(1)];
    }
    for (const [note, other] of pairs) note.lyrics = [other.lyrics[0], ...(note.lyrics ?? []).slice(1)];
  }
  return true;
}

function scoreMetadata(score) {
  const regions = headerTexts(score);
  const key = regions.map(text => keyMark.exec(text)).find(Boolean);
  const tempo = regions.map(text => quarterMark.exec(text)).find(Boolean);
  const tonic = key ? key[1].toUpperCase() + key[2].replace('♯', '#').replace('♭', 'b') : score.key;
  const quarterTempo = score.tempoBeat
    ? score.tempoBeat.num === 1 && score.tempoBeat.den === 4 && score.tempo
    : tempo?.[1];
  return [
    score.title && '标题：' + score.title.replace(/[\r\n]/g, ' '),
    tonic && '调号：' + tonic,
    score.beats && score.beatType && `拍号：${score.beats}/${score.beatType}`,
    quarterTempo && '速度：' + quarterTempo,
  ].filter(Boolean);
}

function interiorBars(rows) {
  let count = 0;
  for (const row of rows) {
    if (row.nums.length < 2) continue;
    const first = center(row.nums[0]);
    const last = center(row.nums.at(-1));
    count += row.barlineXs.filter(x => x > first && x < last).length;
  }
  return count;
}

export async function recognize(image, height, { includeBoxes = false } = {}) {
  const status = await getLocalStatus();
  if (!status.local) throw new Error('本地识谱服务尚未安装，请按实验页说明启用。');
  const { recognizeMusicppDetailed } = await import(pathToFileURL(engineFile()).href);
  const model = process.env.JIANPU_OMR_DOT_MODEL;
  const [detail, prepared, omr, rules, modelHash] = await Promise.all([
    recognizeMusicppDetailed(image, 'image/png'),
    status.geometry ? runPython('recognition_input.py', image) : null,
    engineFingerprint(),
    fingerprint([fileURLToPath(import.meta.url), fileURLToPath(new URL('./printed-repair.mjs', import.meta.url)),
      ...['recognition_input.py', 'local.py', 'calibration/dots.py'].map(file => EXPERIMENT + file)]),
    model ? fingerprint([resolve(model)]) : null,
  ]);
  let { score } = detail;
  const geometry = prepared?.geometry;
  let contrast;
  const issues = new Set();
  if (prepared?.contrast) {
    const enhanced = await recognizeMusicppDetailed(Buffer.from(prepared.contrast.image, 'base64'), 'image/png')
      .catch(() => null);
    if (enhanced && enhanced.score.rows.length >= score.rows.length &&
        interiorBars(enhanced.score.rows) > interiorBars(score.rows)) {
      score = enhanced.score;
      contrast = prepared.contrast;
    }
  }
  const detectedRows = score.rows.filter(row => row.nums.length);
  if (!detectedRows.length) throw new Error('没有找到清晰的简谱行。请裁去边框或换一张清晰图片。');
  if (!geometry) issues.add('几何复核暂不可用，当前初稿来自本地 OMR。');
  let printed;
  let alternateRows;
  if (!contrast && prepared?.printed && !score.tempo && headerTexts(score).some(text => keyMark.test(text))) {
    const alternate = await recognizeMusicppDetailed(Buffer.from(prepared.printed.image, 'base64'), 'image/png')
      .catch(() => null);
    if (alternate && recheckPrintedText(score, alternate.score)) {
      printed = prepared.printed;
      alternateRows = alternate.score.rows.filter(row => row.nums.length);
    }
  }
  const rows = recognizePrintedGroups(detectedRows, prepared?.printed?.parentheses, { alternateRows, geometry });
  if (model) {
    const notes = rows.flatMap(row => row.nums).filter(note => note.digit > 0 && note.digit <= 7 && note.octave === 0);
    const octaves = await runPython('calibration/dots.py', JSON.stringify({
      model: resolve(model),
      image: image.toString('base64'),
      boxes: notes.map(note => note.bbox),
    }));
    if (!Array.isArray(octaves) || octaves.length !== notes.length) throw new Error('低八度点候选模型运行失败。');
    for (const [i, octave] of octaves.entries()) {
      if (octave !== null && notes[i].octave !== octave) {
        notes[i].octave = octave;
        issues.add('低八度点候选模型调整了八度，请对照原图核对。');
      }
    }
  }
  const pairedTies = pairedSamePitchArches(rows, printed?.edge_curves);
  const slurState = { open: false };
  // 印刷谱文字复核不一定触发，但减时线几何仍可用于恢复 Beam 分组。
  const beamSource = printed ?? prepared?.printed;
  const serialized = rows.map((row, i) => {
    const g = geometry?.length === rows.length ? geometry[i] : null;
    const y = (row.topY + row.bottomY) / 2;
    return serialize(row, g && Math.abs(g.center_y - y) < g.height * 2 ? g : null, issues, slurState, contrast, beamSource, pairedTies);
  });
  return {
    source: ['---', ...scoreMetadata(score), '---', '', ...sourceRows(serialized)].join('\n'),
    engine: { omr, rules, geometry: Boolean(geometry), model: modelHash },
    issues: [...issues],
    ...(includeBoxes ? { noteBoxes: rows.map(row => row.nums.map(note =>
      ({ digit: note.digit, octave: note.octave, box: note.bbox }))) } : {}),
    rows: serialized.map((row, i) => {
      const nums = rows[i].nums;
      const h = Math.max(...nums.map(note => note.bbox.h));
      const top = Math.min(...nums.map(note => note.bbox.y));
      const bottom = Math.max(...nums.map(note => note.bbox.y + note.bbox.h));
      const previous = rows[i - 1]?.bottomY ?? 0;
      const next = rows[i + 1]?.topY ?? height;
      return {
        top: Math.max(0, Math.min(top, Math.max(previous, top - 2.4 * h))) / height,
        bottom: Math.min(height, Math.max(bottom, Math.min(next, bottom + 1.5 * h))) / height,
        issues: row.issues,
        protectedMeasures: protectedMeasureIndexes(rows[i]),
      };
    }),
  };
}
