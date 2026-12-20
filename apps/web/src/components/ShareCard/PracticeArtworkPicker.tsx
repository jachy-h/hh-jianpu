import React from 'react';
import { XIAO_ARTWORKS } from '../Player/result-templates/xiaoArtworks';
import { ArtworkPicker } from '../ArtworkPicker';
import { PRACTICE_CARD_ARTWORK_HINT, PRACTICE_CARD_ARTWORK_TITLE } from './share-card-utils';

interface PracticeArtworkPickerProps {
  readonly selectedId: string;
  readonly onSelect: (artworkId: string) => void;
}

/** 分享练习卡时从结算插画池选择邮票插画。 */
export const PracticeArtworkPicker: React.FC<PracticeArtworkPickerProps> = ({ selectedId, onSelect }) => (
  <ArtworkPicker
    artworks={XIAO_ARTWORKS}
    selectedId={selectedId}
    onSelect={onSelect}
    title={PRACTICE_CARD_ARTWORK_TITLE}
    hint={PRACTICE_CARD_ARTWORK_HINT}
    ariaLabelPrefix="选择插画"
    tone="light"
    layout="grid"
  />
);
