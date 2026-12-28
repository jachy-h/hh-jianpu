import { Prec, StateEffect, StateField } from '@codemirror/state';
import { Decoration, EditorView, keymap, showTooltip, WidgetType } from '@codemirror/view';
import { fullBar, melody, suggest, type Suggestions } from './completion';

class Preview extends WidgetType {
  constructor(readonly value: string) { super(); }
  toDOM() {
    const span = document.createElement('span');
    span.style.opacity = '0.48';
    span.textContent = this.value;
    return span;
  }
}

const set = StateEffect.define<Suggestions | null>();
const active = StateField.define<Suggestions | null>({
  create: () => null,
  update(current, tr) {
    if (tr.state.readOnly) return null;
    for (const effect of tr.effects) if (effect.is(set)) return effect.value;
    return tr.docChanged || tr.selection ? null : current;
  },
  provide: field => [
    EditorView.decorations.from(field, s => s?.kind === 'phrase'
      ? Decoration.set([Decoration.widget({ widget: new Preview(s.choices[s.index].join('')), side: 1 }).range(s.from)])
      : Decoration.none),
    showTooltip.from(field, s => s ? {
      pos: s.from, above: true,
      create(view) {
        const dom = document.createElement('div');
        dom.className = 'jp-completion';
        const button = (label: string, action: () => void, title = label) => {
          const el = document.createElement('button');
          el.type = 'button';
          el.textContent = label;
          el.title = title;
          el.setAttribute('aria-label', title);
          el.onmousedown = e => e.preventDefault();
          el.onclick = () => { action(); view.focus(); };
          dom.appendChild(el);
        };
        if (s.kind === 'syntax') {
          s.choices.forEach(([name], i) => {
            button(name.slice(0,-1), () => accept(view, i));
            if (i === s.index) dom.lastElementChild!.classList.add('selected');
          });
          requestAnimationFrame(() => {
            const item = dom.querySelector<HTMLElement>('.selected');
            if (item) dom.scrollTop = item.offsetTop - dom.clientHeight / 2;
          });
        } else {
          if (s.choices.length > 1) {
            button('‹', () => cycle(view,-1), '上一条');
            dom.append((s.index + 1) + '/' + s.choices.length);
            button('›', () => cycle(view,1), '下一条');
          }
          button('接受一小节', () => accept(view));
        }
        button('×', () => dismiss(view), '关闭');
        return { dom };
      },
    } : null),
  ],
});

function dismiss(view: EditorView) {
  if (!view.state.field(active)) return false;
  view.dispatch({ effects: set.of(null) });
  return true;
}

function cycle(view: EditorView, step: number, syntax = false) {
  const s = view.state.field(active);
  if (!s || (syntax && s.kind !== 'syntax')) return false;
  const index = (s.index + step + s.choices.length) % s.choices.length;
  view.dispatch({ effects: set.of({ ...s, index }) });
  return true;
}

function accept(view: EditorView, index?: number) {
  const s = view.state.field(active);
  if (!s || view.composing || view.state.readOnly) return false;
  const [first, ...rest] = s.choices[index ?? s.index];
  const insert = first + (s.kind === 'phrase' && !rest.length ? ' ' : '');
  const anchor = s.from + insert.length;
  view.dispatch({ changes: { from: s.from, to: s.to, insert }, selection: { anchor },
    effects: set.of(rest.length ? { ...s, choices: [rest], index: 0, from: anchor, to: anchor } : null),
    userEvent: 'input.complete', scrollIntoView: true });
  return true;
}

function refresh(view: EditorView) {
  const { state } = view;
  const { head, empty } = state.selection.main;
  if (!empty || state.readOnly || view.composing || !view.hasFocus || state.selection.ranges.length !== 1) return;
  const next = suggest(state.sliceDoc(0, head), state.sliceDoc(head, state.doc.lineAt(head).to));
  if (next) view.dispatch({ effects: set.of(next) });
}

const pairs: Record<string,string> = { '(': ')', '[': ']', '{': '}' };
export const completion = [
  active,
  EditorView.baseTheme({
    '.jp-completion': { display: 'flex', flexWrap: 'wrap', alignItems: 'center', maxWidth: 'min(310px,88vw)',
      maxHeight: '155px', overflowY: 'auto', background: 'Canvas', color: 'CanvasText', padding: '3px', borderRadius: '6px' },
    '.jp-completion button': { minWidth: '36px', minHeight: '36px', padding: '4px 8px', cursor: 'pointer' },
    '.jp-completion button.selected, .jp-completion button:hover': { background: 'Highlight', color: 'HighlightText' },
  }),
  EditorView.inputHandler.of((view, from, to, text) => {
    const { state } = view;
    if (view.composing || state.readOnly || state.selection.ranges.length !== 1 || !'()[]{} '.includes(text) || text.length !== 1) return false;
    const prefix = state.sliceDoc(0, from);
    if (!melody(prefix)) return false;
    const after = state.sliceDoc(to, state.doc.lineAt(to).to);
    if (pairs[text]) {
      view.dispatch({ changes: { from, to, insert: text + state.sliceDoc(from,to) + pairs[text] },
        selection: { anchor: from + 1, head: to + 1 }, userEvent: 'input.type' });
    } else if (from === to && text !== ' ' && after.startsWith(text)) {
      view.dispatch({ selection: { anchor: to + 1 } });
    } else if (from === to && text === ' ' && !after.trim() && fullBar(prefix)) {
      view.dispatch({ changes: { from, insert: ' | ' }, selection: { anchor: from + 3 }, userEvent: 'input.complete' });
    } else return false;
    return true;
  }),
  EditorView.updateListener.of(update => {
    if (update.transactions.some(tr => tr.docChanged && tr.isUserEvent('input.type'))) {
      const doc = update.state.doc;
      queueMicrotask(() => {
        if (update.view.state.doc === doc) refresh(update.view);
      });
    }
  }),
  EditorView.domEventHandlers({
    compositionstart: (_,view) => { dismiss(view); },
    compositionend: (_,view) => { setTimeout(() => refresh(view), 0); },
  }),
  Prec.highest(keymap.of([
    { key: 'Tab', run: view => accept(view) },
    { key: 'Enter', run: view => view.state.field(active)?.kind === 'syntax' && accept(view) },
    { key: 'Escape', run: dismiss },
    { key: 'Alt-[', run: view => cycle(view,-1) },
    { key: 'Alt-]', run: view => cycle(view,1) },
    { key: 'ArrowUp', run: view => cycle(view,-1,true) },
    { key: 'ArrowDown', run: view => cycle(view,1,true) },
  ])),
];
