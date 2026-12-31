import { Button } from '../../components/ui/shadcn';
import { reviewSuggestion } from './settings';

interface ReviewItemButtonProps {
  index: number;
  reason: string;
  selected: boolean;
  onClick: () => void;
}

export function ReviewItemButton({ index, reason, selected, onClick }: ReviewItemButtonProps) {
  return (
    <Button
      variant="ghost"
      type="button"
      aria-pressed={selected}
      onClick={onClick}
      className="grid w-full grid-cols-[5em_minmax(0,1fr)] items-baseline justify-items-start gap-2 whitespace-normal text-left text-warning aria-pressed:bg-selection max-md:min-h-[var(--ui-height-touch)] max-md:grid-cols-[4em_minmax(0,1fr)]"
    >
      <span className="tabular-nums">第 {index + 1} 音</span>
      <span>
        <span className="block">{reason}</span>
        <span className="block text-xs leading-5">{reviewSuggestion(reason)}</span>
      </span>
    </Button>
  );
}
