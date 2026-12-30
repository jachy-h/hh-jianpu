import type { ReactNode } from 'react';
import { SCORE_FONT_RANGE, type SheetMode, type TimeScoreAnnotations } from '../../services/playbackPreferences';
import { LAYOUT_OPTIONS, type PlaybackLayoutMode } from '../../features/time-score/layoutOptions';
import { STAFF_SHEET_COPY } from '../../features/staff-view/formal';
import { Button } from '../ui/shadcn';
import { TimeAnnotationsControl } from './TimeAnnotationsControl';

const FONT_SIZES = [
  { label: "中杯", value: 18 },
  { label: "大杯", value: 24 },
  { label: "超大杯", value: 30 },
  { label: "演奏级", value: 36 },
] as const;
const MOBILE_FONT_LABELS = ['小', '标准', '大', '演奏'] as const;

interface Props {
  noteFontSize: number;
  respectSourceLineBreaks: boolean;
  layoutMode: PlaybackLayoutMode;
  onLayoutModeChange: (mode: PlaybackLayoutMode) => void;
  timeAnnotations: TimeScoreAnnotations;
  onTimeAnnotationsChange: (value: TimeScoreAnnotations) => void;
  onRespectSourceLineBreaksChange: (value: boolean) => void;
  sheetMode: SheetMode;
  onSheetModeChange: (mode: SheetMode) => void;
  staffCompatible: boolean;
  staffProblem?: string;
  staffCompare: boolean;
  onStaffCompareChange: (value: boolean) => void;
  onNoteFontSizeChange: (size: number) => void;
  mobile?: boolean;
  beforeLayout?: ReactNode;
  afterLayout?: ReactNode;
}

const optionButtonClass = (active: boolean) =>
  `rounded-xl border px-3 py-2 text-sm transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus ${
    active
      ? 'selected-control font-medium'
      : 'secondary-control'
  }`;

export function ScoreLayoutSettings({
  noteFontSize,
  respectSourceLineBreaks,
  layoutMode,
  onLayoutModeChange,
  timeAnnotations,
  onTimeAnnotationsChange,
  onRespectSourceLineBreaksChange,
  sheetMode,
  onSheetModeChange,
  staffCompatible,
  staffProblem,
  staffCompare,
  onStaffCompareChange,
  onNoteFontSizeChange,
  mobile,
  beforeLayout,
  afterLayout,
}: Props) {
  const staffActive = (sheetMode === 'staff' || sheetMode === 'both') && staffCompatible;

  return (
    <div className="grid gap-5">
      {beforeLayout}
      {sheetMode === 'jianpu' && (
        <fieldset className="space-y-2">
          <legend className="text-sm font-medium">跟谱标注</legend>
          <TimeAnnotationsControl value={timeAnnotations} onChange={onTimeAnnotationsChange} />
          <p className="text-xs text-played">开启标注后自动使用时值排版。</p>
        </fieldset>
      )}
      <fieldset hidden>
        <legend className="mb-2 text-sm font-semibold">{STAFF_SHEET_COPY.label}</legend>
        <div className="grid grid-cols-3 gap-2">
          {(['jianpu', 'staff', 'both'] as const).map(mode => (
            <Button variant="unstyled" size={null}
              key={mode}
              type="button"
              aria-pressed={sheetMode === mode}
              onClick={() => onSheetModeChange(mode)}
              className={optionButtonClass(sheetMode === mode)}
            >
              {mode === 'jianpu' ? STAFF_SHEET_COPY.jianpu : mode === 'staff' ? STAFF_SHEET_COPY.staff : STAFF_SHEET_COPY.both}
            </Button>
          ))}
        </div>
        {sheetMode === 'jianpu' ? (
          <p className="mt-2 text-xs leading-5 text-played">{STAFF_SHEET_COPY.compatibleHint}</p>
        ) : !staffCompatible ? (
          <p className="mt-2 rounded-lg border border-divider bg-warning-soft px-3 py-2 text-xs leading-5 text-warning" role="status">
            {STAFF_SHEET_COPY.unsupportedPrefix}{staffProblem ?? STAFF_SHEET_COPY.parseErrorReason}
          </p>
        ) : sheetMode === 'both' ? (
          <p className="mt-2 text-xs leading-5 text-played">{STAFF_SHEET_COPY.combinedHint}</p>
        ) : (
          <p className="mt-2 text-xs leading-5 text-played">{STAFF_SHEET_COPY.verifyHint}</p>
        )}
      </fieldset>
      {!staffActive && (
        <fieldset>
          <legend className="mb-2 text-sm font-semibold">字号</legend>
          <div className="grid grid-cols-4 gap-2">
            {FONT_SIZES.map((size, index) => (
              <Button variant="unstyled" size={null}
                key={size.value}
                type="button"
                aria-pressed={noteFontSize === size.value}
                onClick={() => onNoteFontSizeChange(size.value)}
                className={optionButtonClass(noteFontSize === size.value)}
              >
                {mobile ? MOBILE_FONT_LABELS[index] : size.label}
              </Button>
            ))}
          </div>
          <label className="mt-3 flex items-center gap-3 text-sm">
            自定义
            <input type="range" {...SCORE_FONT_RANGE} value={noteFontSize}
              className="min-w-0 flex-1 accent-link" onChange={event => onNoteFontSizeChange(event.target.valueAsNumber)} />
            <span className="tabular-nums text-link">{noteFontSize} px</span>
          </label>
        </fieldset>
      )}
      {!staffActive ? (
        <>
          <fieldset>
            <legend className="mb-2 text-sm font-semibold">排版模式</legend>
            <div className="grid gap-2">
              {LAYOUT_OPTIONS.map(option =>
                <label key={option.value} className={`flex cursor-pointer items-center gap-2.5 rounded-xl border px-3 py-1.5 ${layoutMode === option.value ? 'border-select-border bg-selection hover:bg-selection-hover' : 'border-control-border bg-control hover:bg-selection'}`}>
                  <input type="radio" name="layout-mode" value={option.value} checked={layoutMode === option.value} onChange={() => onLayoutModeChange(option.value)} className="size-3.5 shrink-0 accent-link" />
                  <span className="min-w-0"><span className="block text-sm font-medium">{option.label}</span><span className="mt-0.5 block text-[11px] leading-4 text-played">{option.description}</span></span>
                </label>)}
            </div>
          </fieldset>
        </>
      ) : (
        <>
          <fieldset>
            <legend className="mb-2 text-sm font-semibold">
              {sheetMode === 'both' ? STAFF_SHEET_COPY.combinedLayoutLabel : STAFF_SHEET_COPY.staffLayoutLabel}
            </legend>
            <div className="grid grid-cols-2 gap-2">
              <Button variant="unstyled" size={null} type="button" disabled className={optionButtonClass(false)}>{STAFF_SHEET_COPY.natural}</Button>
              <Button variant="unstyled" size={null} type="button" aria-pressed="true" className={`${optionButtonClass(true)} cursor-default`}>{STAFF_SHEET_COPY.time}</Button>
            </div>
            <p className="mt-2 text-xs leading-5 text-played">
              {sheetMode === 'both' ? STAFF_SHEET_COPY.combinedLayoutLocked : STAFF_SHEET_COPY.staffLayoutLocked}
            </p>
          </fieldset>

          {sheetMode === 'staff' && (
            <label className="flex cursor-pointer items-center justify-between gap-4 rounded-xl border border-divider px-3 py-2">
              <span><span className="block text-sm font-medium">{STAFF_SHEET_COPY.compare}</span><span className="mt-0.5 block text-xs text-played">{STAFF_SHEET_COPY.compareDescription}</span></span>
              <input type="checkbox" checked={staffCompare} onChange={event => onStaffCompareChange(event.target.checked)} className="h-4 w-4 accent-link" />
            </label>
          )}
        </>
      )}
      <label className="flex cursor-pointer items-center justify-between gap-4 rounded-xl border border-divider px-3 py-2">
        <span><span className="block text-sm font-medium">按源码换行</span><span className="mt-0.5 block text-xs text-played">保留谱文中指定的换行位置</span></span>
        <input type="checkbox" checked={respectSourceLineBreaks} onChange={event => onRespectSourceLineBreaksChange(event.target.checked)} className="h-4 w-4 accent-link" />
      </label>
      {afterLayout}
    </div>
  );
}
