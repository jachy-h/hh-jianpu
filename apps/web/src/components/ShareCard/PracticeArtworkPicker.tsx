import React, { useId } from 'react';
import { XIAO_ARTWORKS } from '../Player/result-templates/xiaoArtworks';
import { PRACTICE_CARD_ARTWORK_HINT, PRACTICE_CARD_ARTWORK_TITLE } from './share-card-utils';

interface PracticeArtworkPickerProps {
  readonly selectedId: string;
  readonly onSelect: (artworkId: string) => void;
}

/** 分享练习卡时从结算插画池选择邮票插画。 */
export const PracticeArtworkPicker: React.FC<PracticeArtworkPickerProps> = ({ selectedId, onSelect }) => {
  const titleId = useId();
  if (!XIAO_ARTWORKS.length) return null;

  return (
    <div className="mb-4">
      <div className="mb-2 flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
        <span id={titleId} className="text-xs font-medium text-ink">{PRACTICE_CARD_ARTWORK_TITLE}</span>
        <span className="text-[11px] text-played">{PRACTICE_CARD_ARTWORK_HINT}</span>
      </div>
      <div
        role="group"
        aria-labelledby={titleId}
        className="-mx-1 flex snap-x gap-2 overflow-x-auto px-1 pb-1"
      >
        {XIAO_ARTWORKS.map(artwork => {
          const selected = artwork.id === selectedId;
          return (
            <button
              key={artwork.id}
              type="button"
              aria-pressed={selected}
              aria-label={`选择插画：${artwork.label}`}
              onClick={() => onSelect(artwork.id)}
              className={`flex w-16 shrink-0 snap-start flex-col items-center gap-1 rounded-lg border p-1 text-center transition-colors sm:w-[4.5rem] ${
                selected
                  ? 'border-select-border bg-selection text-link'
                  : 'border-divider bg-paper text-secondary hover:border-select-border hover:text-link'
              }`}
            >
              <img
                src={artwork.source}
                alt=""
                aria-hidden="true"
                draggable={false}
                className={`aspect-[3/4] w-full rounded-md object-cover ${selected ? 'ring-2 ring-highlight ring-offset-1 ring-offset-paper' : ''}`}
              />
              <span className="w-full truncate text-[11px] font-medium">{artwork.label}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
};
