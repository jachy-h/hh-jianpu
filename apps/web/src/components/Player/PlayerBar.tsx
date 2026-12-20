import { Button } from '../ui/shadcn';
import React, { useState } from "react";
import { MagneticArcMenu } from '../MagneticArcMenu/MagneticArcMenu';
import RecordingControl, { type RecordingControlHandle } from './RecordingControl';
import MobilePlayerBar from './MobilePlayerBar';
import Modal from '../ui/Modal';
import Tooltip from '../ui/Tooltip';
import type { PlaybackStatus } from "@hh-jianpu/core";
import { PLAYBACK_INSTRUMENTS, DEFAULT_INSTRUMENT_ID } from '../../services/timbres';
import { useMediaQuery } from '../../hooks/useMediaQuery';
import { useIsMobile } from '../../hooks/useIsMobile';
import { getPlaybackArea } from '../../services/playbackFocus';
import type { SheetMode, TimeScoreAnnotations } from '../../services/playbackPreferences';
import { TimeAnnotationsControl } from './TimeAnnotationsControl';
import { STAFF_SHEET_COPY } from '../../features/staff-view/formal';

const DELAY_BEATS = [0, 4, 8, 16] as const;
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
const FONT_SIZES = [
  { label: "中杯", value: 18 },
  { label: "大杯", value: 24 },
  { label: "超大杯", value: 30 },
  { label: "演奏级", value: 36 },
] as const;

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
  layoutMode: 'natural' | 'aligned' | 'time';
  onLayoutModeChange: (mode: 'natural' | 'aligned' | 'time') => void;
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
  const [isPinned, setIsPinned] = useState(pinned);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const isDesktop = useMediaQuery('(min-width: 640px)');
  const isMobile = useIsMobile();
  const isCollapsed = collapsed && !isPinned;
  const instrumentLabel = isUsingFallbackInstrument
    ? '临时合成音'
    : PLAYBACK_INSTRUMENTS.find(instrument => instrument.id === instrumentId)?.label ?? '';
  const staffActive = (sheetMode === 'staff' || sheetMode === 'both') && staffCompatible;
  const settingsSummary = staffActive
    ? `${sheetMode === 'both' ? STAFF_SHEET_COPY.both : STAFF_SHEET_COPY.staff}·${STAFF_SHEET_COPY.time}`
    : LAYOUT_LABELS[layoutMode];

  if (isMobile) {
    return (
      <MobilePlayerBar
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

  const handlePlayClick = () => {
    if (isCollapsed) return;
    if (isMetronomeActive) {
      onPlay();
    } else if (status === "playing") {
      onPause();
    } else {
      onPlay();
    }
  };

  return (
    <div
      data-page-pet-floor
      className={`fixed inset-x-0 bottom-0 z-40 flex items-center justify-center border-t border-divider bg-control px-2 pt-1.5 transition-transform duration-300 ease-in-out sm:gap-2 sm:px-2 sm:pt-2 pb-[calc(0.375rem+env(safe-area-inset-bottom))] sm:pb-2 ${
        isCollapsed ? "translate-y-full" : "translate-y-0"
      }`}
    >
      {/* Pin 按钮 */}
      <Tooltip content={isPinned ? "取消固定" : "固定控制条"} placement="top">
        <Button variant="unstyled" size={null}
          onClick={() => setIsPinned(!isPinned)}
          aria-label={isPinned ? "取消固定控制条" : "固定控制条"}
          aria-pressed={isPinned}
          className={`absolute left-2 top-1/2 grid h-9 w-9 -translate-y-1/2 place-items-center rounded-lg transition-all duration-300 sm:left-3 ${
            isPinned ? "selected-control" : "secondary-control"
          }`}
        >
          <svg className="rotate-[-30deg]" width="20" height="20" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
            <path d="M16 12V4h1V2H7v2h1v8l-2 2v2h5.2v6h1.6v-6H18v-2l-2-2z" />
          </svg>
        </Button>
      </Tooltip>

      {/* 按钮区域右移，留出 pin 按钮空间 */}
      <div className="ml-8 flex min-w-0 flex-wrap items-center justify-center gap-1.5 sm:gap-4">
        <RecordingControl layoutMode={layoutMode} onLayoutModeChange={onLayoutModeChange} controlRef={recordingControlRef} />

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
            className={`relative flex h-10 w-10 shrink-0 items-center justify-center rounded-full shadow-sm ${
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

        {/* 桌面端常用播放设置；移动端收进右侧设置面板，避免底栏换行过高。 */}
        {isDesktop && <div className="flex flex-wrap items-center justify-center gap-4">
          <MagneticArcMenu
            className="player-arc"
            triggerAriaLabel={`音色：${instrumentLabel}`}
            trigger={<span>{`音色 · ${instrumentLabel}`}</span>}
            items={PLAYBACK_INSTRUMENTS.map(i => ({ id: i.id, label: i.label, icon: i.id === instrumentId ? '✓' : '♫', onClick: () => onInstrumentChange?.(i.id) }))}
          />
          <span role="status" className="sr-only">{isUsingFallbackInstrument ? '本次播放使用临时合成音' : ''}</span>
          <MagneticArcMenu
            className="player-arc"
            triggerAriaLabel={`预备拍：${playDelay ? `${playDelay} 拍` : '无'}`}
            trigger={<><span className="sm:hidden">延迟</span><span className="hidden sm:inline">{`延迟 · ${playDelay ? `${playDelay}拍` : '无'}`}</span></>}
            items={DELAY_BEATS.map(n => ({ id: String(n), label: n ? `${n}拍` : '无', icon: n === playDelay ? '✓' : '◷', onClick: () => onPlayDelayChange(n) }))}
          />
          <MagneticArcMenu
            className="player-arc"
            triggerAriaLabel={`字号：${FONT_SIZES.find(i => i.value === noteFontSize)?.label ?? ''}`}
            trigger={<><span className="sm:hidden">字号</span><span className="hidden sm:inline">{`文字 · ${FONT_SIZES.find(i => i.value === noteFontSize)?.label ?? ''}`}</span></>}
            items={FONT_SIZES.map(i => ({ id: String(i.value), label: i.label, icon: i.value === noteFontSize ? '✓' : '字', onClick: () => onNoteFontSizeChange(i.value) }))}
          />

          {voices?.map(voice => <Button variant="unstyled" size={null} key={voice.id} type="button"
            aria-pressed={!mutedVoices.includes(voice.id)}
            aria-label={`${voice.name}声部${mutedVoices.includes(voice.id) ? '已静音' : '发声中'}`}
            onClick={() => onVoiceMutedChange?.(voice.id, !mutedVoices.includes(voice.id))}
            className={`rounded border px-2 py-1 text-xs transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus ${mutedVoices.includes(voice.id) ? 'secondary-control' : 'selected-control'}`}>
            {voice.name} {mutedVoices.includes(voice.id) ? '静音' : '发声'}
          </Button>)}

          <Tooltip content="播放与排版设置" placement="top">
            <Button variant="outline" size={null} type="button" aria-label={`播放与排版设置：${settingsSummary}`} onClick={() => setSettingsOpen(true)}
              className="rounded-lg secondary-control px-3 py-2 text-xs font-semibold">
              {settingsSummary}
            </Button>
          </Tooltip>
        </div>}

        <Tooltip content={loopModeActive ? '退出循环练习' : '开启循环练习'} placement="top">
          <Button variant="unstyled" size={null} type="button" aria-pressed={loopModeActive} onClick={onToggleLoopMode}
            aria-label={loopModeActive ? '退出循环练习' : '开启循环练习'}
            className={`flex h-10 shrink-0 items-center justify-center gap-1 rounded-lg border px-2.5 text-xs font-semibold transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus sm:h-auto sm:px-3 sm:py-2 ${loopModeActive ? 'selected-control' : 'secondary-control'}`}>
            <svg aria-hidden="true" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M17 2l4 4-4 4" /><path d="M3 11V9a4 4 0 0 1 4-4h14" /><path d="M7 22l-4-4 4-4" /><path d="M21 13v2a4 4 0 0 1-4 4H3" />
            </svg>
            <span className="hidden sm:inline">循环</span>
          </Button>
        </Tooltip>

        {/* 移动端设置入口 */}
        {!isDesktop && <Tooltip content="播放与排版设置" placement="top">
          <Button variant="outline" size={null}
            type="button"
            onClick={() => setSettingsOpen(true)}
            aria-label={`播放与排版设置：${settingsSummary}`}
            className="grid h-10 w-10 shrink-0 place-items-center rounded-lg secondary-control"
          >
            <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
              <path d="M4 7h10M18 7h2M4 17h2M10 17h10" />
              <circle cx="16" cy="7" r="2" />
              <circle cx="8" cy="17" r="2" />
            </svg>
          </Button>
        </Tooltip>}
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

      <Modal open={settingsOpen} onClose={() => setSettingsOpen(false)} labelledBy="layout-settings-title" className="h-[calc(100dvh-2rem)] max-w-md sm:h-fit sm:max-w-2xl" returnFocus={getPlaybackArea}>
        <div className="flex shrink-0 items-start justify-between gap-4 border-b border-divider px-5 py-4 sm:px-6">
          <div>
            <h2 id="layout-settings-title" className="text-lg font-semibold">播放与排版设置</h2>
            <p className="mt-1 text-sm text-played">调整音色、准备拍和曲谱显示</p>
          </div>
          <Button variant="outline" size={null} type="button" aria-label="关闭设置" onClick={() => setSettingsOpen(false)} className="secondary-control rounded px-2 py-1">✕</Button>
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto px-5 py-4 sm:px-6 sm:py-5">
          <div className="space-y-5">
            <fieldset>
              <legend className="mb-2 text-sm font-semibold">{STAFF_SHEET_COPY.label}</legend>
              <div className="grid grid-cols-3 gap-2 sm:max-w-md">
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

            <fieldset>
              <legend className="mb-2 text-sm font-semibold">音色</legend>
              <div className="grid grid-cols-3 gap-2 sm:grid-cols-5">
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

            {/* 桌面端双栏：左侧音色/节奏细项，右侧排版；把原本一长列压成两段。 */}
            <div className="space-y-5 sm:grid sm:grid-cols-2 sm:gap-x-6 sm:gap-y-5 sm:space-y-0">
              <div className="space-y-5">
                <fieldset>
                  <legend className="mb-2 text-sm font-semibold">预备拍</legend>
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

                {!staffActive && (
                  <fieldset>
                    <legend className="mb-2 text-sm font-semibold">字号</legend>
                    <div className="grid grid-cols-4 gap-2">
                      {FONT_SIZES.map(size => (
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
                )}

                {voices?.length ? (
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
              </div>

              <div className="space-y-5">
                {!staffActive ? (
                  <>
                    <fieldset>
                      <legend className="mb-2 text-sm font-semibold">排版模式</legend>
                      <div className="grid gap-2">
                        {LAYOUT_OPTIONS.map(option =>
                          <label key={option.value} className={`flex cursor-pointer items-start gap-2.5 rounded-xl border px-3 py-1.5 ${layoutMode === option.value ? 'border-select-border bg-selection hover:bg-selection-hover' : 'border-control-border bg-control hover:bg-selection'}`}>
                            <input type="radio" name="layout-mode" value={option.value} checked={layoutMode === option.value} onChange={() => onLayoutModeChange(option.value)} className="mt-0.5 accent-link" />
                            <span className="min-w-0"><span className="block text-sm font-medium">{option.label}</span><span className="mt-0.5 block text-[11px] leading-4 text-played">{option.description}</span></span>
                          </label>)}
                      </div>
                    </fieldset>

                    {layoutMode === 'time' && sheetMode === 'jianpu' && (
                      <TimeAnnotationsControl value={timeAnnotations} onChange={onTimeAnnotationsChange} />
                    )}
                    <label className="flex cursor-pointer items-center justify-between gap-4 rounded-xl border border-divider px-3 py-2">
                      <span><span className="block text-sm font-medium">按源码换行</span><span className="mt-0.5 block text-xs text-played">保留谱文中指定的换行位置</span></span>
                      <input type="checkbox" checked={respectSourceLineBreaks} onChange={event => onRespectSourceLineBreaksChange(event.target.checked)} className="h-4 w-4 accent-link" />
                    </label>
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

                    <label className="flex cursor-pointer items-center justify-between gap-4 rounded-xl border border-divider px-3 py-2">
                      <span><span className="block text-sm font-medium">按源码换行</span><span className="mt-0.5 block text-xs text-played">保留谱文中指定的换行位置</span></span>
                      <input type="checkbox" checked={respectSourceLineBreaks} onChange={event => onRespectSourceLineBreaksChange(event.target.checked)} className="h-4 w-4 accent-link" />
                    </label>
                  </>
                )}
              </div>
            </div>
          </div>
        </div>
      </Modal>
    </div>
  );
};

export default PlayerBar;
