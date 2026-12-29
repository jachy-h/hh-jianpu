// 把 jpeditor 的 RecognizedScore 写成 hh-jianpu 源码。
//
// 移植自 experiments/jianpu-omr/eval/local.mjs 的 serialize / sourceRows / scoreMetadata，
// 包含几何复核（小节线、八度点、弧线）、对比度候选、印刷谱减时线与括号乐句的融合。
import type { JpNum, RecognizedScore, StaffRow } from "../engine/types";
import type { GeometryRow } from "../geometry/recognize";
import type { ContrastCandidate, PrintedCandidate } from "../geometry/candidates";
import type { AnnotatedNum } from "./printed-repair";

const octaveText = (n: number) => (n < 0 ? ",".repeat(-n) : "'".repeat(n));
const center = (note: JpNum) => note.bbox.x + note.bbox.w / 2;
const last = <T,>(items: readonly T[]): T | undefined => items[items.length - 1];

export interface SerializedRow {
  readonly text: string;
  readonly issues: readonly string[];
  readonly lyrics: readonly (readonly string[])[];
}

export interface SerializedScore {
  readonly source: string;
  readonly rows: SerializedRow[];
  readonly issues: string[];
}

export interface SerializeState {
  /** 跨行圆滑线的状态。 */
  open: boolean;
}

export interface PairedTies {
  readonly starts: ReadonlySet<JpNum>;
  readonly stops: ReadonlySet<JpNum>;
}

export interface SerializeContext {
  readonly geometry?: GeometryRow[];
  readonly contrast?: ContrastCandidate;
  readonly printed?: PrintedCandidate;
  readonly pairedTies?: PairedTies;
}

interface GeometryNote {
  digit: number;
  octave: number;
  slurStart: number;
  slurStop: number;
}

function geometryNotes(row: GeometryRow): GeometryNote[] {
  return [...row.source.matchAll(/(\(?)([0-7])([',]*)(\)?)/g)].map((match) => ({
    digit: Number(match[2]),
    octave: match[3].startsWith(",") ? -match[3].length : match[3].length,
    slurStart: Number(Boolean(match[1])),
    slurStop: Number(Boolean(match[4])),
  }));
}

/** 有减时线几何时按原图分组；几何缺失或为空时才退回音符间距猜测。 */
export function shareBeam(
  previous: JpNum,
  note: JpNum,
  width: number,
  beams?: readonly (readonly number[])[],
): boolean {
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
      return leftY >= bottom - 2 && leftY <= bottom + height * 0.75;
    }
    const yAt = (x: number) => leftY + (rightY - leftY) * (x - left) / (right - left);
    const previousGap = yAt(previousX) - previousBottom;
    const nextGap = yAt(nextX) - nextBottom;
    return previousGap >= -2 && previousGap <= previous.bbox.h * 0.75
      && nextGap >= -2 && nextGap <= note.bbox.h * 0.75;
  });
}

/** 对比度候选里独立找到的连续弧线，落回音符起止。 */
function recoverArches(notes: JpNum[], curves: readonly (readonly number[])[], open: boolean) {
  const starts = new Set<number>();
  const stops = new Set<number>();
  let isOpen = open;
  const occupied = notes.map((note) => {
    const startsHere = note.slurStart || note.tieStart;
    const stopsHere = note.slurStop || note.tieStop;
    const claimed = isOpen || startsHere || stopsHere || note.tuplet || note.grace?.length;
    isOpen = Boolean((isOpen || startsHere) && !stopsHere);
    return Boolean(claimed);
  });
  const closest = (x: number, bottom: number) => {
    let index = -1;
    let distance = Infinity;
    for (const [i, note] of notes.entries()) {
      if (!note.digit || occupied[i]) continue;
      const gap = note.bbox.y - bottom;
      const dx = Math.abs(center(note) - x);
      if (dx < distance && dx <= note.bbox.h * 0.65 && gap >= note.bbox.h * 0.2 && gap <= note.bbox.h * 2.2) {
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

/** 跨行的同音延音线：由印刷谱边缘弧线确认。 */
export function pairedSamePitchArches(rows: StaffRow[], edgeCurves: readonly (readonly [number, number, number, boolean])[] = []): PairedTies {
  const notes = rows.flatMap((row) => row.nums);
  const starts = new Set<JpNum>();
  const stops = new Set<JpNum>();
  for (const [i, note] of notes.entries()) {
    const next = notes[i + 1];
    if (!note.tieStart || !next?.tieStop || !note.digit || note.digit !== next.digit
        || note.octave !== next.octave || note.accidental !== next.accidental) continue;
    starts.add(note);
    stops.add(next);
  }
  const hasMark = (note: JpNum) => Boolean(note.slurStart || note.slurStop || note.tieStart || note.tieStop);
  for (let i = 1; i < rows.length; i += 1) {
    const endRow = rows[i - 1];
    const from = endRow.nums[endRow.nums.length - 1];
    const to = rows[i].nums[0];
    const bar = endRow.barlineXs[endRow.barlineXs.length - 1];
    if (!from.digit || from.digit !== to.digit || from.octave !== to.octave
        || from.accidental !== to.accidental || hasMark(from) || hasMark(to)
        || !bar || bar <= center(from)) continue;
    const above = (note: JpNum, bottom: number) => {
      const gap = note.bbox.y - bottom;
      return gap >= note.bbox.h * 0.2 && gap <= note.bbox.h * 1.4;
    };
    const outgoing = edgeCurves.some(([left, bottom, right, rising]) => rising && above(from, bottom)
      && Math.abs(left - center(from)) <= from.bbox.h * 0.5 && Math.abs(right - bar) <= from.bbox.h * 0.5);
    const incoming = edgeCurves.some(([left, bottom, right, rising]) => !rising && above(to, bottom)
      && left <= center(to) - to.bbox.h * 0.4 && Math.abs(right - center(to)) <= to.bbox.h * 0.5);
    if (outgoing && incoming) {
      starts.add(from);
      stops.add(to);
    }
  }
  return { starts, stops };
}

function serializeRow(
  row: StaffRow,
  geometry: GeometryRow | null,
  globalIssues: Set<string>,
  state: SerializeState,
  context: SerializeContext,
): SerializedRow {
  const notes = row.nums as AnnotatedNum[];
  const { contrast, printed, pairedTies } = context;
  const issues = new Set<string>();
  if (geometry?.flags.length) issues.add("点线检测存在疑点，请对照原图。");
  const detected = geometry && geometry.flags.every((flag) => flag === "fragmented-arc") ? geometryNotes(geometry) : null;
  const matched = detected?.length === notes.length && detected.every((note, i) => note.digit === notes[i].digit);
  const hasOcrArc = notes.some((note) => note.slurStart || note.tieStart || note.tuplet);
  const geometryArc = !contrast && matched && !hasOcrArc && detected!.some((note) => note.slurStart);
  if (geometryArc) issues.add("几何检测补出了圆滑线，请核对起止音。");
  if (notes.some((note) => note.bbox.h < 16)) issues.add("原图音符较小，建议检查音高、时值和圆滑线。");

  const doubles = new Set(row.doubleBarXs ?? []);
  if (row.finalBarline && row.barlineXs.length) doubles.add(last(row.barlineXs)!);
  const widths = notes.map((note) => note.bbox.w).sort((a, b) => a - b);
  const width = widths[Math.floor(widths.length / 2)] ?? 0;
  const bars = row.barlineXs.filter((x, i, all) =>
    !(doubles.has(all[i + 1]) && all[i + 1] - x < width * 0.7));

  const recovered = contrast ? recoverArches(notes, contrast.curves, state.open) : null;
  if (recovered?.starts.size) issues.add("从原图补出了连续弧线，请核对起止音。");

  const tokens: string[] = [];
  let bar = 0;
  let slur = state.open;
  let previous: JpNum | null = null;
  const lyrics: string[][] = [];

  for (const [i, note] of notes.entries()) {
    while ((bars[bar] ?? Infinity) < center(note)) {
      const double = doubles.has(bars[bar]);
      if ((!contrast || tokens.length || double) && !last(tokens)?.endsWith("||")) tokens.push(double ? "||" : "|");
      bar += 1;
      previous = null;
    }
    if (note.digit < 0 || note.digit > 7) {
      issues.add("发现无法直接转写的音符，请参照原图补录。");
      continue;
    }
    if (note.timeChange) globalIssues.add("原图有中途变拍，请核对拍号及相应小节。");
    const tieStart = Boolean(pairedTies?.starts.has(note) || (contrast && note.tieStart));
    const tieStop = Boolean(pairedTies?.stops.has(note) || (contrast && note.tieStop));
    if (tieStart || tieStop || note.tieStart || note.tieStop) {
      issues.add(tieStart || tieStop ? "原图同音延音弧线已写成括号同音组，按同音连线处理，请核对起止音。"
        : "原图有同音延音线，请对照原图校改。");
    }
    if (note.tuplet || note.endingStart || note.endingStop) {
      issues.add("原图有连音符或房子记号，请对照原图校改。");
    }
    if (note.repeatForward && last(tokens) === "|") tokens.pop();
    if (note.repeatForward) tokens.push(last(tokens) === ":||" ? tokens.pop() + ":" : "||:");
    if (matched && detected![i].octave !== note.octave) issues.add("两种本地方法读出的八度不同，请核对上下方的点。");
    if (!note.inIntro && note.digit !== 0) lyrics.push([...(note.lyrics ?? [])]);
    const start = !slur && Boolean(note.slurStart || tieStart || recovered?.starts.has(i) || (geometryArc && detected![i].slurStart));
    if (start) slur = true;
    const end = slur && Boolean(note.slurStop || tieStop || recovered?.stops.has(i) || (geometryArc && detected![i].slurStop));
    if (end) slur = false;

    const grace = note.grace?.[0];
    const prefix = grace && grace.digit > 0 && grace.digit <= 7
      ? "^" + grace.digit + octaveText(grace.octave) + (grace.div > 1 ? "//" : "/")
      : note.ornament === "lower-mordent" ? "~." : note.ornament === "upper-mordent" ? "~" : "";
    const accidental = note.accidental === "sharp" ? "#" : note.accidental === "flat" ? "b" : "";
    if (note.accidental === "natural" || note.div > 3 || note.dot > 1 || (note.grace?.length ?? 0) > 1) {
      issues.add("原图有超出当前语法的修饰记号，请核对近似转写。");
    }
    const short = note.articulation === "staccato" && !slur && !end && !prefix && !note.augment ? "!" : "";
    const token = (note.introStart ? "[" : "") + (start ? "(" : "") + prefix + accidental + note.digit + octaveText(note.octave)
      + "/".repeat(Math.min(note.div, 3)) + (note.dot ? "." : "") + short + (end ? ")" : "");
    if (previous?.div && note.div && shareBeam(previous, note, width, contrast?.beams ?? printed?.beams)) {
      tokens[tokens.length - 1] += token;
    } else {
      tokens.push(token);
    }
    for (let n = 0; n < note.augment; n += 1) tokens.push("-");
    if (note.introEnd) tokens[tokens.length - 1] += "]";
    if (note.repeatBackward) tokens.push(":||");
    previous = note.augment || note.repeatBackward ? null : note;
  }

  for (const x of bars.slice(bar)) {
    if (!last(tokens)?.endsWith("||")) tokens.push(doubles.has(x) ? "||" : "|");
  }
  state.open = slur;
  return { text: tokens.join(" "), issues: [...issues], lyrics };
}

function sourceRows(rows: SerializedRow[]): string[] {
  const verses = Math.max(0, ...rows.flatMap((row) => row.lyrics.map((note) => note.length)));
  const lyricsByRow = rows.map(() => [] as string[]);
  for (let verse = 0; verse < verses; verse += 1) {
    const groups = rows.map((row) => row.lyrics.map((note) => {
      const clean = note[verse]?.replace(/[\s()_]/gu, "") ?? "";
      const letters = clean.replace(/\p{P}/gu, (punctuation) => punctuation === "-" ? punctuation : "");
      if (!letters) return "_";
      return letters.length > 1 ? "(" + clean + ")" : clean;
    }));
    // 同段号的 C 行由解析器依序拼接。有后续歌词时，保留本行尾部的空位。
    let end = groups.length - 1;
    while (end >= 0 && groups[end].every((token) => token === "_")) end -= 1;
    if (end < 0) continue;
    while (last(groups[end]) === "_") groups[end].pop();
    const tag = verse ? `C${verse + 1}` : "C";
    for (let i = 0; i <= end; i += 1) {
      if (groups[i].length) lyricsByRow[i].push(tag + " " + groups[i].join(" "));
    }
  }
  return rows.flatMap((row, i) => ["Q " + row.text, ...lyricsByRow[i]]);
}

const keyMark = /^1\s*[=＝]\s*([A-G])\s*([#♯b♭]?)$/i;
const quarterMark = /^♩\s*[=＝]\s*(\d{2,3})$/;

function scoreMetadata(score: RecognizedScore): string[] {
  const regions = (score.headerRegions ?? []).map((region) => region.text.trim());
  const key = regions.map((text) => keyMark.exec(text)).find(Boolean);
  const tempo = regions.map((text) => quarterMark.exec(text)).find(Boolean);
  const tonic = key ? key[1].toUpperCase() + key[2].replace("♯", "#").replace("♭", "b") : score.key;
  const quarterTempo = score.tempoBeat
    ? score.tempoBeat.num === 1 && score.tempoBeat.den === 4 && score.tempo
    : tempo?.[1];
  return [
    score.title && "标题：" + score.title.replace(/[\r\n]/g, " "),
    tonic && "调号：" + tonic,
    score.beats && score.beatType && `拍号：${score.beats}/${score.beatType}`,
    quarterTempo && "速度：" + quarterTempo,
  ].filter((line): line is string => Boolean(line));
}

/** 识别结果 → 可直接填进编辑器的源码、逐行文本与疑点。 */
export function serializeScore(score: RecognizedScore, context: SerializeContext = {}): SerializedScore {
  const issues = new Set<string>();
  const state: SerializeState = { open: false };
  const rows = score.rows.map((row) => {
    const y = (row.topY + row.bottomY) / 2;
    const geometry = context.geometry?.find((candidate) => Math.abs(candidate.center_y - y) < candidate.height * 2) ?? null;
    return serializeRow(row, geometry, issues, state, context);
  });
  return {
    source: ["---", ...scoreMetadata(score), "---", "", ...sourceRows(rows)].join("\n"),
    rows,
    issues: [...issues],
  };
}

/** 印刷谱文字复核：用自适应阈值那一路补调号/速度，纠正英文歌词被读成汉字。 */
export function recheckPrintedText(score: RecognizedScore, alternate: RecognizedScore): boolean {
  if (score.rows.length !== alternate.rows.length) return false;
  const matchPosition = (note: JpNum, other: JpNum) => Math.abs(center(note) - center(other)) <= note.bbox.h * 0.5
    && Math.abs(note.bbox.y - other.bbox.y) <= note.bbox.h * 0.5;
  if (!score.rows.every((row, i) => row.nums[0] && alternate.rows[i].nums[0]
      && Math.abs(row.nums[0].bbox.y - alternate.rows[i].nums[0].bbox.y) <= row.nums[0].bbox.h * 0.75)) return false;
  const baseRegions = (score.headerRegions ?? []).map((region) => region.text.trim());
  const alternateKey = (alternate.headerRegions ?? []).map((region) => region.text.trim()).find((text) => keyMark.test(text));
  if (alternateKey && baseRegions.includes(alternateKey) && !score.tempo) {
    const speed = (alternate.headerRegions ?? []).find((region) => quarterMark.test(region.text.trim()));
    if (speed) (score.headerRegions ??= []).push(speed);
  }

  const han = /\p{Script=Han}/u;
  const primary = (rows: StaffRow[]) => rows.flatMap((row) => row.nums.map((note) => note.lyrics?.[0] ?? "")).filter(Boolean);
  const originalLyrics = primary(score.rows);
  if (!originalLyrics.length || originalLyrics.filter((text) => han.test(text)).length < originalLyrics.length * 0.85) return true;
  for (const [i, row] of score.rows.entries()) {
    const original = primary([row]);
    const readAgain = primary([alternate.rows[i]]);
    if (original.length < 2 || !original.some((text) => /^[a-z]+$/u.test(text))
        || readAgain.length !== original.length || !readAgain.every((text) => han.test(text))) continue;
    const alternateNotes = alternate.rows[i].nums.filter((note) => note.lyrics?.[0]);
    const pairs = alternateNotes.map((other) => [row.nums.find((note) => note.digit === other.digit
      && note.octave === other.octave && matchPosition(note, other)), other] as const);
    if (pairs.some(([note]) => !note) || new Set(pairs.map(([note]) => note)).size !== alternateNotes.length) continue;
    for (const note of row.nums) {
      if (note.lyrics?.[0]) note.lyrics = ["", ...note.lyrics.slice(1)];
    }
    for (const [note, other] of pairs) note!.lyrics = [other.lyrics![0], ...(note!.lyrics ?? []).slice(1)];
  }
  return true;
}
