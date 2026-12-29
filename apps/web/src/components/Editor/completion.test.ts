import { describe, expect, it } from 'vitest';
import { EditorState, type TransactionSpec } from '@codemirror/state';
import { EditorView, keymap } from '@codemirror/view';
import { completion } from './completion-extension';
import { fullBar, suggest } from './completion';

describe('简谱补全', () => {
  it('正常编辑不会改变文档内容', () => {
    const state = EditorState.create({extensions: completion});
    expect(state.update({changes:{from:0,insert:'123'}}).state.doc.toString()).toBe('123');
  });
  it('筛选技法和拍号并覆盖已配对的右括号', () => {
    expect(suggest('1{推','}')).toMatchObject({from:2,to:4,choices:expect.arrayContaining([['推弓}']])});
    expect(suggest('@3')?.choices).toContainEqual(['3/4@']);
    expect(suggest('C 1{推')).toBeNull();
  });
  it('按实际时值和变拍判断满拍', () => {
    expect(fullBar('Q 1. 2/ 3 -')).toBe(true);
    expect(fullBar('Q 1 2 3')).toBe(false);
    expect(fullBar('Q 1 2 3 4 | @3/4@ 1 2 3')).toBe(true);
    expect(fullBar('C 1 2 3 4')).toBe(false);
  });
  const line = 'Q 1 2 3 5 | 6 5 3 2 |\nQ ';
  it('只匹配相同的音高和时值', () => {
    expect(suggest(line+'123')?.choices[0]).toEqual([' 5 |',' 6 5 3 2 |']);
    expect(suggest(line+'1/ 2/ 3')).toBeNull();
    expect(suggest(line+'1 2 3\'')).toBeNull();
    expect(suggest(line+'12')).toBeNull();
  });
  it('不跨行补齐残段', () => {
    expect(suggest('Q 1 2 3 4 | 5 6\nQ 7 1 |\nQ 123')?.choices[0]).toEqual([' 4 |']);
  });
  it('最多四小节，同长度优先最近', () => {
    expect(suggest('1235|6666|6666|6666|6666|1234|123')?.choices.map(c=>c.length)).toEqual([1,4]);
  });
});


function editor(doc: string) {
  let state = EditorState.create({doc, selection:{anchor:doc.length}, extensions:completion});
  const view = {
    get state() { return state; },
    hasFocus: true,
    dispatch(spec: TransactionSpec) {
      const tr = state.update(spec);
      state = tr.state;
      for (const listener of state.facet(EditorView.updateListener)) {
        listener({view, state, transactions:[tr]} as unknown as Parameters<typeof listener>[0]);
      }
    },
  } as unknown as EditorView;
  return {
    text: () => state.doc.toString(),
    type(text: string) {
      const pos = state.selection.main.head;
      if (!state.facet(EditorView.inputHandler).some(fn => fn(view,pos,pos,text,() => state.update({})))) {
        view.dispatch({changes:{from:pos,insert:text},selection:{anchor:pos+1},userEvent:'input.type'});
      }
    },
    key(name:string) {
      return state.facet(keymap).flat().find(k=>k.key===name)?.run?.(view);
    },
  };
}

it('配对、技法选择、空格补线', async () => {
  const e = editor('Q 1 2 3 4');
  e.type('{');
  expect(e.text()).toBe('Q 1 2 3 4{}');
  e.type('推');
  await Promise.resolve();
  expect(e.key('Enter')).toBe(true);
  e.type(' ');
  expect(e.text()).toBe('Q 1 2 3 4{推弓} | ');
});

it('切换候选并逐小节接受', async () => {
  const prefix = 'Q 1235|6666|1234|12';
  const e = editor(prefix);
  e.type('3');
  await Promise.resolve();
  expect(e.text()).toBe(prefix+'3');
  expect(e.key('Alt-]')).toBe(true);
  expect(e.key('Tab')).toBe(true);
  expect(e.text()).toBe(prefix+'3 5 |');
  expect(e.key('Tab')).toBe(true);
  expect(e.text()).toBe(prefix+'3 5 | 6666 |');
  expect(e.key('Escape')).toBe(true);
  expect(e.key('Tab')).toBe(false);
});

it('更长的匹配优先于最近的三音匹配', () => {
  expect(suggest('6666|1235|5555|1234|6666|123')?.choices[0][0]).toBe(' 5 |');
});
it('未满拍和已有小节线不重复补线', () => {
  const e = editor('Q 1 2 3');
  e.type(' ');
  expect(e.text()).toBe('Q 1 2 3 ');
  expect(fullBar('Q 1 2 3 4 |')).toBe(false);
});
