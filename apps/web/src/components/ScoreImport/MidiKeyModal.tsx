import React, { useState } from 'react';
import type { KeyName } from '@hh-jianpu/core';
import Modal from '../ui/Modal';
import { Select } from '../ui/Select';
import { Button } from '../ui/shadcn';
import { MIDI_FEEDBACK_TEXT, MIDI_KEY_OPTIONS } from '../../services/scoreFileText';

interface MidiKeyModalProps {
  readonly title: string;
  readonly onClose: () => void;
  readonly onChoose: (key: KeyName) => void | Promise<void>;
}

/** 显式选择缺少调号的首调，不让导入器暗中当作 C 调。 */
export const MidiKeyModal: React.FC<MidiKeyModalProps> = ({ title, onClose, onChoose }) => {
  const [key, setKey] = useState<KeyName | ''>('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const handleChoose = async () => {
    if (!key) {
      setError(MIDI_FEEDBACK_TEXT.choose);
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await onChoose(key);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : MIDI_FEEDBACK_TEXT.unmapped);
      setBusy(false);
    }
  };
  return (
    <Modal open onClose={busy ? () => undefined : onClose} onConfirm={() => void handleChoose()}
      className="max-w-md" labelledBy="midi-choose-key-title" describedBy="midi-choose-key-description">
      <div className="flex flex-col p-5 sm:p-6">
        <div className="flex items-start justify-between gap-4">
          <div>
            <h2 id="midi-choose-key-title" className="text-lg font-semibold">{MIDI_FEEDBACK_TEXT.title}</h2>
            <p id="midi-choose-key-description" className="mt-1 break-words text-sm text-secondary">{title}</p>
          </div>
          <Button variant="ghost" size="sm" aria-label="关闭选调窗口" disabled={busy} onClick={onClose}>✕</Button>
        </div>
        <p className="mt-4 text-sm text-ink">{MIDI_FEEDBACK_TEXT.preserved}</p>
        <label htmlFor="midi-score-key" className="mt-4 text-sm font-medium text-ink">{MIDI_FEEDBACK_TEXT.selectKey}</label>
        <Select<KeyName | ''> id="midi-score-key" value={key} onChange={value => { setKey(value); setError(null); }}
          options={[{ value: '', label: MIDI_FEEDBACK_TEXT.selectKey }, ...MIDI_KEY_OPTIONS.map(item => ({ value: item, label: `1=${item}` }))]}
          disabled={busy} ariaLabel={MIDI_FEEDBACK_TEXT.selectKey} />
        <p className="mt-2 text-xs text-secondary">如原谱写着 1=A，请选择 A。选择会按该调号解释这份 MIDI 的音高。</p>
        {error && <p role="alert" className="mt-3 text-sm text-error">{error}</p>}
        <div className="mt-6 flex justify-end gap-2">
          <Button type="button" variant="outline" disabled={busy} onClick={onClose}>{MIDI_FEEDBACK_TEXT.cancel}</Button>
          <Button type="button" disabled={busy || key === ''} onClick={() => void handleChoose()}>{MIDI_FEEDBACK_TEXT.apply}</Button>
        </div>
      </div>
    </Modal>
  );
};
