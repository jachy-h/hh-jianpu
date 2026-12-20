import React from 'react';
import { TIME_SCORE_ANNOTATION_LABELS } from '../../features/time-score/config';
import type { TimeScoreAnnotations } from '../../services/playbackPreferences';

interface TimeAnnotationsControlProps {
  readonly value: TimeScoreAnnotations;
  readonly onChange: (value: TimeScoreAnnotations) => void;
}

const ANNOTATIONS = ['solfege', 'rhythm'] as const;

export const TimeAnnotationsControl: React.FC<TimeAnnotationsControlProps> = ({ value, onChange }) => (
  <div className="grid grid-cols-2 gap-2">
    {ANNOTATIONS.map(key => (
      <label key={key} className="flex min-h-[var(--ui-height-control)] cursor-pointer items-center justify-between gap-2 rounded-xl border border-divider px-3 py-2 text-sm font-medium">
        {TIME_SCORE_ANNOTATION_LABELS[key]}
        <input type="checkbox" checked={value[key]}
          onChange={event => onChange({ ...value, [key]: event.currentTarget.checked })}
          className="h-4 w-4 shrink-0 accent-link" />
      </label>
    ))}
  </div>
);
