import { Button } from '../ui/shadcn';
import type { ReactNode } from 'react';
import {
  RECORDING_RESULT_HIDDEN_OPTIONS, RECORDING_RESULT_LAYOUT_SLIDERS, RESULT_CONFIG_COPY,
  type RecordingResultLayoutField,
} from './recordingResultConfig';
import type { RecordingResultDefaults } from './recordingResultDefaults';
import type { ResultHiddenParts } from './recordingResultPreference';

interface RecordingResultLayoutControlProps {
  readonly defaults: RecordingResultDefaults;
  readonly hidden: ResultHiddenParts;
  readonly disabled: boolean;
  readonly children?: ReactNode;
  readonly onChange: (patch: Partial<Pick<RecordingResultDefaults, RecordingResultLayoutField>>) => void;
  readonly onHiddenChange: (hidden: ResultHiddenParts) => void;
  readonly onReset: () => void;
}

export function RecordingResultLayoutControl({
  defaults, hidden, disabled, children, onChange, onHiddenChange, onReset,
}: RecordingResultLayoutControlProps) {
  return (
    <div className="practice-result-settings" id="practice-result-settings">
      {children}
      {RECORDING_RESULT_LAYOUT_SLIDERS.map(({ field, label, min, max, step }) => (
        <label className="practice-result-slider" key={field}>
          <span>{label}</span>
          <output>{defaults[field]}</output>
          <input
            type="range"
            min={min}
            max={max}
            step={step}
            value={defaults[field]}
            disabled={disabled}
            aria-label={label}
            onChange={event => onChange({ [field]: event.target.valueAsNumber })}
          />
        </label>
      ))}
      <fieldset className="practice-result-hidden" disabled={disabled}>
        <legend>{RESULT_CONFIG_COPY.hiddenLabel}</legend>
        <div className="practice-result-hidden-options">
          {RECORDING_RESULT_HIDDEN_OPTIONS.map(({ field, label }) => (
            <label className="practice-result-hidden-option" key={field}>
              <input
                type="checkbox"
                checked={hidden[field]}
                onChange={event => onHiddenChange({ ...hidden, [field]: event.target.checked })}
              />
              <span>{label}</span>
            </label>
          ))}
        </div>
      </fieldset>
      <div className="practice-result-settings-footer">
        <p className="practice-result-settings-hint">{RESULT_CONFIG_COPY.autoSaveHint}</p>
        <Button variant="unstyled" size={null} type="button" onClick={onReset} disabled={disabled}>{RESULT_CONFIG_COPY.resetLayout}</Button>
      </div>
    </div>
  );
}
