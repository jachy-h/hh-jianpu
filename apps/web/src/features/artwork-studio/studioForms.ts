import {
  ARTWORK_STUDIO_COPY as COPY, BATCH_ID_PATTERN, DEFAULT_EDGE_COLORS, HEX_COLOR_PATTERN,
  MAX_STYLES, SLUG_PATTERN, defaultBatchIdFor, getArtworkInstrumentLabel, isArtworkIdForInstrument,
  suggestArtworkId, type ArtworkStyleInput,
} from './config';
import type { ArtworkInstrument } from '../../components/Player/result-templates/artwork';
import type { StudioBatch, StudioItem } from './api';

export interface ImportDraft {
  readonly artworkId: string;
  readonly label: string;
  readonly edgeColors: readonly [string, string];
}

function isDefaultEdgeColors(colors: readonly [string, string]): boolean {
  return colors[0].toLowerCase() === DEFAULT_EDGE_COLORS[0] && colors[1].toLowerCase() === DEFAULT_EDGE_COLORS[1];
}

export function artworkNumber(id: string): number {
  const match = /^(?:xiao|harmonica|piano)-(\d+)-/.exec(id);
  return match ? Number.parseInt(match[1], 10) : 0;
}

export function suggestedBatchId(instrument: ArtworkInstrument, latestBatchId: string | null | undefined): string {
  const base = defaultBatchIdFor(instrument);
  if (!latestBatchId || !latestBatchId.startsWith(base)) return base;
  if (latestBatchId === base) return `${base}-2`;
  const suffix = Number.parseInt(latestBatchId.slice(base.length + 1), 10);
  if (Number.isSafeInteger(suffix) && suffix > 0) return `${base}-${suffix + 1}`;
  return `${base}-2`;
}

export function buildImportDrafts(
  batch: StudioBatch,
  nextNumber: number,
  previous: Readonly<Record<string, ImportDraft>> = {},
  instrument: ArtworkInstrument = batch.instrument ?? 'xiao',
): Record<string, ImportDraft> {
  const drafts: Record<string, ImportDraft> = {};
  const usedNumbers = new Set<number>();
  for (const item of batch.items) {
    if (item.imported) usedNumbers.add(artworkNumber(item.imported.artworkId));
  }
  const remaining: StudioItem[] = [];
  for (const item of batch.items) {
    if (!item.master || item.imported) continue;
    const existing = previous[item.slug];
    if (existing) {
      drafts[item.slug] = existing;
      usedNumbers.add(artworkNumber(existing.artworkId));
    } else {
      remaining.push(item);
    }
  }
  let candidate = Math.max(1, nextNumber);
  for (const item of remaining) {
    while (usedNumbers.has(candidate)) candidate += 1;
    usedNumbers.add(candidate);
    drafts[item.slug] = {
      artworkId: suggestArtworkId(candidate, item.slug, instrument),
      label: item.name,
      edgeColors: [...DEFAULT_EDGE_COLORS],
    };
    candidate += 1;
  }
  return drafts;
}

export function applySampledColors(
  drafts: Readonly<Record<string, ImportDraft>>,
  slug: string,
  colors: readonly [string, string],
): Record<string, ImportDraft> {
  const current = drafts[slug];
  if (!current || !isDefaultEdgeColors(current.edgeColors)) return { ...drafts };
  return { ...drafts, [slug]: { ...current, edgeColors: [colors[0], colors[1]] } };
}

export function validateStyleForm(batchId: string, basePrompt: string, styles: readonly ArtworkStyleInput[]): string | null {
  if (!BATCH_ID_PATTERN.test(batchId.trim())) return COPY.validationErrors.batchId;
  if (!basePrompt.trim()) return COPY.validationErrors.basePrompt;
  if (styles.length === 0) return COPY.validationErrors.noStyles;
  if (styles.length > MAX_STYLES) return COPY.validationErrors.tooManyStyles;
  const slugs = new Set<string>();
  for (const style of styles) {
    const name = style.name.trim();
    const slug = style.slug.trim();
    if (!slug || !SLUG_PATTERN.test(slug)) return COPY.validationErrors.styleSlug;
    if (slugs.has(slug)) return COPY.validationErrors.duplicateSlug;
    slugs.add(slug);
    if (!name || name.length > 40) return COPY.validationErrors.styleName;
    if (!style.prompt.trim()) return COPY.validationErrors.stylePrompt;
  }
  return null;
}

export function validateImportDrafts(
  items: readonly StudioItem[],
  drafts: Readonly<Record<string, ImportDraft>>,
  instrument: ArtworkInstrument,
): string | null {
  const ids = new Set<string>();
  const instrumentLabel = getArtworkInstrumentLabel(instrument);
  for (const item of items) {
    if (!item.master || item.imported) continue;
    const draft = drafts[item.slug];
    if (!draft) return COPY.validationErrors.artworkIdRequiredFor(instrumentLabel);
    const artworkId = draft.artworkId.trim();
    if (!artworkId) return COPY.validationErrors.artworkIdRequiredFor(instrumentLabel);
    if (!isArtworkIdForInstrument(artworkId, instrument)) {
      return COPY.validationErrors.artworkIdInvalidFor(artworkId, instrumentLabel);
    }
    if (ids.has(artworkId)) return COPY.validationErrors.duplicateArtworkId;
    ids.add(artworkId);
    if (!draft.label.trim() || draft.label.trim().length > 40) return COPY.validationErrors.label;
    if (!HEX_COLOR_PATTERN.test(draft.edgeColors[0]) || !HEX_COLOR_PATTERN.test(draft.edgeColors[1])) {
      return COPY.validationErrors.edgeColorsInvalid;
    }
  }
  return null;
}

export function formatHistoryTime(value: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  const pad = (part: number) => String(part).padStart(2, '0');
  return `${date.getFullYear()}.${pad(date.getMonth() + 1)}.${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

export function fullPromptForBatch(batch: StudioBatch, item: StudioItem): string {
  return batch.basePrompt.trim() ? `${item.prompt.trim()}\n${batch.basePrompt.trim()}` : item.prompt.trim();
}

