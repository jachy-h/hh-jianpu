const center = note => note.bbox.x + note.bbox.w / 2;

// 括号可能被 OMR 当成数字、小节线，也可能被完全忽略。以原图字形定位两侧的真实音符。
function locateParenthesis(row, [x, y, w, h, opening]) {
  const markX = x + w / 2;
  const glyph = row.nums.find(note => {
    const box = note.bbox;
    return Math.abs(x - box.x) <= 2 && Math.abs(y - box.y) <= 2
      && Math.abs(w - box.w) <= 2 && box.h >= h * .75 && box.h <= h * 1.1;
  });
  const inside = note => note !== glyph && (opening ? center(note) > markX : center(note) < markX);
  const anchor = opening ? row.nums.find(inside) : row.nums.findLast(inside);
  if (!anchor || anchor.digit < 0 || anchor.digit > 7) return null;
  const box = anchor.bbox;
  const rightEdge = anchor.augmentRects?.at(-1) ?? box;
  const gap = opening ? box.x - (x + w) : x - (rightEdge.x + rightEdge.w);
  if (h < box.h * .75 || h > box.h * 5 || Math.abs(y + h / 2 - box.y - box.h / 2) > box.h * .55
      || gap < -2 || gap > box.h * 2.5) return null;
  return { anchor, glyph, opening, x, w };
}

// 印刷谱中紧挨左括号的休止符有时与括号一起被读作「1 1」。
function confirmedOpeningRest({ glyph, anchor }, alternateRow) {
  if (glyph?.digit !== 1 || anchor.digit !== 1 || anchor.div || anchor.augment || anchor.octave || anchor.dot
      || anchor.grace?.length || anchor.accidental || anchor.slurStart || anchor.slurStop
      || anchor.tieStart || anchor.tieStop) return false;
  return alternateRow?.nums.some(note => note.digit === 0 && !note.div && !note.augment
    && Math.abs(center(note) - center(anchor)) <= anchor.bbox.h * .25
    && Math.abs(note.bbox.y - anchor.bbox.y) <= anchor.bbox.h * .25);
}

// 特别高的括号可能成为 OMR 在本行找到的仅有的两条“小节线”。
function recoverBarlines(nums, geometry, isMark) {
  const first = nums[0].bbox;
  const digits = nums.map(note => note.digit).join('');
  const matched = geometry?.find(row => row.flags.length === 0
    && Math.abs(row.center_y - first.y - first.h / 2) < first.h * .55
    && row.source.replace(/[^0-7]/g, '') === digits);
  const strokes = matched?.bar_xs?.filter(x => !isMark(x)) ?? [];
  const doubleBarXs = strokes.filter((x, i) => i > 0 && x - strokes[i - 1] < first.h * .5);
  const barlineXs = strokes.filter((_, i) => !doubleBarXs.includes(strokes[i + 1]));
  return { barlineXs, doubleBarXs, finalBarline: undefined };
}

/** 按谱行顺序配对印刷括号，只有配对成功才替换相应的 OMR 数字或伪小节线。 */
export function recognizePrintedGroups(rows, components, { alternateRows, geometry } = {}) {
  if (!components?.length) return rows;
  const starts = new Set();
  const ends = new Set();
  const glyphs = new Set();
  const rests = new Set();
  const marks = rows.map(() => []);
  let pending;
  for (const [i, row] of rows.entries()) {
    const candidates = components.map(box => locateParenthesis(row, box)).filter(Boolean)
      .sort((a, b) => a.x - b.x);
    for (const candidate of candidates) {
      if (candidate.opening) {
        pending = { row: i, mark: candidate };
      } else if (pending) {
        const first = pending.mark;
        if (pending.row !== i || center(first.anchor) <= center(candidate.anchor)) {
          if (confirmedOpeningRest(first, alternateRows?.[pending.row])) rests.add(first.anchor);
          starts.add(first.anchor);
          ends.add(candidate.anchor);
          if (first.glyph) glyphs.add(first.glyph);
          if (candidate.glyph) glyphs.add(candidate.glyph);
          marks[pending.row].push(first);
          marks[i].push(candidate);
        }
        pending = undefined;
      }
    }
  }
  if (!starts.size) return rows;
  let inIntro = false;
  return rows.map((row, i) => {
    const nums = [];
    for (const note of row.nums) {
      if (glyphs.has(note)) continue;
      const introStart = starts.has(note);
      const introEnd = ends.has(note);
      if (introStart) inIntro = true;
      nums.push(inIntro ? { ...note, digit: rests.has(note) ? 0 : note.digit, inIntro, introStart, introEnd } : note);
      if (introEnd) inIntro = false;
    }
    const isMark = x => marks[i].some(mark => x >= mark.x && x < mark.x + mark.w);
    const barlineXs = row.barlineXs.filter(x => !isMark(x));
    if (barlineXs.length === 0 && row.barlineXs.length && nums.length) {
      return { ...row, nums, ...recoverBarlines(nums, geometry, isMark) };
    }
    // OMR 有时将括号和邻近的真实小节线合并标为双纵线。
    const realDouble = x => !isMark(x) && !isMark(row.barlineXs[row.barlineXs.indexOf(x) - 1]);
    return { ...row, nums, barlineXs, doubleBarXs: row.doubleBarXs?.filter(realDouble),
      finalBarline: realDouble(row.barlineXs.at(-1)) ? row.finalBarline : undefined };
  });
}

export function protectedMeasureIndexes(row) {
  const first = center(row.nums[0]);
  const last = center(row.nums.at(-1));
  const bars = row.barlineXs.filter(x => x > first && x < last);
  const indexes = row.nums.filter(note => note.tuplet)
    .map(note => bars.filter(x => x < center(note)).length);
  return indexes.length ? { count: bars.length + 1, indexes: [...new Set(indexes)] } : undefined;
}
