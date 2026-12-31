import { ChangeSet, type ChangeDesc } from '@codemirror/state';
import type { makeDraft } from './editorAdapter';

export interface DraftReviewItem {
  index: number;
  reason: string;
  from: number;
  to: number;
  omitted: boolean;
}

export interface DraftReview {
  source: string;
  items: DraftReviewItem[];
}

export function reviewFromDraft(draft: NonNullable<ReturnType<typeof makeDraft>>): DraftReview {
  return {
    source: draft.source,
    items: draft.warnings.map(({ index, reason }) => {
      const cues = draft.cues.filter(cue => cue.index === index);
      if (cues.length) {
        return { index, reason, from: cues[0].from, to: cues[cues.length - 1].to, omitted: false };
      }

      // 未写入谱面的音符定位到前后音符之间，方便在原位置补写。
      const next = draft.cues.findIndex(cue => cue.index > index);
      const previousCue = next === -1 ? draft.cues[draft.cues.length - 1] : draft.cues[next - 1];
      const nextCue = draft.cues[next];
      const from = previousCue?.to ?? nextCue?.from ?? draft.source.length;
      return { index, reason, from, to: nextCue?.from ?? from, omitted: true };
    }),
  };
}

export function updateDraftReview(review: DraftReview, source: string, changes: ChangeDesc): DraftReview {
  const items = review.items.flatMap(item => {
    let edited = false;
    changes.iterChangedRanges((from, to) => {
      if (from === to) {
        edited ||= item.omitted ? from >= item.from && from <= item.to : from > item.from && from < item.to;
        // 在音符边界添加升降号、时值或八度记号也属于改谱。
        if (!item.omitted && (from === item.from || from === item.to)) {
          const inserted = source.slice(changes.mapPos(from, -1), changes.mapPos(from, 1));
          edited ||= from === item.from ? /^[#b(]+$/.test(inserted) : /^[',/.)-]+$/.test(inserted);
        }
      } else {
        edited ||= item.from === item.to
          ? from <= item.from && to > item.from
          : from < item.to && to > item.from;
      }
    });
    if (edited) return [];
    const from = changes.mapPos(item.from, 1);
    return [{ ...item, from, to: Math.max(from, changes.mapPos(item.to, -1)) }];
  });
  return { source, items };
}

/** 非编辑器操作只提供新谱文，保留两端未改动内容的对应关系。 */
export function reconcileDraftReview(review: DraftReview, source: string) {
  if (review.source === source) return review;
  let from = 0;
  let oldEnd = review.source.length;
  let newEnd = source.length;
  while (from < Math.min(oldEnd, newEnd) && review.source[from] === source[from]) from++;
  while (oldEnd > from && newEnd > from && review.source[oldEnd - 1] === source[newEnd - 1]) {
    oldEnd--;
    newEnd--;
  }
  const changes = ChangeSet.of({ from, to: oldEnd, insert: source.slice(from, newEnd) }, review.source.length);
  return updateDraftReview(review, source, changes);
}

const storageKey = (id: string) => 'hh-melody-review:' + id;

export function readDraftReview(id: string): DraftReview | undefined {
  try {
    const raw = sessionStorage.getItem(storageKey(id));
    return raw ? JSON.parse(raw) as DraftReview : undefined;
  } catch {
    return undefined;
  }
}

export function saveDraftReview(id: string, review: DraftReview) {
  try {
    sessionStorage.setItem(storageKey(id), JSON.stringify(review));
  } catch {
    // 浏览器禁止会话存储时，仍可打开已保存的草稿。
  }
}
