import React from 'react';
import { useEnhancement } from './RecordingOutput';

export function EnhancementSwitch() {
  const { enabled, change } = useEnhancement();
  return (
    <label className="inline-flex cursor-pointer items-center gap-1.5 whitespace-nowrap text-xs font-medium">
      <input type="checkbox" role="switch" checked={enabled} onChange={event => change(event.target.checked)}
        className="peer sr-only" />
      <span aria-hidden="true" className="flex h-5 w-9 items-center rounded-full bg-played p-0.5 peer-checked:justify-end peer-checked:bg-brand peer-focus-visible:ring-2">
        <span className="h-4 w-4 rounded-full bg-white shadow-sm" />
      </span>
      美化录音
    </label>
  );
}
