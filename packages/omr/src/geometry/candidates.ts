// 印刷谱/淡小节线的候选图与几何线索。
//
// 移植自 experiments/jianpu-omr/recognition_input.py（OpenCV）。服务端会把候选图重新编码成 PNG
// 再交给 jpeditor；浏览器里直接传二值图，省掉一次编解码。
import { connectedComponents } from "../engine/ccl";
import type { Binary, Component } from "../engine/types";
import type { GrayImage } from "./recognize";

export interface ContrastCandidate {
  readonly image: Binary;
  readonly beams: [number, number, number, number][];
  readonly curves: [number, number, number][];
}

export interface PrintedCandidate {
  readonly image: Binary;
  readonly beams: [number, number, number, number][];
  readonly edge_curves: [number, number, number, boolean][];
  readonly parentheses: [number, number, number, number, boolean][];
}

type Rect = { x: number; y: number; w: number; h: number };

/** 连通块统计（8 邻接），等价 cv2.connectedComponentsWithStats 的 stats。 */
function stats(bin: Binary): Component[] {
  return connectedComponents(bin, 1);
}

/** 1D 形态学开运算：先腐蚀后膨胀。 */
function openVertical(mask: Uint8Array, w: number, h: number, length: number): Uint8Array {
  const start = -Math.floor(length / 2);
  const end = start + length - 1;
  const eroded = new Uint8Array(mask.length);
  for (let x = 0; x < w; x += 1) {
    for (let y = 0; y < h; y += 1) {
      let value = 1;
      for (let k = start; k <= end; k += 1) {
        const yy = y + k;
        if (yy < 0 || yy >= h) continue;
        if (!mask[yy * w + x]) { value = 0; break; }
      }
      eroded[y * w + x] = value;
    }
  }
  const out = new Uint8Array(mask.length);
  for (let x = 0; x < w; x += 1) {
    for (let y = 0; y < h; y += 1) {
      let value = 0;
      for (let k = start; k <= end; k += 1) {
        const yy = y + k;
        if (yy < 0 || yy >= h) continue;
        if (eroded[yy * w + x]) { value = 1; break; }
      }
      out[y * w + x] = value;
    }
  }
  return out;
}

function openHorizontal(mask: Uint8Array, w: number, h: number, length: number): Uint8Array {
  const start = -Math.floor(length / 2);
  const end = start + length - 1;
  const eroded = new Uint8Array(mask.length);
  for (let y = 0; y < h; y += 1) {
    for (let x = 0; x < w; x += 1) {
      let value = 1;
      for (let k = start; k <= end; k += 1) {
        const xx = x + k;
        if (xx < 0 || xx >= w) continue;
        if (!mask[y * w + xx]) { value = 0; break; }
      }
      eroded[y * w + x] = value;
    }
  }
  const out = new Uint8Array(mask.length);
  for (let y = 0; y < h; y += 1) {
    for (let x = 0; x < w; x += 1) {
      let value = 0;
      for (let k = start; k <= end; k += 1) {
        const xx = x + k;
        if (xx < 0 || xx >= w) continue;
        if (eroded[y * w + xx]) { value = 1; break; }
      }
      out[y * w + x] = value;
    }
  }
  return out;
}

const inkOf = (bin: Binary) => {
  const mask = new Uint8Array(bin.data.length);
  for (let i = 0; i < bin.data.length; i += 1) mask[i] = bin.data[i] ? 1 : 0;
  return mask;
};

/** 减时线/连梁：水平开运算 + 由连通块拟合的斜线。 */
export function beamSegments(ink: Binary, scale: number): [number, number, number, number][] {
  const { w, h } = ink;
  const mask = inkOf(ink);
  const length = Math.max(10, Math.round(scale * 0.65));
  const thickness = Math.max(4, Math.floor(scale / 4));
  const horizontal = openHorizontal(mask, w, h, length);
  const beams: [number, number, number, number][] = [];
  for (const comp of stats({ w, h, data: horizontal })) {
    const { x, y, w: width, h: height } = comp.bbox;
    if (width >= height * 4 && height <= thickness) beams.push([x, y, x + width, y]);
  }

  const labels = new Int32Array(w * h);
  const comps = connectedComponents(ink, 1, labels);
  for (const comp of comps) {
    const { x, y, w: cw, h: ch } = comp.bbox;
    if (cw < length || cw < ch * 4 || ch <= 1) continue;
    let sumX = 0, sumY = 0, count = 0;
    for (let row = 0; row < ch; row += 1) {
      for (let col = 0; col < cw; col += 1) {
        if (labels[(y + row) * w + x + col] !== comp.id) continue;
        sumX += col; sumY += row; count += 1;
      }
    }
    if (!count) continue;
    const meanX = sumX / count;
    const meanY = sumY / count;
    let cov = 0, variance = 0, minResidual = Infinity, maxResidual = -Infinity;
    for (let row = 0; row < ch; row += 1) {
      for (let col = 0; col < cw; col += 1) {
        if (labels[(y + row) * w + x + col] !== comp.id) continue;
        cov += (col - meanX) * (row - meanY);
        variance += (col - meanX) ** 2;
      }
    }
    if (variance === 0) continue;
    const slope = cov / variance;
    if (!(Math.abs(slope) >= 0.02 && Math.abs(slope) <= 0.18)) continue;
    for (let row = 0; row < ch; row += 1) {
      for (let col = 0; col < cw; col += 1) {
        if (labels[(y + row) * w + x + col] !== comp.id) continue;
        const residual = row - meanY - slope * (col - meanX);
        if (residual < minResidual) minResidual = residual;
        if (residual > maxResidual) maxResidual = residual;
      }
    }
    if (maxResidual - minResidual > thickness) continue;
    const leftY = y + meanY - slope * meanX;
    beams.push([x, leftY, x + cw - 1, leftY + slope * (cw - 1)]);
  }
  return beams;
}

/** 弧线（圆滑线/连音线）：中间比两端低、且足够扁的连通块。 */
export function archComponents(ink: Binary, scale: number): [number, number, number][] {
  const curves: [number, number, number][] = [];
  const { w, h } = ink;
  const labels = new Int32Array(w * h);
  for (const comp of connectedComponents(ink, 1, labels)) {
    const { x, y, w: cw, h: ch } = comp.bbox;
    if (cw < scale || ch < 4 || cw < 2.5 * ch) continue;
    let middle = 0, middleCount = 0, left = 0, leftCount = 0, right = 0, rightCount = 0;
    for (let row = 0; row < ch; row += 1) {
      for (let col = 0; col < cw; col += 1) {
        if (labels[(y + row) * w + x + col] !== comp.id) continue;
        if (col >= cw * 0.4 && col <= cw * 0.6) { middle += row; middleCount += 1; }
        if (col <= cw * 0.17) { left += row; leftCount += 1; }
        if (col >= cw * 0.83) { right += row; rightCount += 1; }
      }
    }
    if (!middleCount || !leftCount || !rightCount) continue;
    const middleY = middle / middleCount;
    if (left / leftCount - middleY >= ch * 0.28 && right / rightCount - middleY >= ch * 0.28) {
      curves.push([x, y + ch, x + cw - 1]);
    }
  }
  return curves;
}

/** 跨行弧线：一端明显高于另一端的细长连通块。 */
export function edgeCurveComponents(ink: Binary, scale: number): [number, number, number, boolean][] {
  const edges: [number, number, number, boolean][] = [];
  const { w, h } = ink;
  const labels = new Int32Array(w * h);
  for (const comp of connectedComponents(ink, 1, labels)) {
    const { x, y, w: cw, h: ch } = comp.bbox;
    if (ch < 4 || cw < scale * 0.5 || cw < ch * 1.4) continue;
    let first = 0, firstCount = 0, last = 0, lastCount = 0;
    for (let row = 0; row < ch; row += 1) {
      for (let col = 0; col < cw; col += 1) {
        if (labels[(y + row) * w + x + col] !== comp.id) continue;
        if (col <= cw * 0.2) { first += row; firstCount += 1; }
        if (col >= cw * 0.8) { last += row; lastCount += 1; }
      }
    }
    if (!firstCount || !lastCount) continue;
    const rise = first / firstCount - last / lastCount;
    if (Math.abs(rise) >= ch * 0.35) edges.push([x, y + ch, x + cw - 1, rise > 0]);
  }
  return edges;
}

/** 乐句括号：上下两端向一侧弯的细高连通块。 */
export function parenthesisComponents(ink: Binary): [number, number, number, number, boolean][] {
  const result: [number, number, number, number, boolean][] = [];
  const { w, h } = ink;
  const labels = new Int32Array(w * h);
  for (const comp of connectedComponents(ink, 1, labels)) {
    const { x, y, w: cw, h: ch } = comp.bbox;
    if (ch < 8 || cw < ch * 0.08 || cw > ch * 0.5) continue;
    let top = 0, topCount = 0, middle = 0, middleCount = 0, bottom = 0, bottomCount = 0;
    for (let row = 0; row < ch; row += 1) {
      for (let col = 0; col < cw; col += 1) {
        if (labels[(y + row) * w + x + col] !== comp.id) continue;
        if (row < ch * 0.22) { top += col; topCount += 1; }
        if (row > ch * 0.39 && row < ch * 0.61) { middle += col; middleCount += 1; }
        if (row > ch * 0.78) { bottom += col; bottomCount += 1; }
      }
    }
    if (!topCount || !middleCount || !bottomCount) continue;
    const left = top / topCount - middle / middleCount;
    const right = bottom / bottomCount - middle / middleCount;
    if (Math.min(left, right) >= cw * 0.3 || Math.max(left, right) <= -cw * 0.3) {
      result.push([x, y, cw, ch, left > 0]);
    }
  }
  return result;
}

/** 淡竖线（数字谱常见的浅灰小节线）：返回对比度增强后的候选。 */
export function faintBarCandidate(gray: GrayImage): ContrastCandidate | null {
  const { data, width, height } = gray;
  const counts = new Uint32Array(256);
  for (let i = 0; i < data.length; i += 1) counts[data[i]] += 1;
  let background = 0;
  for (let i = 1; i < 256; i += 1) if (counts[i] > counts[background]) background = i;
  if (background < 235 || counts[background] < data.length * 0.55) return null;

  const threshold = background - 14;
  const faint = new Uint8Array(data.length);
  for (let i = 0; i < data.length; i += 1) faint[i] = data[i] >= 175 && data[i] < threshold ? 1 : 0;

  const length = Math.max(18, Math.round(Math.min(width, height) * 0.024));
  const vertical = openVertical(faint, width, height, length);
  const barRows: number[] = [];
  for (const comp of stats({ w: width, h: height, data: vertical })) {
    const { w: cw, h: ch } = comp.bbox;
    if (ch >= 7 * cw && ch <= height * 0.18) {
      const center = comp.bbox.y + ch / 2;
      if (barRows.every((previous) => Math.abs(center - previous) >= length)) barRows.push(center);
    }
  }
  if (barRows.length < 3) return null;

  const image: Binary = { w: width, h: height, data: new Uint8Array(data.length) };
  for (let i = 0; i < data.length; i += 1) image.data[i] = data[i] < threshold ? 1 : 0;
  return { image, beams: beamSegments(image, length), curves: archComponents(image, length) };
}

/** 高斯自适应阈值（近似 cv2.ADAPTIVE_THRESH_GAUSSIAN_C）。 */
function adaptiveThreshold(gray: GrayImage, window: number, c: number): Binary {
  const { data, width, height } = gray;
  const sigma = 0.3 * ((window - 1) * 0.5 - 1) + 0.8;
  const radius = Math.floor(window / 2);
  const kernel = new Float32Array(window);
  let sum = 0;
  for (let i = 0; i < window; i += 1) {
    const x = i - radius;
    kernel[i] = Math.exp(-(x * x) / (2 * sigma * sigma));
    sum += kernel[i];
  }
  for (let i = 0; i < window; i += 1) kernel[i] /= sum;

  const horizontal = new Float32Array(width * height);
  for (let y = 0; y < height; y += 1) {
    const row = y * width;
    for (let x = 0; x < width; x += 1) {
      let value = 0;
      for (let k = 0; k < window; k += 1) {
        const xx = Math.min(width - 1, Math.max(0, x + k - radius));
        value += data[row + xx] * kernel[k];
      }
      horizontal[row + x] = value;
    }
  }
  const out: Binary = { w: width, h: height, data: new Uint8Array(width * height) };
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      let value = 0;
      for (let k = 0; k < window; k += 1) {
        const yy = Math.min(height - 1, Math.max(0, y + k - radius));
        value += horizontal[yy * width + x] * kernel[k];
      }
      out.data[y * width + x] = data[y * width + x] <= value - c ? 1 : 0;
    }
  }
  return out;
}

/** 印刷谱候选：自适应阈值 + 减时线/跨行弧/括号。 */
export function printedCandidate(gray: GrayImage): PrintedCandidate {
  const scale = Math.max(18, Math.round(Math.min(gray.width, gray.height) * 0.024));
  const window = Math.max(15, Math.round(scale * 1.15) | 1);
  const image = adaptiveThreshold(gray, window, 12);
  return {
    image,
    beams: beamSegments(image, scale),
    edge_curves: edgeCurveComponents(image, scale),
    parentheses: parenthesisComponents(image),
  };
}
