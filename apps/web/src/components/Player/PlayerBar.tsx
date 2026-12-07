import React, { useState } from "react";
import { MagneticArcMenu } from '../MagneticArcMenu/MagneticArcMenu';
import RecordingControl from './RecordingControl';
import Modal from '../ui/Modal';
import type { PlaybackStatus } from "@hh-jianpu/core";
import { PLAYBACK_INSTRUMENTS, DEFAULT_INSTRUMENT_ID } from '../../services/playbackInstruments';

const DELAY_BEATS = [0, 4, 8, 16] as const;
const LAYOUT_LABELS = {
  natural: '自然排版',
  aligned: '小节对齐',
  time: '时值排版',
} as const;
const FONT_SIZES = [
  { label: "中杯", value: 18 },
  { label: "大杯", value: 24 },
  { label: "超大杯", value: 30 },
] as const;

interface PlayerBarProps {
  playButtonRef?: React.RefObject<HTMLButtonElement>;
  status: PlaybackStatus;
  voices?: { id: 'upper' | 'lower'; name: string }[];
  mutedVoices?: ('upper' | 'lower')[];
  onVoiceMutedChange?: (id: 'upper' | 'lower', muted: boolean) => void;
  isLoading?: boolean;
  instrumentProgress?: number | null;
  instrumentId?: string;
  onInstrumentChange?: (id: string) => void;
  playDelay: number;
  isMetronomeActive?: boolean;
  countdownValue?: number;
  noteFontSize: number;
  respectSourceLineBreaks: boolean;
  layoutMode: 'natural' | 'aligned' | 'time';
  onLayoutModeChange: (mode: 'natural' | 'aligned' | 'time') => void;
  onRespectSourceLineBreaksChange: (value: boolean) => void;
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
}

const PlayerBar: React.FC<PlayerBarProps> = ({
  playButtonRef,
  status,
  voices,
  mutedVoices = [],
  onVoiceMutedChange,
  isLoading = false,
  instrumentProgress = null,
  instrumentId = DEFAULT_INSTRUMENT_ID,
  onInstrumentChange,
  playDelay,
  isMetronomeActive = false,
  countdownValue = 0,
  noteFontSize,
  respectSourceLineBreaks,
  layoutMode,
  onLayoutModeChange,
  onRespectSourceLineBreaksChange,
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
}) => {
  const [isPinned, setIsPinned] = useState(pinned);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const isCollapsed = collapsed && !isPinned;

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
      className={`fixed bottom-0 left-0 right-0 flex items-center justify-center gap-2 px-2 py-2 bg-white/80 backdrop-blur border-t border-barline transition-transform duration-300 ease-in-out ${
        isCollapsed ? "translate-y-full" : "translate-y-0"
      }`}
    >
      {/* Pin 按钮 - 左上角 */}
      <button
        onClick={() => setIsPinned(!isPinned)}
        className={`absolute left-3 p-1 rounded transition-all duration-300 ${
          isPinned ? "text-highlight rotate-[-30deg]" : "text-gray-400 hover:text-gray-600 rotate-[-30deg] hover:rotate-[-20deg]"
        }`}
        title={isPinned ? "取消固定" : "固定控制条"}
      >
        <svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor">
          <path d="M16 12V4h1V2H7v2h1v8l-2 2v2h5.2v6h1.6v-6H18v-2l-2-2z" />
        </svg>
      </button>

      {/* 按钮区域右移，留出pin按钮空间 */}
      <div className="ml-7 flex flex-wrap items-center justify-center gap-2 sm:gap-4">
        <RecordingControl layoutMode={layoutMode} onLayoutModeChange={onLayoutModeChange} />

        <button
          onClick={onStop}
          className="p-2 rounded-lg hover:bg-gray-100 text-ink"
          title="停止"
        >
          <svg width="18" height="18" viewBox="0 0 20 20" fill="currentColor">
            <rect x="4" y="4" width="12" height="12" rx="2" />
          </svg>
        </button>

        <button
          ref={playButtonRef}
          disabled={isLoading}
          aria-busy={isLoading}
          onClick={handlePlayClick}
          className={`relative grid h-10 w-10 shrink-0 place-items-center p-2.5 rounded-full text-white shadow-md ${
            isMetronomeActive ? "bg-amber-500 hover:bg-amber-600" : "bg-highlight hover:bg-blue-700"
          }`}
          title={instrumentProgress !== null ? `音色准备中 ${instrumentProgress}%` : isLoading ? "音色准备中" : isMetronomeActive ? "点击取消倒计时" : status === "playing" ? "暂停" : "播放"}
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
            <span className="w-5 h-5 flex items-center justify-center text-sm font-bold">{countdownValue}</span>
          ) : status === "playing" ? (
            <svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor">
              <rect x="6" y="5" width="4" height="14" rx="1" />
              <rect x="14" y="5" width="4" height="14" rx="1" />
            </svg>
          ) : (
            <svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor">
              <polygon points="7,4 20,12 7,20" />
            </svg>
          )}
        </button>

        <MagneticArcMenu className="player-arc" trigger={`音色 · ${PLAYBACK_INSTRUMENTS.find(i => i.id === instrumentId)?.label ?? ''}`} items={PLAYBACK_INSTRUMENTS.map(i => ({ id: i.id, label: i.label, icon: i.id === instrumentId ? '✓' : '♫', disabled: i.disabled, onClick: () => onInstrumentChange?.(i.id) }))} />
        <MagneticArcMenu className="player-arc" trigger={`延迟 · ${playDelay ? `${playDelay}拍` : '无'}`} items={DELAY_BEATS.map(n => ({ id: String(n), label: n ? `${n}拍` : '无', icon: n === playDelay ? '✓' : '◷', onClick: () => onPlayDelayChange(n) }))} />
        <MagneticArcMenu className="player-arc" trigger={`文字 · ${FONT_SIZES.find(i => i.value === noteFontSize)?.label ?? ''}`} items={FONT_SIZES.map(i => ({ id: String(i.value), label: i.label, icon: i.value === noteFontSize ? '✓' : '字', onClick: () => onNoteFontSizeChange(i.value) }))} />

        {voices?.map(voice => <button key={voice.id} type="button"
          aria-pressed={!mutedVoices.includes(voice.id)}
          aria-label={`${voice.name}声部${mutedVoices.includes(voice.id) ? '已静音' : '发声中'}`}
          onClick={() => onVoiceMutedChange?.(voice.id, !mutedVoices.includes(voice.id))}
          className={`rounded border px-2 py-1 text-xs ${mutedVoices.includes(voice.id) ? 'border-barline text-played' : 'border-blue-200 bg-blue-50 text-highlight'}`}>
          {voice.name} {mutedVoices.includes(voice.id) ? '静音' : '发声'}
        </button>)}
        <button type="button" title="排版设置" aria-label={`排版设置：${LAYOUT_LABELS[layoutMode]}`} onClick={() => setSettingsOpen(true)}
          className="rounded-lg border border-blue-200 bg-blue-50 px-3 py-2 text-xs font-semibold text-highlight transition-colors hover:border-blue-300 hover:bg-blue-100 focus-visible:outline focus-visible:outline-2 focus-visible:outline-highlight">
          {LAYOUT_LABELS[layoutMode]}
        </button>
        <Modal open={settingsOpen} onClose={() => setSettingsOpen(false)} labelledBy="layout-settings-title" className="max-w-md">
          <div className="flex shrink-0 items-start justify-between border-b border-barline px-6 py-5">
            <div><h2 id="layout-settings-title" className="text-lg font-semibold">排版设置</h2><p className="mt-1 text-sm text-played">调整曲谱的排列方式</p></div>
            <button type="button" aria-label="关闭设置" onClick={() => setSettingsOpen(false)} className="rounded px-2 py-1 text-played hover:bg-stone-100">✕</button>
          </div>
          <div className="min-h-0 flex-1 space-y-5 overflow-y-auto px-6 py-5">
            <fieldset><legend className="mb-3 text-sm font-semibold">排版模式</legend>
              <div className="grid gap-2">
                {([{ value: 'natural', label: '自然排版', description: '根据内容和节奏灵活分配空间' }, { value: 'aligned', label: '小节对齐', description: '各行对应小节和相同拍点对齐' }, { value: 'time', label: '时值排版', description: '音符间距与时值成比例' }] as const).map(option =>
                  <label key={option.value} className={`flex cursor-pointer items-start gap-3 rounded-xl border px-4 py-3 ${layoutMode === option.value ? 'border-blue-300 bg-blue-50' : 'border-barline hover:bg-stone-50'}`}>
                    <input type="radio" name="layout-mode" value={option.value} checked={layoutMode === option.value} onChange={() => onLayoutModeChange(option.value)} className="mt-1 accent-blue-600" />
                    <span><span className="block text-sm font-medium">{option.label}</span><span className="mt-1 block text-xs text-played">{option.description}</span></span>
                  </label>)}
              </div>
            </fieldset>
            <label className="flex cursor-pointer items-center justify-between gap-4 border-t border-barline pt-4"><span><span className="block text-sm font-medium">按源码换行</span><span className="mt-1 block text-xs text-played">保留谱文中指定的换行位置</span></span><input type="checkbox" checked={respectSourceLineBreaks} onChange={event => onRespectSourceLineBreaksChange(event.target.checked)} className="h-4 w-4 accent-blue-600" /></label>
          </div>
        </Modal>
        <button type="button" aria-pressed={loopModeActive} onClick={onToggleLoopMode}
          aria-label={loopModeActive ? '退出循环练习' : '开启循环练习'}
          title={loopModeActive ? '退出循环练习' : '开启循环练习'}
          className={`flex items-center gap-1 rounded-lg border px-3 py-2 text-xs font-semibold transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-highlight ${loopModeActive ? 'border-blue-300 bg-blue-50 text-highlight' : 'border-barline text-played hover:bg-stone-50'}`}>
          <svg aria-hidden="true" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <path d="M17 2l4 4-4 4" /><path d="M3 11V9a4 4 0 0 1 4-4h14" /><path d="M7 22l-4-4 4-4" /><path d="M21 13v2a4 4 0 0 1-4 4H3" />
          </svg>
          循环
        </button>
        {loopModeActive && (
          <div className="flex flex-wrap items-center gap-2 rounded-md border border-blue-200 bg-blue-50 px-2 py-1 text-xs font-semibold text-highlight" role="status">
            <span>
              {loopSelection
                ? loopSelection.endMeasure === null
                  ? `已选循环起点：第 ${loopSelection.startMeasure} 小节，请再点击终点小节`
                  : `已设置循环：第 ${loopSelection.startMeasure}–${loopSelection.endMeasure} 小节（按书写顺序）`
                : '点击小节设置循环段'}
            </span>
            {loopSelection && (
              <button type="button" onClick={onClearLoopSelection} className="rounded border border-red-200 bg-red-50 px-2 py-1 font-semibold text-error hover:bg-red-100 focus-visible:outline focus-visible:outline-2 focus-visible:outline-red-500" title="清除循环">清除循环</button>
            )}
          </div>
        )}
      </div>
    </div>
  );
};

export default PlayerBar;
