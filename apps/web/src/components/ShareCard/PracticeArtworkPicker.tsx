import { Upload, X } from 'lucide-react';
import React, { useRef, useState } from 'react';
import { XIAO_ARTWORKS } from '../Player/result-templates/xiaoArtworks';
import { ArtworkPicker } from '../ArtworkPicker';
import { Button } from '../ui/shadcn';
import { DEFAULT_PRACTICE_CARD_ARTWORK_ID } from './practicePostcard';
import { createCustomStamp, saveCustomStamps, type CustomStamp } from './customStamps';
import {
  PRACTICE_CARD_ARTWORK_HINT, PRACTICE_CARD_ARTWORK_TITLE, PRACTICE_CARD_CUSTOM_STAMP_DECODE_ERROR,
  PRACTICE_CARD_CUSTOM_STAMP_LIMIT_ERROR, PRACTICE_CARD_CUSTOM_STAMP_MAX,
  PRACTICE_CARD_CUSTOM_STAMP_REMOVE, PRACTICE_CARD_CUSTOM_STAMP_SAVE_ERROR,
  PRACTICE_CARD_CUSTOM_STAMPS_EMPTY, PRACTICE_CARD_CUSTOM_STAMPS_HINT, PRACTICE_CARD_CUSTOM_STAMPS_TITLE,
  PRACTICE_CARD_UPLOAD_STAMP_BUSY, PRACTICE_CARD_UPLOAD_STAMP_LABEL,
} from './share-card-utils';

interface PracticeArtworkPickerProps {
  readonly selectedId: string;
  readonly onSelect: (artworkId: string) => void;
  readonly customStamps: readonly CustomStamp[];
  readonly onCustomStampsChange: (stamps: CustomStamp[]) => void;
  readonly disabled?: boolean;
}

/** 分享练习卡时从内置插画池或本地上传的邮票中选择；上传图片只保存在本机浏览器。 */
export const PracticeArtworkPicker: React.FC<PracticeArtworkPickerProps> = ({
  selectedId, onSelect, customStamps, onCustomStampsChange, disabled = false,
}) => {
  const inputRef = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const unavailable = disabled || busy;

  const handleUploadClick = () => {
    if (unavailable || customStamps.length >= PRACTICE_CARD_CUSTOM_STAMP_MAX) return;
    setError('');
    inputRef.current?.click();
  };

  const handleFileChange = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.currentTarget.files?.[0];
    event.currentTarget.value = '';
    if (!file) return;
    if (customStamps.length >= PRACTICE_CARD_CUSTOM_STAMP_MAX) {
      setError(PRACTICE_CARD_CUSTOM_STAMP_LIMIT_ERROR);
      return;
    }
    setBusy(true);
    setError('');
    try {
      const stamp = await createCustomStamp(file);
      const next = [...customStamps, stamp];
      if (!saveCustomStamps(next)) throw new Error(PRACTICE_CARD_CUSTOM_STAMP_SAVE_ERROR);
      onCustomStampsChange(next);
      onSelect(stamp.id);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : PRACTICE_CARD_CUSTOM_STAMP_DECODE_ERROR);
    } finally {
      setBusy(false);
    }
  };

  const handleRemove = (stamp: CustomStamp) => {
    if (unavailable) return;
    const next = customStamps.filter(item => item.id !== stamp.id);
    if (!saveCustomStamps(next)) {
      setError(PRACTICE_CARD_CUSTOM_STAMP_SAVE_ERROR);
      return;
    }
    setError('');
    onCustomStampsChange(next);
    if (selectedId === stamp.id) onSelect(DEFAULT_PRACTICE_CARD_ARTWORK_ID);
  };

  return (
    <div className="space-y-4">
      <ArtworkPicker
        artworks={XIAO_ARTWORKS}
        selectedId={selectedId}
        onSelect={onSelect}
        title={PRACTICE_CARD_ARTWORK_TITLE}
        hint={PRACTICE_CARD_ARTWORK_HINT}
        ariaLabelPrefix="选择插画"
        tone="light"
        layout="grid"
        disabled={unavailable}
      />

      <section aria-label={PRACTICE_CARD_CUSTOM_STAMPS_TITLE} className="rounded-lg border border-divider bg-canvas p-3">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="text-sm font-medium">{PRACTICE_CARD_CUSTOM_STAMPS_TITLE}</p>
            <p className="mt-1 text-xs leading-5 text-secondary">{PRACTICE_CARD_CUSTOM_STAMPS_HINT}</p>
          </div>
          <Button
            variant="outline"
            size="sm"
            type="button"
            disabled={unavailable || customStamps.length >= PRACTICE_CARD_CUSTOM_STAMP_MAX}
            aria-busy={busy}
            onClick={handleUploadClick}
            className="shrink-0"
          >
            <Upload size={14} aria-hidden />{busy ? PRACTICE_CARD_UPLOAD_STAMP_BUSY : PRACTICE_CARD_UPLOAD_STAMP_LABEL}
          </Button>
        </div>
        <input
          ref={inputRef}
          type="file"
          accept="image/png,image/jpeg,image/webp"
          className="sr-only"
          tabIndex={-1}
          aria-label={PRACTICE_CARD_UPLOAD_STAMP_LABEL}
          disabled={unavailable}
          onChange={event => { void handleFileChange(event); }}
        />
        {customStamps.length === 0 ? (
          <p className="mt-3 text-xs leading-5 text-secondary">{PRACTICE_CARD_CUSTOM_STAMPS_EMPTY}</p>
        ) : (
          <ul className="mt-3 grid grid-cols-3 gap-2">
            {customStamps.map(stamp => {
              const selected = selectedId === stamp.id;
              return (
                <li key={stamp.id} className="relative min-w-0">
                  <Button
                    variant="unstyled"
                    size={null}
                    type="button"
                    aria-pressed={selected}
                    aria-label={`选择自定义邮票：${stamp.label}`}
                    disabled={unavailable}
                    onClick={() => onSelect(stamp.id)}
                    className="block w-full rounded-lg border border-divider bg-paper p-1 text-center text-secondary hover:border-link aria-pressed:border-link aria-pressed:bg-selection aria-pressed:text-link"
                  >
                    <img
                      src={stamp.source}
                      alt=""
                      aria-hidden="true"
                      draggable={false}
                      className="aspect-[3/4] w-full rounded-md object-cover"
                    />
                    <span className="mt-1 block truncate text-[11px] leading-4">{stamp.label}</span>
                  </Button>
                  <Button
                    variant="unstyled"
                    size={null}
                    type="button"
                    aria-label={`${PRACTICE_CARD_CUSTOM_STAMP_REMOVE}：${stamp.label}`}
                    disabled={unavailable}
                    onClick={() => handleRemove(stamp)}
                    className="absolute right-0.5 top-0.5 grid size-6 place-items-center rounded-full border border-divider bg-paper text-secondary hover:text-error disabled:opacity-40"
                  >
                    <X size={12} aria-hidden />
                  </Button>
                </li>
              );
            })}
          </ul>
        )}
        {error && <p role="alert" className="mt-2 text-xs leading-5 text-error">{error}</p>}
      </section>
    </div>
  );
};
