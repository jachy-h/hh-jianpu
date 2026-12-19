import { ChevronLeft, ChevronRight } from 'lucide-react';
import { Button, Input } from '../../ui/shadcn';
import { useId, useState } from 'react';
import './PostcardMeasureControl.css';
import { formatPostcardRange, type PostcardScore } from './postcardScore';

interface PostcardMeasureControlProps {
  readonly start: number;
  readonly total: number;
  readonly excerpt: PostcardScore | null;
  readonly disabled: boolean;
  readonly onChange: (start: number) => void;
}

export function PostcardMeasureControl({ start, total, excerpt, disabled, onChange }: PostcardMeasureControlProps) {
  const inputId = useId();
  const [draft, setDraft] = useState<string | null>(null);
  const commitDraft = () => {
    if (draft !== null && /^[0-9]+$/.test(draft.trim())) {
      onChange(Math.min(total, Math.max(1, Number(draft))) - 1);
    }
    setDraft(null);
  };

  return (
    <div className="practice-result-measure">
      <label htmlFor={inputId}>起始小节</label>
      <div className="practice-result-measure-controls">
        <Button variant="outline" size="icon" type="button" aria-label="前移一小节" disabled={disabled || start === 0}
          onClick={() => onChange(start - 1)}><ChevronLeft size={16} aria-hidden /></Button>
        <Input id={inputId} inputMode="numeric" autoComplete="off"
          disabled={disabled} value={draft ?? String(start + 1)}
          onChange={event => setDraft(event.target.value)}
          onBlur={commitDraft}
          onKeyDown={event => {
            if (event.key !== 'Enter') return;
            event.preventDefault();
            commitDraft();
          }} />
        <Button variant="outline" size="icon" type="button" aria-label="后移一小节" disabled={disabled || start === total - 1}
          onClick={() => onChange(start + 1)}><ChevronRight size={16} aria-hidden /></Button>
      </div>
      <p className="practice-result-measure-range" aria-live="polite">
        {excerpt ? formatPostcardRange(excerpt) : `共 ${total} 小节`}
      </p>
    </div>
  );
}
