import React from 'react';
import type { NoteElement, NotePosition, Score } from '@hh-jianpu/core';
import { getFingeringDisplay } from '../fingering';
import type { FingerHoleState, MFingeringDisplay } from '../fingering';
import type { MInstrumentId } from '../types';
import { fmtPitch } from '../scoreUtils';
import { getMInstrument } from '../config';
import { Button, Icon } from '../ui';

interface FingerCardProps {
  readonly label: string;
  readonly note: NoteElement | null;
  readonly display: MFingeringDisplay;
  readonly current: boolean;
}

const PipeDiagram: React.FC<{ readonly holes: readonly FingerHoleState[] }> = ({ holes }) => (
  <svg className="m-pipe-diagram" width="26" height={Math.max(44, holes.length * 8 + 8)} viewBox={`0 0 26 ${Math.max(44, holes.length * 8 + 8)}`} aria-hidden="true">
    <rect x="8" y="1" width="10" height={Math.max(42, holes.length * 8 + 6)} rx="5" className="m-pipe-body" />
    {holes.map((state, index) => (
      <circle key={index} cx="13" cy={9 + index * 8} r="2.8" className={`m-pipe-hole m-pipe-hole--${state}`} />
    ))}
  </svg>
);

const FingerCard: React.FC<FingerCardProps> = ({ label, note, display, current }) => (
  <div className={`m-finger-card ${current ? 'is-current' : ''}`}>
    <div className="m-finger-copy">
      <div className="m-finger-label">{label}</div>
      <div className="m-finger-note">{fmtPitch(note)}</div>
      <div className="m-finger-hint">{display.hint}</div>
      {display.detail && <div className="m-finger-detail">{display.detail}</div>}
    </div>
    {display.kind === 'pipe' && display.holes.length > 0 && <PipeDiagram holes={display.holes} />}
    {display.kind === 'harmonica' && display.tag && (
      <span className={`m-harmonica-tag m-harmonica-tag--${display.tagKind ?? 'blow'}`}>{display.tag}</span>
    )}
    {(display.kind === 'vocal' || display.kind === 'general') && (
      <span className="m-finger-kind-icon"><Icon name={display.kind === 'vocal' ? 'graphic_eq' : 'article'} /></span>
    )}
  </div>
);

function currentElement(positions: readonly NotePosition[], currentIndex: number): NoteElement | null {
  const exact = positions.find(position => position.index === currentIndex);
  if (!exact) return positions[0]?.note ?? null;
  if (exact.note.type === 'note' || exact.note.type === 'rest') return exact.note;
  for (let cursor = currentIndex - 1; cursor >= 0; cursor -= 1) {
    const previous = positions.find(position => position.index === cursor);
    if (previous?.note.type === 'note') return previous.note;
  }
  return exact.note;
}

function nextElement(positions: readonly NotePosition[], currentIndex: number): NoteElement | null {
  for (let cursor = currentIndex + 1; cursor < positions.length; cursor += 1) {
    const candidate = positions.find(position => position.index === cursor);
    if (candidate?.note.type === 'note') return candidate.note;
  }
  return null;
}

export interface FingeringPanelProps {
  readonly score: Score;
  readonly positions: readonly NotePosition[];
  readonly currentIndex: number;
  readonly instrumentId: MInstrumentId;
  readonly onPickInstrument: () => void;
}

export const FingeringPanel: React.FC<FingeringPanelProps> = ({
  score, positions, currentIndex, instrumentId, onPickInstrument,
}) => {
  const instrument = getMInstrument(instrumentId);
  const currentNote = currentElement(positions, currentIndex);
  const nextNote = nextElement(positions, currentIndex);
  const currentDisplay = getFingeringDisplay(instrumentId, currentNote, score);
  const nextDisplay = getFingeringDisplay(instrumentId, nextNote, score);
  return (
    <section className="m-fingering-dock" aria-label="指法联动">
      <div className="m-fingering-head">
        <Button variant="ghost" className="m-instrument-pill" onClick={onPickInstrument} aria-label="选择练习乐器">
          <Icon name={instrument.icon} />
          <span>{instrument.short}</span>
          <Icon name="expand_more" />
        </Button>
        <span className="m-fingering-caption">当前 + 预告</span>
      </div>
      <div className="m-fingering-cards">
        <FingerCard label="当前音" note={currentNote} display={currentDisplay} current />
        <FingerCard label="下一音准备" note={nextNote} display={nextDisplay} current={false} />
      </div>
      {instrument.name === '八孔洞箫' && (
        <p className="m-fingering-legend"><i className="m-hole-dot" />实心按住 <i className="m-hole-dot is-open" />空心打开</p>
      )}
    </section>
  );
};
