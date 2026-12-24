import assert from 'node:assert/strict';
import { test } from 'node:test';
import { recognizeGeometry } from './geometry/recognize';
import { digitTemplates, TEMPLATE_H, TEMPLATE_W } from './geometry/templates';
import { serializeScore } from './fuse/serialize';
import { connectedComponents } from './engine/ccl';
import { recognizeJianpu } from './engine/jianpu';
import { recognizeLyrics } from './engine/lyrics';
import { detectSlurs } from './engine/slur';
import type { Binary, JpNum, StaffRow } from './engine/types';

test('几何识别对两行独立数字模板分行并保持顺序', () => {
  const width = 150;
  const height = 110;
  const data = new Uint8Array(width * height).fill(255);
  for (const [digit, top] of [[1, 8], [5, 63]]) {
    for (let column = 0; column < 3; column += 1) {
      const template = digitTemplates().find(entry => entry.digit === digit + column);
      assert.ok(template);
      assert.equal(template.values.length, TEMPLATE_W * TEMPLATE_H);
      template.values.forEach((value, index) => {
        const x = 12 + column * 35 + index % TEMPLATE_W;
        const y = top + Math.floor(index / TEMPLATE_W);
        data[y * width + x] = value > 0.5 ? 0 : 255;
      });
    }
  }
  assert.deepEqual(recognizeGeometry({ data, width, height }).map(row => row.source), ['1 2 3', '5 6 7']);
});

test('序列化保留谱行歌词、八度和小节线', () => {
  const notes: JpNum[] = [1, 2, 3, 4].map((digit, index) => ({
    digit, bbox: { x: 10 + index * 20, y: 10, w: 12, h: 20 },
    dot: 0, octave: index === 1 ? 1 : 0, div: 0, augment: 0, lyrics: [['春', '夏', '秋', '冬'][index]],
  }));
  const result = serializeScore({
    title: '四季', key: 'C', fifths: 0, beats: 4, beatType: 4,
    rows: [{ topY: 10, bottomY: 30, nums: notes, barlineXs: [90] }],
  });
  assert.match(result.source, /^标题：四季$/m);
  assert.match(result.source, /^Q .*1 2' 3 4 \|$/m);
  assert.match(result.source, /^C 春 夏 秋 冬$/m);
  assert.deepEqual(result.issues, []);
});

test('序列化保留三条减时线并仅对四条以上提示', () => {
  const makeNote = (div: number): JpNum => ({
    digit: 5, bbox: { x: 10, y: 10, w: 12, h: 20 },
    dot: 0, octave: 0, div, augment: 0,
  });
  const serialize = (div: number) => serializeScore({
    title: '三十二分', key: 'C', fifths: 0, beats: 4, beatType: 4,
    rows: [{ topY: 10, bottomY: 30, nums: [makeNote(div)], barlineXs: [90] }],
  });

  const three = serialize(3);
  assert.match(three.source, /^Q 5\/\/\/ \|$/m);
  assert.deepEqual(three.issues, []);
  assert.deepEqual(three.rows[0].issues, []);

  const four = serialize(4);
  assert.match(four.source, /^Q 5\/\/\/ \|$/m);
  assert.ok(four.rows[0].issues.some((issue) => issue.includes('超出当前语法')));
});

function bitmap(w: number, h: number) {
  const bin: Binary = { w, h, data: new Uint8Array(w * h) };
  const draw = (x: number, y: number, width: number, height = 1) => {
    for (let row = y; row < y + height; row += 1) {
      bin.data.fill(1, row * w + x, row * w + x + width);
    }
  };
  return { bin, draw };
}

function staffNote(x: number, y: number): JpNum {
  return { digit: 5, bbox: { x, y, w: 12, h: 19 }, dot: 0, octave: 0, div: 0, augment: 0 };
}

test('跨页装饰块不遮挡弧线，行末和短行首弧按同音接续', () => {
  const { bin, draw } = bitmap(240, 200);
  draw(0, 0, 2, 190);
  draw(0, 0, 210, 2);

  const start = staffNote(154, 66);
  start.augment = 1;
  const stop = staffNote(50, 142);
  const first = staffNote(50, 66);
  const second = staffNote(95, 66);
  const rows: StaffRow[] = [
    { nums: [first, second, start], barlineXs: [212], topY: 66, bottomY: 85 },
    { nums: [stop, staffNote(95, 142)], barlineXs: [212], topY: 142, bottomY: 161 },
  ];
  for (let x = 56; x <= 101; x += 1) {
    draw(x, 45 + Math.round(((x - 78.5) / 22.5) ** 2 * 10), 1);
  }
  for (let x = 160; x <= 212; x += 1) {
    draw(x, 46 + Math.round((Math.max(0, 181 - x) / 21) ** 2 * 9), 1);
  }
  for (let x = 43; x <= 55; x += 1) {
    draw(x, 121 + Math.round(((x - 43) / 12) ** 2 * 10), 1, 2);
  }

  detectSlurs(bin, connectedComponents(bin), rows, 19);

  assert.equal(first.tieStart, true);
  assert.equal(second.tieStop, true);
  assert.equal(start.slurStart, 1);
  assert.equal(stop.slurStop, 1);
});

test('短延长线和粘连双八度点留在音符上', async () => {
  const { bin, draw } = bitmap(260, 95);
  for (const x of [70, 120, 155, 190]) draw(x, 40, 12, 19);
  draw(2, 33, 2, 32);
  draw(220, 33, 2, 32);
  [6, 9, 10, 9, 7].forEach((width, row) => draw(95 + Math.floor((10 - width) / 2), 47 + row, width));
  [2, 4, 5, 5, 3, 2, 4, 5, 5, 3].forEach((width, row) =>
    draw(74 + Math.floor((5 - width) / 2), 27 + row, width));

  const result = await recognizeJianpu(bin, {
    async recognizeDigits(_bin, rects) { return rects.map(() => 5); },
  });

  assert.equal(result.rows.length, 1);
  assert.equal(result.rows[0].nums.length, 4);
  assert.deepEqual(result.rows[0].barlineXs, [221]);
  assert.equal(result.rows[0].nums[0].augment, 1);
  assert.equal(result.rows[0].nums[0].octave, 2);
});

test('贯穿相邻谱行的装饰框不进入歌词识别', async () => {
  const { bin, draw } = bitmap(200, 190);
  draw(2, 1, 3, 180);
  draw(2, 175, 190, 3);
  const rows = [38, 102].map((y) => ({
    nums: [staffNote(25, y), staffNote(70, y), staffNote(115, y)],
    topY: y, bottomY: y + 19, barlineXs: [145],
  }));
  for (const row of rows) {
    for (const note of row.nums) draw(note.bbox.x, note.bbox.y, note.bbox.w, note.bbox.h);
  }
  const result = await recognizeLyrics(bin, connectedComponents(bin), rows, 19, {
    async recognizeDigits() { return []; },
    async recognizeTexts() { assert.fail('装饰墨迹不应送入文字识别'); },
  });

  assert.deepEqual(result, { lyrics: [], chords: [] });
});
