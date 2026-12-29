import React from 'react';
import { Pause, Play, Square } from 'lucide-react';
import { Button } from '../../components/ui/shadcn';
import type { LayeredClockStatus } from './clock';
import {
  LAYERED_BPM_LIMIT,
  LAYERED_COPY,
  LAYERED_K_LIMIT,
  LAYERED_VIEW_MODES,
} from './config';
import { formatKValue } from './model';
import type { LayeredViewMode } from './types';

interface ToggleProps {
  readonly label: string;
  readonly checked: boolean;
  readonly onChange: (checked: boolean) => void;
}

const ToolbarToggle: React.FC<ToggleProps> = ({ label, checked, onChange }) => (
  <label className="layered-toggle">
    <input
      type="checkbox"
      checked={checked}
      onChange={event => onChange(event.currentTarget.checked)}
    />
    <span className="layered-toggle-track" aria-hidden="true"><span /></span>
    <span className="layered-toggle-label">{label}</span>
  </label>
);

export interface LayeredToolbarProps {
  readonly bpm: number;
  readonly k: number;
  readonly view: LayeredViewMode;
  readonly status: LayeredClockStatus;
  readonly ended: boolean;
  readonly melodyEnabled: boolean;
  readonly metronomeEnabled: boolean;
  readonly onPlayPause: () => void;
  readonly onStop: () => void;
  readonly onBpmChange: (value: number) => void;
  readonly onKChange: (value: number) => void;
  readonly onViewChange: (value: LayeredViewMode) => void;
  readonly onMelodyChange: (enabled: boolean) => void;
  readonly onMetronomeChange: (enabled: boolean) => void;
}

export const LayeredToolbar: React.FC<LayeredToolbarProps> = ({
  bpm,
  k,
  view,
  status,
  ended,
  melodyEnabled,
  metronomeEnabled,
  onPlayPause,
  onStop,
  onBpmChange,
  onKChange,
  onViewChange,
  onMelodyChange,
  onMetronomeChange,
}) => {
  const playing = status === 'playing';
  const playLabel = ended
    ? LAYERED_COPY.replay
    : playing
      ? LAYERED_COPY.pause
      : status === 'paused'
        ? LAYERED_COPY.resume
        : LAYERED_COPY.play;

  return (
    <section className="layered-toolbar" aria-label={LAYERED_COPY.toolbarAria}>
      <div className="layered-toolbar-group layered-transport" role="group" aria-label={LAYERED_COPY.transportAria}>
        <Button type="button" size="sm" onClick={onPlayPause}>
          {playing ? <Pause size={15} aria-hidden="true" /> : <Play size={15} aria-hidden="true" />}
          {playLabel}
        </Button>
        <Button variant="outline" size="sm" type="button" onClick={onStop}>
          <Square size={14} aria-hidden="true" />
          {LAYERED_COPY.stop}
        </Button>
        <span className="layered-space-hint"><kbd>空格</kbd> {LAYERED_COPY.spaceHint.replace('空格 ', '')}</span>
      </div>

      <div className="layered-toolbar-group">
        <label className="layered-slider">
          <span className="layered-slider-label">{LAYERED_COPY.bpm}</span>
          <input
            type="range"
            min={LAYERED_BPM_LIMIT.min}
            max={LAYERED_BPM_LIMIT.max}
            step={LAYERED_BPM_LIMIT.step}
            value={bpm}
            aria-label={`${LAYERED_COPY.bpm} 滑块`}
            onChange={event => onBpmChange(Number(event.currentTarget.value))}
          />
          <output>{bpm}</output>
        </label>
        <label className="layered-slider layered-slider--k">
          <span className="layered-slider-label">{LAYERED_COPY.k} <code>k</code></span>
          <input
            type="range"
            min={LAYERED_K_LIMIT.min}
            max={LAYERED_K_LIMIT.max}
            step={LAYERED_K_LIMIT.step}
            value={k}
            aria-label={`${LAYERED_COPY.k} k 滑块`}
            onChange={event => onKChange(Number(event.currentTarget.value))}
          />
          <output>{formatKValue(k)}</output>
        </label>
      </div>

      <div className="layered-toolbar-group layered-switches">
        <ToolbarToggle label={LAYERED_COPY.metronome} checked={metronomeEnabled} onChange={onMetronomeChange} />
        <ToolbarToggle label={LAYERED_COPY.melody} checked={melodyEnabled} onChange={onMelodyChange} />
      </div>

      <div className="layered-toolbar-group layered-view-modes" role="group" aria-label={LAYERED_COPY.view}>
        {LAYERED_VIEW_MODES.map(mode => (
          <Button
            key={mode.id}
            type="button"
            size="sm"
            variant={view === mode.id ? 'default' : 'outline'}
            aria-pressed={view === mode.id}
            onClick={() => onViewChange(mode.id)}
          >
            {mode.name}
          </Button>
        ))}
      </div>
    </section>
  );
};
