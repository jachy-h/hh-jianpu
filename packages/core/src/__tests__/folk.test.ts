import { expect, it } from 'vitest';
import { parse, scoreToSource, transposeScore } from '../parser/index.js';
import { folkLayout } from '../folk.js';

it('keeps stacked folk marks through transposition and separates their positions', () => {
  const source = "5'/{推弓}{一指,10,-20,120,30}6/ 2 3 4 |";
  const result = parse(source);
  expect(result.errors).toEqual([]);
  const first = result.score!.measures[0].notes[0];
  if (first.type !== 'note') throw Error();
  expect(first.sourceRange?.to).toBe(source.indexOf('6/'));
  const [a, b] = folkLayout(first, 20);
  expect(b.y).toBeLessThan(a.y);
  expect(b.x).toBe(2);
  const saved = scoreToSource(transposeScore(result.score!, 2));
  expect(saved).toContain('{推弓}{一指,10,-20,120,30}');
  expect(parse(saved).errors).toEqual([]);
});

it.each(['0{托}', '1 {吐}', '1{吐}{吐}', '1{重音}{轻奏}', '1{推弓,0,0,999,0}', '1{假}', '1{托}{抹}{勾}{摇}{劈}'])('rejects %s', input => {
  expect(parse(input + ' 2 3 4 |').errors.length).toBeGreaterThan(0);
});
