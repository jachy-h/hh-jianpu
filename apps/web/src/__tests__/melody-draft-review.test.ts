import { ChangeSet, Text } from '@codemirror/state';
import { expect, it } from 'vitest';
import { updateDraftReview, type DraftReview } from '../features/melody-lab/draftReview';

const review: DraftReview = {
  source: 'Q 1 2 3',
  items: [
    { index: 0, reason: '音符过短', from: 2, to: 3, omitted: false },
    { index: 1, reason: '起止点重合', from: 3, to: 4, omitted: true },
    { index: 2, reason: '多个声部重叠', from: 4, to: 5, omitted: false },
  ],
};

function edit(previous: DraftReview, from: number, to: number, insert: string) {
  const changes = ChangeSet.of({ from, to, insert }, previous.source.length);
  return updateDraftReview(previous, changes.apply(Text.of([previous.source])).toString(), changes);
}

it('无关修改只移动定位范围，修改对应音符只移除该音的提示', () => {
  const shifted = edit(review, 0, 0, '标题: 测试\n');
  expect(shifted.items.map(item => item.from)).toEqual([9, 10, 11]);
  const corrected = edit(shifted, 9, 10, '5');
  expect(corrected.items.map(item => item.index)).toEqual([1, 2]);
});

it('在空缺位置补音只移除未写入谱面的提示', () => {
  const corrected = edit(review, 4, 4, '6 ');
  expect(corrected.items.map(item => item.index)).toEqual([0, 2]);
  expect(corrected.items[1]).toMatchObject({ from: 6, to: 7 });
});

it('在音符末尾修改时值会移除该音的提示', () => {
  const corrected = edit(review, 5, 5, '/');
  expect(corrected.items.map(item => item.index)).toEqual([0, 1]);
});
