// 灰度图上的几何识别：数字、八度点、增时线、小节线、弧线。
//
// 移植自 experiments/jianpu-omr/local.py（OpenCV + 字体模板）。与 jpeditor 的识别互相独立，
// 用于给 jpeditor 的初稿做交叉校验、补行、补弧线。输出形状与服务端 `recognize()` 里的
// `geometry` 一致，融合逻辑见 src/fuse/。
import { connectedComponents } from "../engine/ccl";
import type { Binary, Component, Rect } from "../engine/types";
import { binarize } from "../engine/preprocess";
import { digitTemplates, TEMPLATE_H, TEMPLATE_W } from "./templates";

export interface GrayImage {
  readonly data: Uint8Array;
  readonly width: number;
  readonly height: number;
}

export interface GeometryRow {
  /** 该行转写出的数字序列（与 jpeditor 的 source 口径一致：数字 + 八度 + 弧线 + 小节线）。 */
  readonly source: string;
  /** 疑点：digit-margin / fragmented-arc / arc-endpoint / threshold-disagreement。 */
  readonly flags: string[];
  readonly bar_xs: number[];
  readonly center_y: number;
  readonly height: number;
}

/** 一个连通块的统计，对应 cv2.connectedComponentsWithStats 的一行。 */
interface Part {
  readonly id: number;
  readonly bbox: Rect;
  readonly area: number;
}

const round = (value: number) => Math.round(value);
const median = (values: number[]): number => {
  if (!values.length) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
};

/** 与 cv2.resize(INTER_AREA) 接近的面积平均缩放。 */
function resizeArea(
  mask: Uint8Array,
  width: number,
  height: number,
  targetW: number,
  targetH: number,
): Float32Array {
  const out = new Float32Array(targetW * targetH);
  const scaleX = width / targetW;
  const scaleY = height / targetH;
  for (let ty = 0; ty < targetH; ty += 1) {
    const y0 = ty * scaleY;
    const y1 = (ty + 1) * scaleY;
    const sy = Math.floor(y0);
    const ey = Math.min(height, Math.ceil(y1));
    for (let tx = 0; tx < targetW; tx += 1) {
      const x0 = tx * scaleX;
      const x1 = (tx + 1) * scaleX;
      const sx = Math.floor(x0);
      const ex = Math.min(width, Math.ceil(x1));
      let sum = 0;
      for (let y = sy; y < ey; y += 1) {
        const wy = Math.min(y + 1, y1) - Math.max(y, y0);
        if (wy <= 0) continue;
        const row = y * width;
        for (let x = sx; x < ex; x += 1) {
          const wx = Math.min(x + 1, x1) - Math.max(x, x0);
          if (wx <= 0) continue;
          sum += mask[row + x] * wx * wy;
        }
      }
      out[ty * targetW + tx] = sum / (scaleX * scaleY);
    }
  }
  return out;
}

/** 最小二乘拟合 y = slope·x + intercept（对应 np.polyfit(x, y, 1)）。 */
function polyfit(xs: number[], ys: number[]): { slope: number; intercept: number } {
  const n = xs.length;
  const meanX = xs.reduce((sum, value) => sum + value, 0) / n;
  const meanY = ys.reduce((sum, value) => sum + value, 0) / n;
  let covariance = 0;
  let variance = 0;
  for (let i = 0; i < n; i += 1) {
    covariance += (xs[i] - meanX) * (ys[i] - meanY);
    variance += (xs[i] - meanX) ** 2;
  }
  const slope = variance === 0 ? 0 : covariance / variance;
  return { slope, intercept: meanY - slope * meanX };
}

const nearestIndex = (centers: number[], value: number): number => {
  let best = 0;
  let distance = Infinity;
  for (let i = 0; i < centers.length; i += 1) {
    const gap = Math.abs(centers[i] - value);
    if (gap < distance) {
      best = i;
      distance = gap;
    }
  }
  return best;
};

function componentsOf(bin: Binary): { parts: Part[]; labels: Int32Array } {
  const labels = new Int32Array(bin.w * bin.h);
  const comps: Component[] = connectedComponents(bin, 1, labels);
  return {
    parts: comps.map((comp) => ({ id: comp.id, bbox: comp.bbox, area: comp.area })),
    labels,
  };
}

function readRow(
  gray: GrayImage,
  threshold: number,
  templates: readonly { digit: number; values: readonly number[] }[],
): GeometryRow[] {
  const bin = binarize(gray.data, gray.width, gray.height, threshold);
  const { parts, labels } = componentsOf(bin);
  const kept = parts.filter((part) => part.area >= 3);
  const glyphs = kept.filter((part) => part.bbox.h >= 9 && part.bbox.w / part.bbox.h > 0.32 && part.bbox.w / part.bbox.h < 1.25);
  if (!glyphs.length) return [];

  const height = median(glyphs.map((part) => part.bbox.h));
  const groups: { center: number; parts: Part[] }[] = [];
  for (const part of [...glyphs].sort((a, b) => (a.bbox.y + a.bbox.h / 2) - (b.bbox.y + b.bbox.h / 2))) {
    const cy = part.bbox.y + part.bbox.h / 2;
    if (!groups.length || Math.abs(cy - groups[groups.length - 1].center) > height * 0.85) {
      groups.push({ center: cy, parts: [part] });
    } else {
      groups[groups.length - 1].parts.push(part);
    }
  }

  const rows: GeometryRow[] = [];
  for (const group of groups) {
    if (group.parts.length < 3) continue;
    group.parts.sort((a, b) => a.bbox.x - b.bbox.x);
    const centers = group.parts.map((part) => part.bbox.x + part.bbox.w / 2);
    const { slope, intercept } = polyfit(centers, group.parts.map((part) => part.bbox.y + part.bbox.h / 2));

    const flags = new Set<string>();
    const tokens: string[] = [];
    for (const part of group.parts) {
      const { x, y, w, h } = part.bbox;
      const mask = new Uint8Array(w * h);
      for (let row = 0; row < h; row += 1) {
        const source = (y + row) * bin.w + x;
        for (let col = 0; col < w; col += 1) {
          if (labels[source + col] === part.id) mask[row * w + col] = 255;
        }
      }
      const glyph = resizeArea(mask, w, h, TEMPLATE_W, TEMPLATE_H).map((value) => value / 255);
      const distances = new Map<number, number>();
      for (const template of templates) {
        let sum = 0;
        for (let i = 0; i < glyph.length; i += 1) sum += Math.abs(glyph[i] - template.values[i]);
        const distance = sum / glyph.length;
        const current = distances.get(template.digit);
        if (current === undefined || distance < current) distances.set(template.digit, distance);
      }
      const ranked = [...distances.entries()].sort((a, b) => a[1] - b[1]);
      if (ranked.length > 1 && ranked[1][1] - ranked[0][1] < 0.035) flags.add("digit-margin");
      tokens.push(String(ranked[0][0]));
    }

    const dots = new Map<number, number>();
    const intervals: number[][] = [];
    const bars: number[] = [];
    const glyphIds = new Set(group.parts.map((part) => part.id));
    for (const part of kept) {
      if (glyphIds.has(part.id)) continue;
      const { x, y, w, h } = part.bbox;
      const cx = x + w / 2;
      const cy = y + h / 2;
      const dy = cy - (slope * cx + intercept);
      const nearest = nearestIndex(centers, cx);
      if (dy > -3 * height && dy < -0.77 * height && w >= 1.25 * height && w > 2.6 * h) {
        intervals.push([x, x + w, nearestIndex(centers, x), nearestIndex(centers, x + w)]);
      } else if (Math.abs(dy) > 0.61 * height && Math.abs(dy) < 1.82 * height && Math.max(w, h) <= 0.34 * height) {
        if (Math.abs(centers[nearest] - cx) < 0.32 * height) {
          dots.set(nearest, (dots.get(nearest) ?? 0) + (dy < 0 ? 1 : -1));
        }
      } else if (Math.abs(dy) < 0.55 * height && h > 0.75 * height && w < 0.24 * height) {
        bars.push(cx);
      }
    }

    intervals.sort((a, b) => a[0] - b[0] || a[1] - b[1] || a[2] - b[2] || a[3] - b[3]);
    const gaps = centers.slice(1).map((center, i) => center - centers[i]);
    const gap = median(gaps);
    const merged: number[][] = [];
    for (const arc of intervals) {
      if (merged.length && arc[0] - merged[merged.length - 1][1] < gap * 0.7) {
        const last = merged.pop()!;
        merged.push([last[0], arc[1], last[2], arc[3]]);
        flags.add("fragmented-arc");
      } else {
        merged.push(arc);
      }
    }

    for (let j = 0; j < tokens.length; j += 1) {
      const count = dots.get(j) ?? 0;
      tokens[j] += "'".repeat(Math.max(0, count)) + ",".repeat(Math.max(0, -count));
    }
    for (const [x0, x1, a, b] of merged) {
      if (a < b) {
        if (Math.abs(centers[a] - x0) > height * 0.6 || Math.abs(centers[b] - x1) > height * 0.6) {
          flags.add("arc-endpoint");
        }
        tokens[a] = "(" + tokens[a];
        tokens[b] += ")";
      } else {
        flags.add("arc-endpoint");
      }
    }
    for (let j = tokens.length - 1; j >= 0; j -= 1) {
      const right = j + 1 < centers.length ? centers[j + 1] : Infinity;
      const count = bars.filter((x) => centers[j] < x && x < right).length;
      if (count) tokens.splice(j + 1, 0, count >= 2 ? "||" : "|");
    }

    rows.push({
      source: tokens.join(" "),
      flags: [...flags].sort(),
      bar_xs: [...bars].sort((a, b) => a - b),
      center_y: median(group.parts.map((part) => part.bbox.y + part.bbox.h / 2)),
      height,
    });
  }
  return rows;
}

/** 双阈值各跑一遍，结果不一致的行标 threshold-disagreement（对应 local.py::recognize）。 */
export function recognizeGeometry(gray: GrayImage): GeometryRow[] {
  const templates = digitTemplates();
  const primary = readRow(gray, 155, templates);
  const alternate = readRow(gray, 200, templates);
  const rows = primary.map((row) => ({ ...row, flags: [...row.flags] }));
  if (rows.length !== alternate.length) {
    for (const row of rows) row.flags.push("threshold-disagreement");
    return rows;
  }
  for (let i = 0; i < rows.length; i += 1) {
    if (rows[i].source !== alternate[i].source) rows[i].flags.push("threshold-disagreement");
  }
  return rows;
}
