import ZenButton from './ZenButton';
import { PlaybackSettings, StartPlaybackButton } from './PlaybackSettings';
import { ScoreLayoutSettings } from './ScoreLayoutSettings';
import { ScoreSettingsControl } from './ScoreSettingsControl';
import { LoopPracticeControl } from './LoopPracticeControl';
import { Button } from '../ui/shadcn';
import React, { useState } from "react";
import RecordingControl, { type RecordingControlHandle } from './RecordingControl';
import MobilePlayerBar from './MobilePlayerBar';
import Modal from '../ui/Modal';
import Tooltip from '../ui/Tooltip';
import type { PlaybackStatus } from "@hh-jianpu/core";
import { DEFAULT_INSTRUMENT_ID } from '../../services/timbres';
import { useIsMobile } from '../../hooks/useIsMobile';
import { getPlaybackArea } from '../../services/playbackFocus';
import type { SheetMode, TimeScoreAnnotations } from '../../services/playbackPreferences';
import type { PlaybackLayoutMode } from '../../features/time-score/layoutOptions';

interface PlayerBarProps {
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
  collapsed?: boolean;
  pinned?: boolean;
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
  /** 移动端播放条使用的当前小节与总小节数。 */
  currentMeasure?: number;
  totalMeasures?: number;
  tempo?: number;
  practiceSpeed?: number;
  onTempoChange?: (bpm: number) => void;
  onPracticeSpeedChange?: (speed: number) => void;
  metronomeEnabled?: boolean;
  onMetronomeEnabledChange?: (enabled: boolean) => void;
  followMode?: 'smooth' | 'line' | 'manual';
  onFollowModeChange?: (mode: 'smooth' | 'line' | 'manual') => void;
  scoreTitle?: string;
  scoreMeta?: string;
}

const optionButtonClass = (active: boolean) =>
  `rounded-xl border px-3 py-2 text-sm transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus ${
    active
      ? 'selected-control font-medium'
      : 'secondary-control'
  }`;

const PlayerBar: React.FC<PlayerBarProps> = ({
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
  collapsed = false,
  pinned = true,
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
  currentMeasure = 0,
  totalMeasures = 0,
  tempo = 120,
  practiceSpeed = 1,
  onTempoChange,
  onPracticeSpeedChange,
  metronomeEnabled = true,
  onMetronomeEnabledChange,
  followMode = 'smooth',
  onFollowModeChange,
  scoreTitle,
  scoreMeta,
}) => {
  const [keyContainer, setKeyContainer] = useState<HTMLDivElement | null>(null);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const isMobile = useIsMobile();
  const isCollapsed = collapsed && !pinned;

  const handleStartPlay = () => {
    onPlay();
    setSettingsOpen(false);
  };

  const handlePlayClick = () => {
    if (isCollapsed) return;
    if (isMetronomeActive) {
      onPlay();
    } else if (status === "playing") {
      onPause();
    } else if (status === "paused") {
      onPlay();
    } else {
      setSettingsOpen(true);
    }
  };


  if (isMobile) {
    return (
      <MobilePlayerBar
        onEnterZen={onEnterZen}
        playButtonRef={playButtonRef}
        recordingControlRef={recordingControlRef}
        status={status}
        voices={voices}
        mutedVoices={mutedVoices}
        onVoiceMutedChange={onVoiceMutedChange}
        isLoading={isLoading}
        instrumentProgress={instrumentProgress}
        isUsingFallbackInstrument={isUsingFallbackInstrument}
        instrumentId={instrumentId}
        onInstrumentChange={onInstrumentChange}
        playDelay={playDelay}
        isMetronomeActive={isMetronomeActive}
        countdownValue={countdownValue}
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
        onPlay={onPlay}
        onPause={onPause}
        onStop={onStop}
        onPlayDelayChange={onPlayDelayChange}
        loopSelection={loopSelection}
        loopModeActive={loopModeActive}
        onToggleLoopMode={onToggleLoopMode}
        onClearLoopSelection={onClearLoopSelection}
        currentMeasure={currentMeasure}
        totalMeasures={totalMeasures}
        tempo={tempo}
        practiceSpeed={practiceSpeed}
        onTempoChange={onTempoChange ?? (() => undefined)}
        onPracticeSpeedChange={onPracticeSpeedChange ?? (() => undefined)}
        metronomeEnabled={metronomeEnabled}
        onMetronomeEnabledChange={onMetronomeEnabledChange ?? (() => undefined)}
        followMode={followMode}
        onFollowModeChange={onFollowModeChange ?? (() => undefined)}
        scoreTitle={scoreTitle}
        scoreMeta={scoreMeta}
      />
    );
  }

  return (
    <div
      data-page-pet-floor
      className={`relative z-40 flex shrink-0 items-center justify-center border-t border-divider bg-control px-2 pt-1.5 transition-transform duration-[var(--hh-panel-duration)] motion-reduce:transition-none sm:gap-2 sm:px-2 sm:pt-2 pb-[calc(0.375rem+env(safe-area-inset-bottom))] sm:pb-2 ${
        isCollapsed ? "translate-y-full" : "translate-y-0"
      }`}
    >


      <div className="flex min-w-0 items-center justify-center gap-3 sm:gap-5">
        <RecordingControl keyContainer={keyContainer} layoutMode={layoutMode} onLayoutModeChange={onLayoutModeChange} controlRef={recordingControlRef} />

        <Tooltip content="停止" placement="top">
          <Button variant="outline" size={null}
            onClick={onStop}
            className="grid h-10 w-10 shrink-0 place-items-center rounded-lg secondary-control"
            aria-label="停止"
          >
            <svg width="18" height="18" viewBox="0 0 20 20" fill="currentColor" aria-hidden="true">
              <rect x="4" y="4" width="12" height="12" rx="2" />
            </svg>
          </Button>
        </Tooltip>

        <Tooltip
          content={instrumentProgress !== null ? `音色准备中 ${instrumentProgress}%` : isLoading ? "音色准备中" : isMetronomeActive ? "取消倒计时（空格）" : status === "playing" ? "暂停（空格）" : "播放（空格）"}
          placement="top"
          disabled={isLoading}
        >
          <Button variant="unstyled" size={null}
            ref={playButtonRef}
            disabled={isLoading}
            aria-busy={isLoading}
            onClick={handlePlayClick}
            className={`relative flex size-14 shrink-0 items-center justify-center rounded-full shadow-[var(--ui-shadow-panel)] ${
              isMetronomeActive
                ? "playback-button-countdown"
                : status === "playing"
                  ? "playback-button-active"
                  : "playback-button"
            }`}
            aria-label={isLoading ? "音色准备中" : isMetronomeActive ? "点击取消倒计时" : status === "playing" ? "暂停" : "播放"}
          >
            <span role="status" className="sr-only">{isLoading ? '音色准备中' : ''}</span>
            {instrumentProgress !== null && (
              <svg aria-hidden="true" className="pointer-events-none absolute inset-0 h-full w-full -rotate-90" viewBox="0 0 40 40">
                <circle cx="20" cy="20" r="17" fill="none" stroke="currentColor" strokeWidth="2" opacity="0.25" />
                <circle cx="20" cy="20" r="17" fill="none" stroke="currentColor" strokeWidth="2"
                  pathLength="100" strokeDasharray={`${instrumentProgress} 100`} />
              </svg>
            )}
            {isLoading && instrumentProgress !== null ? (
              <span className="text-[10px] tabular-nums">{instrumentProgress}%</span>
            ) : isLoading ? (
              <svg className="animate-spin" aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none">
                <circle cx="12" cy="12" r="9" stroke="currentColor" strokeWidth="3" opacity="0.25" />
                <path d="M12 3a9 9 0 0 1 9 9" stroke="currentColor" strokeWidth="3" strokeLinecap="round" />
              </svg>
            ) : isMetronomeActive && countdownValue > 0 ? (
              <span className="flex h-5 w-5 items-center justify-center text-sm font-bold">{countdownValue}</span>
            ) : status === "playing" ? (
              <svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                <rect x="6" y="5" width="4" height="14" rx="1" />
                <rect x="14" y="5" width="4" height="14" rx="1" />
              </svg>
            ) : (
              <svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                <polygon points="7,4 20,12 7,20" />
              </svg>
            )}
          </Button>
        </Tooltip>

        {onToggleLoopMode && <LoopPracticeControl active={loopModeActive} onToggle={onToggleLoopMode} />}
        <ScoreSettingsControl>
          <ScoreLayoutSettings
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
          />
        </ScoreSettingsControl>
        <ZenButton onClick={onEnterZen} />


      </div>

      {/* 循环段提示浮在底栏上方，不改变底栏高度。 */}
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
                <Button variant="unstyled" size={null} type="button" onClick={onClearLoopSelection} className="rounded border border-divider bg-error-soft px-2 py-1 font-semibold text-error hover:bg-error-soft focus-visible:outline focus-visible:outline-2 focus-visible:outline-error">清除循环</Button>
              </Tooltip>
            )}
          </div>
        </div>
      )}

      <Modal open={settingsOpen} onClose={() => setSettingsOpen(false)} onConfirm={handleStartPlay} spaceConfirm labelledBy="playback-settings-title" className="max-w-2xl" borderless returnFocus={getPlaybackArea}>
        {settingsOpen && (
          <PlaybackSettings
            titleId="playback-settings-title"
            onClose={() => setSettingsOpen(false)}
            tempo={tempo} practiceSpeed={practiceSpeed}
            onTempoChange={onTempoChange} onPracticeSpeedChange={onPracticeSpeedChange}
            instrumentId={instrumentId} onInstrumentChange={onInstrumentChange}
            playDelay={playDelay} onPlayDelayChange={onPlayDelayChange}
            metronomeEnabled={metronomeEnabled} onMetronomeEnabledChange={onMetronomeEnabledChange}
            setKeyContainer={setKeyContainer}
            voices={voices?.length ? (
                  <fieldset>
                    <legend className="mb-2 text-sm font-semibold">声部</legend>
                    <div className="grid grid-cols-3 gap-2">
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

export default PlayerBar;
