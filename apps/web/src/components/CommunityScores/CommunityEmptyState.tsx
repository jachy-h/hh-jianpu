import { CalendarDays, Music2 } from 'lucide-react';

interface CommunityEmptyStateProps {
  readonly message: string;
  readonly calendar?: boolean;
}

export default function CommunityEmptyState({ message, calendar = false }: CommunityEmptyStateProps) {
  const Icon = calendar ? CalendarDays : Music2;
  return (
    <div className="flex min-h-[122px] flex-col items-center justify-center gap-3 text-center text-sm text-secondary">
      <span className="flex size-11 items-center justify-center rounded-full bg-link-soft text-link">
        <Icon aria-hidden="true" size={22} strokeWidth={1.6} />
      </span>
      <p>{message}</p>
    </div>
  );
}
