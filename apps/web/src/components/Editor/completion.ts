import { durationInBeats, folkGroups, getMeasureTimeSignatures, parse, type NoteElement } from '@hh-jianpu/core';

export interface Suggestions {
  kind: 'phrase' | 'syntax';
  choices: string[][];
  index: number;
  from: number;
  to: number;
}

const techniques = [...new Set(Object.values(folkGroups).flat())];
const meters = ['2/4', '3/4', '4/4', '6/8', '3/8', '9/8', '12/8', '2/2', '5/4', '7/8'];
export function melody(prefix: string) {
  const line = prefix.slice(prefix.lastIndexOf('\n') + 1).trimStart();
  return !/^(?:C|---|\/\/|[^\s:：]+\s*[:：](?!\|))/i.test(line)
    && (prefix.match(/^---\s*$/gm)?.length ?? 0) % 2 === 0;
}

function key(n: NoteElement) {
  return n.type === 'note' ? [n.pitch, n.octave, n.accidental, durationInBeats(n), n.isGrace].join(':')
    : n.type + durationInBeats(n);
}

// 反转后用 Z 算法一次计算每个位置与输入末尾的连续匹配长度，避免长重复段反复回扫。
function suffixLengths(keys: string[]) {
  keys.reverse();
  const lengths = new Uint32Array(keys.length);
  let left = 0, right = 0;
  for (let i = 1; i < keys.length; i++) {
    let n = i < right ? Math.min(right - i, lengths[i - left]) : 0;
    while (i + n < keys.length && keys[n] === keys[i + n]) n++;
    lengths[i] = n;
    if (i + n > right) {
      left = i;
      right = i + n;
    }
  }
  return lengths;
}

function context(prefix: string) {
  const score = parse(prefix).score;
  if (!score) return;
  const measures = /^\s*Q\[lower\]/i.test(prefix.slice(prefix.lastIndexOf('\n') + 1))
    ? score.secondaryVoice?.measures : score.measures;
  if (!measures?.length) return;
  const meters = getMeasureTimeSignatures(measures, score.metadata.timeSignature);
  const bars = measures.map(({ notes }, i) => ({
    notes, size: 4 * meters[i].beats / meters[i].beatValue,
    used: notes.reduce((sum, n) => sum + durationInBeats(n), 0),
  }));
  return { bars, last: bars[bars.length - 1] };
}

export function fullBar(prefix: string) {
  if (!melody(prefix) || !/[0-7',/.!)}\]vV-]$/.test(prefix) || /\{[^}\n]*$/.test(prefix) || prefix.slice(prefix.lastIndexOf('\n') + 1).split('@').length % 2 === 0) return false;
  const bar = context(prefix)?.last;
  return !!bar && bar.used === bar.size;
}

export function suggest(prefix: string, suffix = ''): Suggestions | null {
  if (!melody(prefix)) return null;
  const pos = prefix.length;
  const mark = /\{([^{}\n]*)$/.exec(prefix);
  const meter = /@([0-9/]*)$/.exec(prefix);
  if (mark || (meter && prefix.slice(prefix.lastIndexOf('\n') + 1).split('@').length % 2 === 0)) {
    const query = (mark ?? meter)![1];
    const end = mark ? '}' : '@';
    const choices = (mark ? techniques : meters).filter(s => s.includes(query)).map(s => [s + end]);
    return choices.length ? { kind: 'syntax', index: 0, choices, from: pos - query.length,
      to: pos + Number(suffix.startsWith(end)) } : null;
  }
  if (suffix.trim() || !/[1-7',/.!]$/.test(prefix)) return null;
  const ctx = context(prefix);
  if (!ctx || ctx.last.used > ctx.last.size) return null;
  const { bars, last } = ctx;
  const tokens = bars.flatMap((bar, i) => bar.notes.map(n => ({ n, i, key: key(n) })));
  const tail = tokens.length - 1;
  if (tail < 5 || tokens.slice(-3).some(t => t.n.type !== 'note' || t.n.isGrace)) return null;
  const matches: { length: number; chunks: string[] }[] = [];
  const lengths = suffixLengths(tokens.map(t => t.key));
  for (let k = tail - 3; k >= 2; k--) {
    const length = lengths[tail - k];
    if (length < 3) continue;
    const start = tokens[k].i;
    let offset = tokens[k].n.sourceRange?.to;
    if (offset == null) continue;
    const lineEnd = prefix.indexOf('\n', offset);
    const limit = lineEnd < 0 ? pos : lineEnd;
    const chunks: string[] = [];
    for (let i = start; i < bars.length - 1 && chunks.length < 4; i++) {
      const bar = bars[i];
      const end = bar.notes[bar.notes.length - 1]?.sourceRange?.to;
      if (!end || end > limit || bar.size !== last.size || bar.used !== bar.size) break;
      if (i === start) {
        const remaining = bar.notes.slice(bar.notes.indexOf(tokens[k].n) + 1);
        if (remaining.reduce((sum,n) => sum + durationInBeats(n), last.used) !== last.size) break;
      }
      const text = prefix.slice(offset, end);
      if (/[\n@|]/.test(text)) break;
      const close = /^[)\] ]*/.exec(prefix.slice(end, limit))![0];
      const part = (text + close).trimEnd();
      if (/[()[\]]/.test(part.replace(/\([^()]*\)|\[[^[\]]*\]/g, ''))) break;
      chunks.push((part ? (/^\s/.test(part) ? part : ' ' + part) : '') + ' |');
      offset = end + close.length;
      if (prefix[offset] !== '|' || prefix[offset+1] === '|') break;
      offset++;
    }
    if (chunks.length) matches.push({ length, chunks });
  }
  const seen = new Set<string>();
  const choices = matches.sort((a,b) => b.length - a.length).map(m => m.chunks).filter(parts => {
    const value = parts.join('');
    if (seen.has(value)) return false;
    seen.add(value);
    return true;
  });
  return choices.length ? { kind: 'phrase', choices, index: 0, from: pos, to: pos } : null;
}
