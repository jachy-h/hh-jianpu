import { cn } from './classNames';

interface ProgressProps {
  readonly 'aria-label': string;
  readonly value?: number;
  readonly valueText?: string;
  readonly className?: string;
}

/** value 为 0 到 100 的百分比，省略时表示进度未知。 */
export const Progress = ({ 'aria-label': label, value, valueText, className }: ProgressProps) => {
  const percent = value === undefined ? undefined : Math.min(100, Math.max(0, value));

  return (
    <div
      role="progressbar"
      aria-label={label}
      aria-valuenow={percent}
      aria-valuetext={valueText}
      className={cn('h-2 w-full overflow-hidden rounded-full bg-selection', className)}
    >
      <div
        aria-hidden="true"
        className={cn(
          'h-full rounded-full bg-link motion-safe:duration-[var(--hh-panel-duration)]',
          percent === undefined ? 'w-1/3 motion-safe:animate-pulse' : 'motion-safe:transition-[width]',
        )}
        style={percent === undefined ? undefined : { width: `${percent}%` }}
      />
    </div>
  );
};
