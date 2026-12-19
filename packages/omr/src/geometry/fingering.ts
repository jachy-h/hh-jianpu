import { connectedComponents } from "../engine/ccl";
import type { RgbaImage } from "../engine/decode";
import type { Rect } from "../engine/types";

function yellowPixels({ data, width, height }: RgbaImage): Uint8Array | undefined {
  let mask: Uint8Array | undefined;
  for (let p = 0; p < data.length; p += 4) {
    const r = data[p], g = data[p + 1], b = data[p + 2];
    if (data[p + 3] >= 230 && r >= 160 && g >= 155 && g >= r * 0.84 && g - b >= 32 && r - b >= 40) {
      mask ??= new Uint8Array(width * height);
      mask[p / 4] = 1;
    }
  }
  return mask;
}

/** 在卡片中轴上寻找由黄色底色隔开的多排孔位。 */
function hasHoleColumn(mask: Uint8Array, stride: number, box: Rect): boolean {
  const inset = Math.round(box.w * 0.3);
  const start = box.x + inset;
  const end = box.x + box.w - inset;
  const minHoleHeight = Math.max(2, Math.round(box.w * 0.18));
  const maxHoleHeight = Math.ceil(box.w * 0.85);
  let gap = 0;
  let holes = 0;
  for (let y = box.y + inset; y < box.y + box.h - inset; y++) {
    let yellow = 0;
    for (let x = start; x < end; x++) yellow += mask[y * stride + x];
    if (yellow < (end - start) / 2) {
      gap++;
    } else {
      if (gap >= minHoleHeight && gap <= maxHoleHeight) holes++;
      gap = 0;
    }
  }
  return holes >= 4;
}

function inSameRow(a: Rect, b: Rect): boolean {
  return Math.abs(a.y - b.y) <= Math.min(a.w, b.w) * 0.5
    && Math.abs(a.w - b.w) <= Math.min(a.w, b.w) * 0.25
    && Math.abs(a.h - b.h) <= Math.min(a.h, b.h) * 0.15;
}

function paddedBox(box: Rect, width: number, height: number): Rect {
  // 黄色连通域通常比卡片描边窄 1–3 像素。按卡片宽度扩展，只覆盖描边附近。
  const pad = Math.max(2, Math.ceil(box.w * 0.1));
  const x = Math.max(0, box.x - pad);
  const y = Math.max(0, box.y - pad);
  return {
    x,
    y,
    w: Math.min(width, box.x + box.w + pad) - x,
    h: Math.min(height, box.y + box.h + pad) - y,
  };
}

function touchesInk({ data, width, height }: RgbaImage, box: Rect): boolean {
  const left = box.x - 1, right = box.x + box.w;
  const top = box.y - 1, bottom = box.y + box.h;
  const isInk = (x: number, y: number) => {
    if (x < 0 || x >= width || y < 0 || y >= height) return false;
    const p = 4 * (y * width + x);
    return data[p + 3] >= 230 && Math.max(data[p], data[p + 1], data[p + 2]) < 150;
  };
  // 连续墨迹伸到描边外时，可能与小节线或音符相连，保留该卡片。
  for (let x = box.x; x < right; x++) {
    if ((isInk(x, top) && isInk(x, top - 1)) || (isInk(x, bottom) && isInk(x, bottom + 1))) return true;
  }
  for (let y = box.y; y < bottom; y++) {
    if ((isInk(left, y) && isInk(left - 1, y)) || (isInk(right, y) && isInk(right + 1, y))) return true;
  }
  return false;
}

/** 遮住可确认的成排黄色指法卡片，保留尺寸和原始像素数据。 */
export function maskFingeringCards(image: RgbaImage): RgbaImage {
  const { width, height } = image;
  const mask = yellowPixels(image);
  if (!mask) return image;
  const shortSide = Math.min(width, height);
  const candidates = connectedComponents({ data: mask, w: width, h: height })
    .filter(({ bbox, area }) => bbox.w >= Math.max(8, shortSide * 0.006)
      && bbox.w <= shortSide * 0.075
      && bbox.h >= bbox.w * 3.5 && bbox.h <= bbox.w * 8
      && area >= bbox.w * bbox.h * 0.5
      && hasHoleColumn(mask, width, bbox))
    .map(({ bbox }) => bbox);
  if (candidates.length < 3) return image;

  const boxes = candidates
    .filter(box => candidates.filter(peer => inSameRow(box, peer)).length >= 3)
    .map(box => paddedBox(box, width, height))
    .filter(box => !touchesInk(image, box));
  if (!boxes.length) return image;

  const data = image.data.slice();
  for (const { x, y, w, h } of boxes) {
    for (let row = y; row < y + h; row++) {
      const start = 4 * (row * width + x);
      data.fill(255, start, start + 4 * w);
    }
  }
  return { data, width, height };
}
