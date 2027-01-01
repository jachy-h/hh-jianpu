import { RotateCcw } from 'lucide-react';
import { LAYOUT_OPTIONS } from '../../features/time-score/layoutOptions';
import { PRACTICE_CARD_PAGE_MARGIN_LIMITS, type PracticeCardLayout } from './practicePostcard';
import { Button } from '../ui/shadcn';

const sliders = [
  { key: 'noteSize', label: '音符字号', min: 16, max: 34, unit: ' px' },
  { key: 'columns', label: '每行最多', min: 1, max: 6, unit: ' 小节' },
  { key: 'staffGap', label: '谱行间距', min: 4, max: 36, unit: ' px' },
  { key: 'pageMargin', label: '页面边距', ...PRACTICE_CARD_PAGE_MARGIN_LIMITS, unit: ' px' },
] as const;

export function CardLayoutControls({ layout, change, reset }: {
  layout: PracticeCardLayout;
  change: (layout: PracticeCardLayout) => void;
  reset: () => void;
}) {
  return <div className="space-y-4">
    <fieldset>
      <div className="mb-2 flex items-center justify-between">
        <span className="text-sm font-semibold">排版模式</span>
        <Button variant="unstyled" size={null} type="button" className="flex items-center gap-1 text-xs text-secondary hover:text-link" onClick={reset}>
          <RotateCcw size={13} aria-hidden />恢复默认
        </Button>
      </div>
      <div role="group" aria-label="排版模式" className="grid grid-cols-3 rounded-lg bg-canvas p-1">
        {LAYOUT_OPTIONS.map(({ value, label }) => (
          <Button variant="unstyled" size={null} key={value} type="button" aria-pressed={layout.layoutMode === value}
            onClick={() => change({ ...layout, layoutMode: value })}
            className="min-h-9 rounded-md text-xs text-secondary aria-pressed:bg-paper aria-pressed:font-semibold aria-pressed:text-link aria-pressed:shadow-sm">
            {label}
          </Button>
        ))}
      </div>
      <p className="mt-2 text-xs leading-5 text-played">
        {layout.layoutMode === 'time' ? '按音符时值分配空间，密集处自动收紧。' :
          LAYOUT_OPTIONS.find(item => item.value === layout.layoutMode)?.description}
      </p>
    </fieldset>
    {sliders.map(({ key, label, min, max, unit }) => (
      <label key={key} className="block text-sm">
        <span className="flex items-center justify-between font-medium">{label}
          <span className="text-xs tabular-nums text-link">{layout[key]}{unit}</span>
        </span>
        <input className="mt-1 block h-5 w-full cursor-pointer accent-link" type="range" min={min} max={max}
          aria-label={label} aria-valuetext={layout[key] + unit} value={layout[key]}
          onChange={event => change({ ...layout, [key]: event.currentTarget.valueAsNumber })} />
      </label>
    ))}
    <div className="space-y-1 border-t border-divider pt-3">
      {([['respectSourceLineBreaks', '按源码换行'], ['showLyrics', '显示歌词'], ['showBackground', '显示背景']] as const).map(([key, label]) => (
        <Button variant="unstyled" size={null} key={key} type="button" role="switch" aria-checked={layout[key]}
          onClick={() => change({ ...layout, [key]: !layout[key] })}
          className="flex min-h-9 w-full items-center justify-between text-sm">
          {label}
          <span aria-hidden className={`flex h-5 w-9 items-center rounded-full p-0.5 ${layout[key] ? 'justify-end bg-brand' : 'bg-played'}`}>
            <span className="size-4 rounded-full bg-white" />
          </span>
        </Button>
      ))}
    </div>
  </div>;
}
