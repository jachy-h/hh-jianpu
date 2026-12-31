import React from 'react';
import { M_INSTRUMENTS } from '../config';
import type { MInstrumentId } from '../types';
import { Button, Icon, Sheet } from '../ui';

export interface InstrumentPickerSheetProps {
  readonly placement?: 'bottom' | 'center';
  readonly open: boolean;
  readonly onClose: () => void;
  readonly value: MInstrumentId;
  readonly onPick: (id: MInstrumentId) => void;
}

export const InstrumentPickerSheet: React.FC<InstrumentPickerSheetProps> = ({ open, onClose, value, onPick, placement }) => (
  <Sheet placement={placement} open={open} onOpenChange={next => { if (!next) onClose(); }} title="选择练习乐器">
    <div className="m-setting-group">
      {M_INSTRUMENTS.map(instrument => (
        <Button
          key={instrument.id}
          variant="ghost"
          className={`m-pick-row ${instrument.id === value ? 'is-active' : ''}`}
          aria-pressed={instrument.id === value}
          onClick={() => { onPick(instrument.id); onClose(); }}
        >
          <span className="m-pick-icon"><Icon name={instrument.icon} /></span>
          <span className="m-pick-copy">
            <strong>{instrument.name}</strong>
            <span>{instrument.description}</span>
          </span>
          {instrument.id === value && <Icon name="check" className="m-pick-check" />}
        </Button>
      ))}
    </div>
  </Sheet>
);
