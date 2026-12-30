import ZenButton from './ZenButton';
import { DEFAULT_INSTRUMENT_ID } from '../../services/timbres';
import { PlaybackSettings, StartPlaybackButton } from './PlaybackSettings';
import { ScoreLayoutSettings } from './ScoreLayoutSettings';
import { ScoreSettingsControl } from './ScoreSettingsControl';
import { LoopPracticeControl } from './LoopPracticeControl';
import { Button } from '../ui/shadcn';
import React, { useState } from 'react';
import type { PlaybackStatus } from '@hh-jianpu/core';
import Modal from '../ui/Modal';
import Tooltip from '../ui/Tooltip';
import RecordingControl, { type RecordingControlHandle } from './RecordingControl';
import type { FollowMode, SheetMode, TimeScoreAnnotations } from '../../services/playbackPreferences';
import { useOrientationLock } from '../../hooks/useOrientationLock';
import { getPlaybackArea } from '../../services/playbackFocus';
import { LAYOUT_OPTIONS, type PlaybackLayoutMode } from '../../features/time-score/layoutOptions';
import { STAFF_SHEET_COPY } from '../../features/staff-view/formal';

const FOLLOW_MODES: Array<{ value: FollowMode; label: string; description: string }> = [
  { value: 'smooth', label: '平滑跟随', description: '当前行平滑滚动，适合大多数曲目' },
  { value: 'line', label: '整行翻页', description: '跨行时立即换行，减少持续滚动' },
  { value: 'manual', label: '手动', description: '不自动跟随，适合自己翻谱或双手演奏' },
];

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
  onPlay: () => void;
  onPause: () => void;
  onStop: () => void;
  onPlayDelayChange: (beats: number) => void;
  loopSelection?: { startMeasure: number; endMeasure: number | null } | null;
  loopModeActive?: boolean;
  onEnterZen: () => void;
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
  instrumentId = DEFAULT_INSTRUMENT_ID,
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
  onEnterZen,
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
  const [keyContainer, setKeyContainer] = useState<HTMLDivElement | null>(null);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const orientationLock = useOrientationLock();

  const isPlaying = status === 'playing';
  const staffActive = (sheetMode === 'staff' || sheetMode === 'both') && staffCompatible;
  const sheetSummary = staffActive
    ? sheetMode === 'both'
      ? `${STAFF_SHEET_COPY.both}·${STAFF_SHEET_COPY.time}`
      : `${STAFF_SHEET_COPY.staff}·${STAFF_SHEET_COPY.time}`
    : LAYOUT_OPTIONS.find(option => option.value === layoutMode)?.label;
  const displayBpm = Math.round(tempo * practiceSpeed);
  const progress = totalMeasures > 0 && currentMeasure > 0
    ? Math.min(100, (currentMeasure / totalMeasures) * 100)
    : 0;

  const handleStartPlay = () => {
    onPlay();
    setSettingsOpen(false);
  };

  const handlePlayClick = () => {
    if (isMetronomeActive) onPlay();
    else if (isPlaying) onPause();
    else if (status === 'paused') onPlay();
    else setSettingsOpen(true);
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

        <div className="mt-1 grid grid-cols-[minmax(0,1fr)_auto_auto] items-center gap-2">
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
            <RecordingControl keyContainer={keyContainer} layoutMode={layoutMode} onLayoutModeChange={onLayoutModeChange} controlRef={recordingControlRef} />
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
            {onToggleLoopMode && <LoopPracticeControl active={loopModeActive} onToggle={onToggleLoopMode} />}
            <ScoreSettingsControl mobile>
              <ScoreLayoutSettings mobile
                noteFontSize={noteFontSize}
                respectSourceLineBreaks={respectSourceLineBreaks}
                layoutMode={layoutMode}
                onLayoutModeChange={onLayoutModeChange}
                timeAnnotations={timeAnnotations}
                onTimeAnnotationsChange={onTimeAnnotationsChange}
                onRespectSourceLineBreaksChange={onRespectSourceLineBreaksChange}
                sheetMode={sheetMode}
                onSheetModeChange={onSheetModeChange}
                staffCompatible={staffCompatible}
                staffProblem={staffProblem}
                staffCompare={staffCompare}
                onStaffCompareChange={onStaffCompareChange}
                onNoteFontSizeChange={onNoteFontSizeChange}
                beforeLayout={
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
                }
                afterLayout={
                  orientationLock.supported && (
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
                  )
                }
              />
            </ScoreSettingsControl>
            <ZenButton mobile onClick={onEnterZen} />

          </div>
        </div>
      </div>

      <Modal
        open={settingsOpen}
        onClose={() => setSettingsOpen(false)}
        onConfirm={handleStartPlay}
        spaceConfirm
        labelledBy="mobile-transport-title"
        borderless
        className="!top-auto !bottom-0 !translate-y-0 max-w-none !m-0 !mt-auto !max-h-[88dvh] !w-full !rounded-b-none !rounded-t-2xl"
        returnFocus={getPlaybackArea}
      >
        {settingsOpen && (
          <PlaybackSettings
            titleId="mobile-transport-title"
            summary={[scoreTitle, scoreMeta || sheetSummary].filter(Boolean).join(' · ')}
            onClose={() => setSettingsOpen(false)}
            tempo={tempo} practiceSpeed={practiceSpeed}
            onTempoChange={onTempoChange} onPracticeSpeedChange={onPracticeSpeedChange}
            instrumentId={instrumentId} onInstrumentChange={onInstrumentChange}
            playDelay={playDelay} onPlayDelayChange={onPlayDelayChange}
            metronomeEnabled={metronomeEnabled} onMetronomeEnabledChange={onMetronomeEnabledChange}
            setKeyContainer={setKeyContainer}
            voices={voices?.length ? (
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
          />
        )}
        <div className="flex shrink-0 justify-end gap-2 border-t border-divider px-5 py-3">
          <Button type="button" variant="outline" onClick={() => setSettingsOpen(false)}>查看谱面</Button>
          <StartPlaybackButton onStart={handleStartPlay} />
        </div>
      </Modal>
    </div>
  );
};

export default MobilePlayerBar;
