import assert from 'node:assert/strict';
import { test } from 'node:test';
import { recognizeGeometry } from './geometry/recognize';
import { digitTemplates, TEMPLATE_H, TEMPLATE_W } from './geometry/templates';
import { serializeScore } from './fuse/serialize';
import type { JpNum } from './engine/types';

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
