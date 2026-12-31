import { StateEffect, StateField } from '@codemirror/state';
import { Decoration, EditorView, WidgetType, type DecorationSet } from '@codemirror/view';
import type { DraftReviewItem } from '../../features/melody-lab/draftReview';

export const setReviewItems = StateEffect.define<readonly DraftReviewItem[]>();
const reviewMark = Decoration.mark({ class: 'cm-jianpu-review' });

class OmittedNoteMarker extends WidgetType {
  toDOM() {
    const marker = document.createElement('span');
    marker.className = 'cm-jianpu-review';
    marker.setAttribute('aria-hidden', 'true');
    marker.textContent = '\u00a0';
    return marker;
  }
}

const omittedMark = Decoration.widget({ widget: new OmittedNoteMarker(), side: 1 });

export const reviewDecorations = StateField.define<DecorationSet>({
  create: () => Decoration.none,
  update(decorations, transaction) {
    const update = transaction.effects.find(effect => effect.is(setReviewItems));
    if (!update) return decorations.map(transaction.changes);
    const ranges = update.value.flatMap(item => {
      if (item.from < 0 || item.from > transaction.newDoc.length || item.to > transaction.newDoc.length) return [];
      return item.omitted ? [omittedMark.range(item.from)] : item.from < item.to ? [reviewMark.range(item.from, item.to)] : [];
    });
    return Decoration.set(ranges, true);
  },
  provide: field => EditorView.decorations.from(field),
});
