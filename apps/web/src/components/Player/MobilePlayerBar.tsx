import { Button } from '../ui/shadcn';
import React, { useState } from 'react';
import type { PlaybackStatus } from '@hh-jianpu/core';
import { PLAYBACK_INSTRUMENTS } from '../../services/timbres';
import Modal from '../ui/Modal';
import Tooltip from '../ui/Tooltip';
import RecordingControl, { type RecordingControlHandle } from './RecordingControl';
import type { FollowMode, SheetMode, TimeScoreAnnotations } from '../../services/playbackPreferences';
import { useOrientationLock } from '../../hooks/useOrientationLock';
import { getPlaybackArea } from '../../services/playbackFocus';
import { TimeAnnotationsControl } from './TimeAnnotationsControl';
import { STAFF_SHEET_COPY } from '../../features/staff-view/formal';

const DELAY_BEATS = [0, 4, 8, 16] as const;
const PRACTICE_SPEEDS = [0.5, 0.75, 1, 1.25, 1.5] as const;
const MOBILE_FONT_SIZES = [
  { label: '小', value: 18 },
  { label: '标准', value: 24 },
  { label: '大', value: 30 },
  { label: '演奏', value: 36 },
] as const;
const LAYOUT_OPTIONS = [
  { value: 'natural', label: '自然排版', description: '根据内容和节奏灵活分配空间' },
  { value: 'aligned', label: '小节对齐', description: '各行对应小节和相同拍点对齐' },
  { value: 'time', label: '时值排版', description: '音符间距与时值成比例' },
] as const;
const LAYOUT_LABELS = {
  natural: '自然排版',
  aligned: '小节对齐',
  time: '时值排版',
} as const;
const FOLLOW_MODES: Array<{ value: FollowMode; label: string; description: string }> = [
  { value: 'smooth', label: '平滑跟随', description: '当前行平滑滚动，适合大多数曲目' },
  { value: 'line', label: '整行翻页', description: '跨行时立即换行，减少持续滚动' },
  { value: 'manual', label: '手动', description: '不自动跟随，适合自己翻谱或双手演奏' },
];

type LayoutMode = (typeof LAYOUT_OPTIONS)[number]['value'];

interface MobilePlayerBarProps {
  playButtonRef?: React.RefObject<HTMLButtonElement>;
  recordingControlRef?: React.Ref<RecordingControlHandle>;
  status: PlaybackStatus;
  voices?: { id: 'upper' | 'lower'; name: string }[];
  mutedVoices?: ('upper' | 'lower')[];
  onVoiceMutedChange?: (id: 'upper' | 'lower', muted: boolean) => void;
  isLoading?: boolean;
  instrumentProgress?: number | null;
  isUsingFallbackInstrument?: boolean;
  instrumentId?: string;
  onInstrumentChange?: (id: string) => void;
  playDelay: number;
  isMetronomeActive?: boolean;
  countdownValue?: number;
  noteFontSize: number;
  respectSourceLineBreaks: boolean;
  layoutMode: LayoutMode;
  onLayoutModeChange: (mode: LayoutMode) => void;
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
  onPlay: () => void;
  onPause: () => void;
  onStop: () => void;
  onPlayDelayChange: (beats: number) => void;
  loopSelection?: { startMeasure: number; endMeasure: number | null } | null;
  loopModeActive?: boolean;
  onToggleLoopMode?: () => void;
  onClearLoopSelection?: () => void;
  currentMeasure: number;
  totalMeasures: number;
  tempo: number;
  practiceSpeed: number;
  onTempoChange: (bpm: number) => void;
  onPracticeSpeedChange: (speed: number) => void;
  metronomeEnabled: boolean;
  onMetronomeEnabledChange: (enabled: boolean) => void;
  followMode: FollowMode;
  onFollowModeChange: (mode: FollowMode) => void;
  scoreTitle?: string;
  scoreMeta?: string;
}

const optionButtonClass = (active: boolean) =>
  `rounded-xl border px-3 py-2 text-sm transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus ${
    active
      ? 'selected-control font-medium'
      : 'secondary-control'
  }`;

const PlayIcon: React.FC = () => (
  <svg width="24" height="24" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
    <polygon points="8,5 20,12 8,19" />
  </svg>
);

const PauseIcon: React.FC = () => (
  <svg width="24" height="24" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
    <rect x="6" y="5" width="4" height="14" rx="1" />
    <rect x="14" y="5" width="4" height="14" rx="1" />
  </svg>
);

const StopIcon: React.FC = () => (
  <svg width="18" height="18" viewBox="0 0 20 20" fill="currentColor" aria-hidden="true">
    <rect x="4" y="4" width="12" height="12" rx="2" />
  </svg>
);

const ChevronUpIcon: React.FC = () => (
  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
    <path d="m6 15 6-6 6 6" />
  </svg>
);

const LoopIcon: React.FC = () => (
  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M17 2l4 4-4 4" />
    <path d="M3 11V9a4 4 0 0 1 4-4h14" />
    <path d="M7 22l-4-4 4-4" />
    <path d="M21 13v2a4 4 0 0 1-4 4H3" />
  </svg>
);

const MobilePlayerBar: React.FC<MobilePlayerBarProps> = ({
  playButtonRef,
  recordingControlRef,
  status,
  voices,
  mutedVoices = [],
  onVoiceMutedChange,
  isLoading = false,
  instrumentProgress = null,
  isUsingFallbackInstrument = false,
  instrumentId,
  onInstrumentChange,
  playDelay,
  isMetronomeActive = false,
  countdownValue = 0,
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
  onPlay,
  onPause,
  onStop,
  onPlayDelayChange,
  loopSelection = null,
  loopModeActive = false,
  onToggleLoopMode,
  onClearLoopSelection,
  currentMeasure,
  totalMeasures,
  tempo,
  practiceSpeed,
  onTempoChange,
  onPracticeSpeedChange,
  metronomeEnabled,
  onMetronomeEnabledChange,
  followMode,
  onFollowModeChange,
  scoreTitle,
  scoreMeta,
}) => {
  const [settingsOpen, setSettingsOpen] = useState(false);
  const orientationLock = useOrientationLock();

  const isPlaying = status === 'playing';
  const staffActive = (sheetMode === 'staff' || sheetMode === 'both') && staffCompatible;
  const sheetSummary = staffActive
    ? sheetMode === 'both'
      ? `${STAFF_SHEET_COPY.both}·${STAFF_SHEET_COPY.time}`
      : `${STAFF_SHEET_COPY.staff}·${STAFF_SHEET_COPY.time}`
    : LAYOUT_LABELS[layoutMode];
  const displayBpm = Math.round(tempo * practiceSpeed);
  const progress = totalMeasures > 0 && currentMeasure > 0
    ? Math.min(100, (currentMeasure / totalMeasures) * 100)
    : 0;

  const handlePlayClick = () => {
    if (isMetronomeActive) onPlay();
    else if (isPlaying) onPause();
    else onPlay();
  };

  const playLabel = isLoading
    ? '音色准备中'
    : isMetronomeActive
      ? '点击取消倒计时'
      : isPlaying
        ? '暂停'
        : '播放';

  return (
    <div
      data-page-pet-floor
      className="fixed inset-x-0 bottom-0 z-40 border-t border-divider bg-control pb-[calc(0.5rem+env(safe-area-inset-bottom))] pt-1.5 shadow-[0_-8px_24px_rgba(28,25,23,0.06)]"
    >
      {loopModeActive && (
        <div className="pointer-events-none absolute inset-x-0 bottom-full mb-2 flex justify-center px-3">
          <div className="pointer-events-auto flex max-w-full flex-wrap items-center justify-center gap-x-2 gap-y-1 rounded-2xl border border-select-border bg-selection px-3 py-1.5 text-[11px] font-semibold text-link shadow-sm" role="status">
            <span className="min-w-0 text-center">
              {loopSelection
                ? loopSelection.endMeasure === null
                  ? `已选循环起点：第 ${loopSelection.startMeasure} 小节，请再点击终点小节`
                  : `已设置循环：第 ${loopSelection.startMeasure}–${loopSelection.endMeasure} 小节（按书写顺序）`
                : '点击小节设置循环段'}
            </span>
            {loopSelection && (
              <Tooltip content="清除循环" placement="top">
                <Button variant="unstyled" size={null}
                  type="button"
                  onClick={onClearLoopSelection}
                  className="rounded border border-divider bg-error-soft px-2 py-1 font-semibold text-error hover:bg-error-soft focus-visible:outline focus-visible:outline-2 focus-visible:outline-error"
                >
                  清除循环
                </Button>
              </Tooltip>
            )}
          </div>
        </div>
      )}

      <div className="px-3">
        <div
          className="h-1.5 overflow-hidden rounded-full border border-divider bg-paper"
          role="progressbar"
          aria-label="播放进度"
          aria-valuemin={0}
          aria-valuemax={totalMeasures}
          aria-valuenow={Math.max(0, currentMeasure)}
        >
          <div
            className="h-full rounded-full bg-beat-active transition-[width] duration-300"
            style={{ width: `${progress}%` }}
          />
        </div>

        <div className="mt-1 grid grid-cols-[1fr_auto_1fr] items-center gap-2">
          <div className="min-w-0">
            <div className="font-mono text-xs tabular-nums text-ink">
              {totalMeasures > 0 ? `${Math.max(currentMeasure, 0)}/${totalMeasures}` : '—/—'}
            </div>
            <div className="truncate font-mono text-[10px] text-played">
              ♩={displayBpm}{practiceSpeed !== 1 ? ` · ${practiceSpeed}×` : ''}
            </div>
            <div role="status" className="text-[10px] text-played">
              {isUsingFallbackInstrument ? '临时合成音' : ''}
            </div>
          </div>

          <div className="flex items-center gap-1">
            <RecordingControl layoutMode={layoutMode} onLayoutModeChange={onLayoutModeChange} controlRef={recordingControlRef} />
            <Tooltip
              content={instrumentProgress !== null ? `音色准备中 ${instrumentProgress}%` : playLabel}
              placement="top"
              disabled={isLoading}
            >
              <Button variant="unstyled" size={null}
                ref={playButtonRef}
                type="button"
                disabled={isLoading}
                aria-busy={isLoading}
                onClick={handlePlayClick}
                className={`relative flex h-14 w-14 shrink-0 items-center justify-center rounded-full shadow-sm ${
                  isMetronomeActive
                    ? 'playback-button-countdown'
                    : isPlaying
                      ? 'playback-button-active'
                      : 'playback-button'
                }`}
                aria-label={playLabel}
              >
                <span role="status" className="sr-only">{isLoading ? '音色准备中' : ''}</span>
                {instrumentProgress !== null && (
                  <svg aria-hidden="true" className="pointer-events-none absolute inset-0 h-full w-full -rotate-90" viewBox="0 0 56 56">
                    <circle cx="28" cy="28" r="25" fill="none" stroke="currentColor" strokeWidth="2" opacity="0.25" />
                    <circle
                      cx="28"
                      cy="28"
                      r="25"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="2"
                      pathLength="100"
                      strokeDasharray={`${instrumentProgress} 100`}
                    />
                  </svg>
                )}
                {isLoading && instrumentProgress !== null ? (
                  <span className="text-xs tabular-nums">{instrumentProgress}%</span>
                ) : isLoading ? (
                  <svg className="animate-spin" aria-hidden="true" width="24" height="24" viewBox="0 0 24 24" fill="none">
                    <circle cx="12" cy="12" r="9" stroke="currentColor" strokeWidth="3" opacity="0.25" />
                    <path d="M12 3a9 9 0 0 1 9 9" stroke="currentColor" strokeWidth="3" strokeLinecap="round" />
                  </svg>
                ) : isMetronomeActive && countdownValue > 0 ? (
                  <span className="text-lg font-bold tabular-nums">{countdownValue}</span>
                ) : isPlaying ? (
                  <PauseIcon />
                ) : (
                  <PlayIcon />
                )}
              </Button>
            </Tooltip>
            <Tooltip content="停止" placement="top">
              <Button variant="outline" size={null}
                type="button"
                onClick={onStop}
                disabled={status === 'idle' && !isLoading && !isMetronomeActive}
                className="grid h-10 w-10 shrink-0 place-items-center rounded-lg secondary-control disabled:cursor-not-allowed disabled:opacity-40"
                aria-label="停止"
              >
                <StopIcon />
              </Button>
            </Tooltip>
          </div>

          <div className="flex shrink-0 items-center justify-self-end gap-1">
            {onToggleLoopMode && (
              <Tooltip content={loopModeActive ? '退出循环练习' : '开启循环练习'} placement="top">
                <Button variant="unstyled" size={null}
                  type="button"
                  onClick={onToggleLoopMode}
                  aria-pressed={loopModeActive}
                  aria-label={loopModeActive ? '退出循环练习' : '开启循环练习'}
                  className={`grid h-10 w-10 shrink-0 place-items-center rounded-xl border transition-colors ${
                    loopModeActive
                      ? 'selected-control'
                      : 'secondary-control'
                  }`}
                >
                  <LoopIcon />
                </Button>
              </Tooltip>
            )}
            <Tooltip content="展开演奏控制" placement="top">
              <Button variant="outline" size={null}
                type="button"
                onClick={() => setSettingsOpen(true)}
                className="grid h-11 w-11 shrink-0 place-items-center rounded-xl secondary-control"
                aria-label="展开演奏控制"
              >
                <ChevronUpIcon />
              </Button>
            </Tooltip>
          </div>
        </div>
      </div>

      <Modal
        open={settingsOpen}
        onClose={() => setSettingsOpen(false)}
        labelledBy="mobile-transport-title"
        className="max-w-none !m-0 !mt-auto !max-h-[88dvh] !w-full !rounded-b-none !rounded-t-2xl"
        returnFocus={getPlaybackArea}
      >
        <div className="flex shrink-0 items-start justify-between gap-3 border-b border-divider px-5 pb-3 pt-2">
          <div className="min-w-0">
            <div className="mx-auto mb-2 h-1 w-10 rounded-full bg-divider" aria-hidden="true" />
            <h2 id="mobile-transport-title" className="truncate text-lg font-semibold">
              {scoreTitle || '演奏控制'}
            </h2>
            <p className="mt-1 truncate font-mono text-xs text-played">
              {scoreMeta || sheetSummary}
              {` · ${currentMeasure || 0}/${totalMeasures || 0} 小节`}
            </p>
          </div>
          <Button variant="outline" size={null}
            type="button"
            aria-label="关闭演奏控制"
            onClick={() => setSettingsOpen(false)}
            className="secondary-control rounded px-2 py-1"
          >
            ✕
          </Button>
        </div>

        <div className="min-h-0 flex-1 space-y-5 overflow-y-auto px-5 pb-[calc(1rem+env(safe-area-inset-bottom))] pt-4">
          <fieldset>
            <legend className="mb-3 text-sm font-semibold">{STAFF_SHEET_COPY.label}</legend>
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
              <p className="mt-2 rounded-xl border border-divider bg-warning-soft px-4 py-3 text-xs leading-5 text-warning" role="status">
                {STAFF_SHEET_COPY.unsupportedPrefix}{staffProblem ?? STAFF_SHEET_COPY.parseErrorReason}
              </p>
            ) : sheetMode === 'both' ? (
              <p className="mt-2 text-xs leading-5 text-played">{STAFF_SHEET_COPY.combinedHint}</p>
            ) : (
              <p className="mt-2 text-xs leading-5 text-played">{STAFF_SHEET_COPY.verifyHint}</p>
            )}
          </fieldset>

          <fieldset>
            <legend className="mb-3 text-sm font-semibold">跟谱方式</legend>
            <div className="grid grid-cols-3 gap-2">
              {FOLLOW_MODES.map(mode => (
                <Button variant="unstyled" size={null}
                  key={mode.value}
                  type="button"
                  aria-pressed={followMode === mode.value}
                  onClick={() => onFollowModeChange(mode.value)}
                  className={optionButtonClass(followMode === mode.value)}
                >
                  {mode.label}
                </Button>
              ))}
            </div>
            <p className="mt-2 text-xs leading-5 text-played">
              {FOLLOW_MODES.find(mode => mode.value === followMode)?.description}
            </p>
          </fieldset>

          <fieldset>
            <legend className="mb-3 text-sm font-semibold">节拍器</legend>
            <label className="flex cursor-pointer items-center justify-between gap-4 rounded-xl border border-divider px-4 py-3">
              <span>
                <span className="block text-sm font-medium">播放时节拍器</span>
                <span className="mt-1 block text-xs text-played">与音符同时发声，练习时保持速度</span>
              </span>
              <input
                type="checkbox"
                checked={metronomeEnabled}
                onChange={event => onMetronomeEnabledChange(event.target.checked)}
                className="h-4 w-4 accent-link"
              />
            </label>
            <div className="mt-3 flex items-center gap-3 rounded-xl border border-divider px-4 py-3">
              <span className="text-sm font-medium">速度</span>
              <input
                type="range"
                min={40}
                max={240}
                value={tempo}
                onChange={event => onTempoChange(parseInt(event.target.value, 10))}
                className="min-w-0 flex-1 accent-link"
                aria-label="曲谱速度"
              />
              <span className="w-10 text-right font-mono text-sm tabular-nums text-ink">{tempo}</span>
            </div>
            <div className="mt-3 flex flex-wrap items-center gap-2">
              <span className="text-xs text-played">练习倍速</span>
              {PRACTICE_SPEEDS.map(speed => (
                <Button variant="unstyled" size={null}
                  key={speed}
                  type="button"
                  aria-pressed={practiceSpeed === speed}
                  onClick={() => onPracticeSpeedChange(speed)}
                  className={optionButtonClass(practiceSpeed === speed)}
                >
                  {speed}×
                </Button>
              ))}
            </div>
          </fieldset>

          <fieldset>
            <legend className="mb-3 text-sm font-semibold">音色</legend>
            <div className="grid grid-cols-2 gap-2">
              {PLAYBACK_INSTRUMENTS.map(instrument => (
                <Button variant="unstyled" size={null}
                  key={instrument.id}
                  type="button"
                  aria-pressed={instrumentId === instrument.id}
                  onClick={() => onInstrumentChange?.(instrument.id)}
                  className={optionButtonClass(instrumentId === instrument.id)}
                >
                  {instrument.label}
                </Button>
              ))}
            </div>
          </fieldset>

          <fieldset>
            <legend className="mb-3 text-sm font-semibold">预备拍</legend>
            <div className="grid grid-cols-4 gap-2">
              {DELAY_BEATS.map(beats => (
                <Button variant="unstyled" size={null}
                  key={beats}
                  type="button"
                  aria-pressed={playDelay === beats}
                  onClick={() => onPlayDelayChange(beats)}
                  className={optionButtonClass(playDelay === beats)}
                >
                  {beats ? `${beats}拍` : '无'}
                </Button>
              ))}
            </div>
          </fieldset>

          {!staffActive ? (
            <>
              <fieldset>
                <legend className="mb-3 text-sm font-semibold">字号</legend>
                <div className="grid grid-cols-4 gap-2">
                  {MOBILE_FONT_SIZES.map(size => (
                    <Button variant="unstyled" size={null}
                      key={size.value}
                      type="button"
                      aria-pressed={noteFontSize === size.value}
                      onClick={() => onNoteFontSizeChange(size.value)}
                      className={optionButtonClass(noteFontSize === size.value)}
                    >
                      {size.label}
                    </Button>
                  ))}
                </div>
              </fieldset>

              <fieldset>
                <legend className="mb-3 text-sm font-semibold">排版模式</legend>
                <div className="grid gap-2">
                  {LAYOUT_OPTIONS.map(option => (
                    <label
                      key={option.value}
                      className={`flex cursor-pointer items-start gap-3 rounded-xl border px-4 py-3 ${
                        layoutMode === option.value ? 'border-select-border bg-selection hover:bg-selection-hover' : 'border-control-border bg-control hover:bg-selection'
                      }`}
                    >
                      <input
                        type="radio"
                        name="mobile-layout-mode"
                        value={option.value}
                        checked={layoutMode === option.value}
                        onChange={() => onLayoutModeChange(option.value)}
                        className="mt-1 accent-link"
                      />
                      <span>
                        <span className="block text-sm font-medium">{option.label}</span>
                        <span className="mt-1 block text-xs text-played">{option.description}</span>
                      </span>
                    </label>
                  ))}
                </div>
              </fieldset>

              {layoutMode === 'time' && sheetMode === 'jianpu' && (
                <TimeAnnotationsControl value={timeAnnotations} onChange={onTimeAnnotationsChange} />
              )}
              <label className="flex cursor-pointer items-center justify-between gap-4 border-t border-divider pt-4">
                <span>
                  <span className="block text-sm font-medium">按源码换行</span>
                  <span className="mt-1 block text-xs text-played">保留谱文中指定的换行位置</span>
                </span>
                <input
                  type="checkbox"
                  checked={respectSourceLineBreaks}
                  onChange={event => onRespectSourceLineBreaksChange(event.target.checked)}
                  className="h-4 w-4 accent-link"
                />
              </label>
            </>
          ) : (
            <>
              <fieldset>
                <legend className="mb-3 text-sm font-semibold">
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
                <label className="flex cursor-pointer items-center justify-between gap-4 border-t border-divider pt-4">
                  <span>
                    <span className="block text-sm font-medium">{STAFF_SHEET_COPY.compare}</span>
                    <span className="mt-1 block text-xs text-played">{STAFF_SHEET_COPY.compareDescription}</span>
                  </span>
                  <input
                    type="checkbox"
                    checked={staffCompare}
                    onChange={event => onStaffCompareChange(event.target.checked)}
                    className="h-4 w-4 accent-link"
                  />
                </label>
              )}
              <label className="flex cursor-pointer items-center justify-between gap-4 border-t border-divider pt-4">
                <span>
                  <span className="block text-sm font-medium">按源码换行</span>
                  <span className="mt-1 block text-xs text-played">保留谱文中指定的换行位置</span>
                </span>
                <input
                  type="checkbox"
                  checked={respectSourceLineBreaks}
                  onChange={event => onRespectSourceLineBreaksChange(event.target.checked)}
                  className="h-4 w-4 accent-link"
                />
              </label>
            </>
          )}

          {voices?.length ? (
            <fieldset className="border-t border-divider pt-4">
              <legend className="mb-3 text-sm font-semibold">声部</legend>
              <div className="grid grid-cols-2 gap-2">
                {voices.map(voice => {
                  const muted = mutedVoices.includes(voice.id);
                  return (
                    <Button variant="unstyled" size={null}
                      key={voice.id}
                      type="button"
                      aria-pressed={!muted}
                      onClick={() => onVoiceMutedChange?.(voice.id, !muted)}
                      className={optionButtonClass(!muted)}
                    >
                      {voice.name} · {muted ? '静音' : '发声'}
                    </Button>
                  );
                })}
              </div>
            </fieldset>
          ) : null}

          {orientationLock.supported && (
            <fieldset className="border-t border-divider pt-4">
              <legend className="mb-3 text-sm font-semibold">横屏</legend>
              <Button variant="outline" size={null}
                type="button"
                onClick={() => void orientationLock.lockLandscape()}
                className="rounded-xl secondary-control px-4 py-2.5 text-sm font-medium"
              >
                锁定横屏
              </Button>
              <p className="mt-2 text-xs leading-5 text-played">
                横屏会显示更多谱行；部分浏览器需要全屏后才允许锁定。
              </p>
              {orientationLock.message && (
                <p role="status" className="mt-1 text-xs text-link">{orientationLock.message}</p>
              )}
            </fieldset>
          )}

        </div>
      </Modal>
    </div>
  );
};

export default MobilePlayerBar;
