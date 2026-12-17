import { describe, expect, it } from 'vitest';
import { maskFingeringCards } from '../../../../packages/omr/src/geometry/fingering';

const WHITE = [255, 255, 255, 255];
const INK = [30, 30, 30, 255];
const YELLOW = [252, 240, 125, 255];
const ORANGE = [248, 178, 117, 255];

function imageFixture(scale: number) {
  const width = 320 * scale;
  const height = 320 * scale;
  const data = new Uint8ClampedArray(width * height * 4).fill(255);
  const paint = (x: number, y: number, w: number, h: number, color: number[]) => {
    for (let row = y * scale; row < (y + h) * scale; row++) {
      for (let col = x * scale; col < (x + w) * scale; col++) {
        data.set(color, (row * width + col) * 4);
      }
    }
  };

  const card = (x: number, holes = true) => {
    paint(x - 1, 59, 22, 112, INK);
    paint(x, 60, 20, 110, YELLOW);
    if (holes) {
      for (let i = 0; i < 6; i++) {
        paint(x + 5, 64 + i * 17, 10, 9, i % 2 === 0 ? WHITE : ORANGE);
      }
    }
  };

  return {
    image: { data, width, height },
    paint,
    card,
    pixel: (pixels: Uint8ClampedArray, x: number, y: number) => {
      const p = (y * scale * width + x * scale) * 4;
      return Array.from(pixels.subarray(p, p + 4));
    },
  };
}

describe('fingering card preprocessing', () => {
  it.each([1, 2])('masks aligned cards and protects adjacent notation at scale %d', scale => {
    const { card, image, paint, pixel } = imageFixture(scale);
    for (const x of [30, 60, 90]) card(x);
    paint(30, 50, 10, 1, INK); // 减时线
    paint(35, 54, 2, 2, INK); // 低八度点
    paint(59, 26, 1, 30, INK); // 小节线
    paint(33, 181, 55, 4, INK); // 谱行后的文字
    paint(140, 37, 25, 12, YELLOW); // 标注底色
    const clean = maskFingeringCards(image);
    expect(clean).toMatchObject({ width: image.width, height: image.height });
    for (const x of [30, 60, 90]) {
      expect(pixel(clean.data, x - 1, 80)).toEqual(WHITE);
      expect(pixel(clean.data, x + 8, 84)).toEqual(WHITE);
      expect(pixel(image.data, x + 8, 84)).toEqual(ORANGE);
    }
    for (const [x, y] of [[31, 50], [35, 54], [59, 40], [34, 182]]) {
      expect(pixel(clean.data, x, y)).toEqual(INK);
    }
    expect(pixel(clean.data, 150, 40)).toEqual(YELLOW);
  });

  it('preserves a card that touches continuous ink', () => {
    const { card, image, paint, pixel } = imageFixture(1);
    for (const x of [30, 60, 90]) card(x);
    paint(34, 46, 2, 15, INK);
    const clean = maskFingeringCards(image);
    expect(pixel(clean.data, 34, 59)).toEqual(INK);
    expect(pixel(clean.data, 30, 80)).toEqual(YELLOW);
    expect(pixel(clean.data, 60, 80)).toEqual(WHITE);
  });

  it('leaves unconfirmed artwork and monochrome scores alone', () => {
    const { card, image, paint } = imageFixture(1);
    paint(20, 40, 90, 2, INK);
    expect(maskFingeringCards(image)).toBe(image);
    card(30);
    card(60, false);
    card(90, false);
    expect(maskFingeringCards(image)).toBe(image);
  });
});
