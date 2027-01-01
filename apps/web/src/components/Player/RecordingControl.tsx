import { OctaveControl } from '../InstrumentFollow/OctaveControl';
import { InstrumentPicker } from './InstrumentPicker';
import { isRecordingInstrument } from '../../services/recordingInstruments';
import { fitRecordingInput, instrumentSettings, readRecordingInput, recordingRange, saveRecordingInput } from '../../services/recordingInput';
import './recordingSetup.css';
import type { PlaybackLayoutMode } from '../../features/time-score/layoutOptions';
import Select from '../ui/Select';
import { Button } from '../ui/shadcn';
import React, { useEffect, useImperativeHandle, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useRecording } from './useRecording';
import RecordingResult from './RecordingResult';
import ButtonTip from '../ui/ButtonTip';
import Modal from '../ui/Modal';
import Tooltip from '../ui/Tooltip';
import { formatRecordingDuration } from '../../services/recording';
import { RECORDING_PITCH_LEGEND } from './recordingPitchLegendConfig';
import { RECORDING_TOO_SHORT_COPY } from '../../services/recordingScoreConfig';
import {
  KEY_OPTIONS,
  needsKeyChange,
  readEffectiveInstrumentKey,
  readLastInstrumentKey,
  readTodayKeyPromptSkip,
  saveInstrumentKeyChoice,
} from '../../services/recordingKeyPrompt';
import { useStore } from '../../store/useStore';
import { parse, type KeyName } from '@hh-jianpu/core';
import { trackProductFeature } from '../../services/productAnalytics';

const MicrophoneIcon: React.FC = () => (
  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
    <rect x="9" y="3" width="6" height="11" rx="3" />
    <path d="M5 11a7 7 0 0 0 14 0" />
    <path d="M12 18v3" />
  </svg>
);

const StopIcon: React.FC = () => (
  <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
    <rect x="6" y="6" width="12" height="12" rx="2" />
  </svg>
);

export interface RecordingControlHandle {
  start(): void;
}

interface RecordingControlProps {
  readonly keyContainer?: HTMLDivElement | null;
  readonly layoutMode: PlaybackLayoutMode;
  readonly onLayoutModeChange: (mode: PlaybackLayoutMode) => void;
  readonly controlRef?: React.Ref<RecordingControlHandle>;
}

interface KeyPromptState {
  /** record：录音前确认；switch：点击左侧调号按钮仅切换调号。 */
  readonly mode: 'record' | 'switch';
  readonly currentKey: KeyName;
  readonly scoreId: string | null;
}

/** 播放栏里的录音按钮：静音播放曲谱动画，同时录制麦克风；完成的片段在右侧练习记录面板试听/删除。 */
const RecordingControl: React.FC<RecordingControlProps> = ({ keyContainer, layoutMode, onLayoutModeChange, controlRef }) => {
  const {
    phase,
    clips,
    activeClipId,
    elapsedSec,
    lastResult,
    tooShortCompleteness,
    error,
    storagePromptOpen,
    needsDirectoryPermission,
    toggleRecording,
    selectStorageDirectory,
    authorizeDirectory,
    dismissStoragePrompt,
    dismissError,
    dismissResult,
    dismissTooShort,
  } = useRecording();
  const score = useStore(state => state.score);
  const currentScoreId = useStore(state => state.currentScoreId);
  const rootRef = useRef<HTMLDivElement>(null);
  const stackRef = useRef<HTMLDivElement>(null);

  // 点击录音控件以外的空白区域时收起其焦点，避免残留焦点环或提示。
  useEffect(() => {
    const handlePointerDown = (event: PointerEvent) => {
      const root = rootRef.current;
      const active = document.activeElement;
      if (!root || !(active instanceof HTMLElement) || !root.contains(active)) return;
      const target = event.target;
      if (target instanceof Element) {
        const interactive = target.closest('button, a, input, select, textarea, [role="button"], [tabindex]');
        if (interactive && root.contains(interactive)) return;
      }
      active.blur();
    };
    document.addEventListener('pointerdown', handlePointerDown, true);
    return () => document.removeEventListener('pointerdown', handlePointerDown, true);
  }, []);

  const isRecording = phase !== 'idle';
  const [layoutPromptOpen, setLayoutPromptOpen] = useState(false);
  const [keyPrompt, setKeyPrompt] = useState<KeyPromptState | null>(null);
  const [currentInstrumentKey, setCurrentInstrumentKey] = useState<KeyName>(() => readLastInstrumentKey() ?? 'C');
  const [draftInput, setDraftInput] = useState(readRecordingInput);
  const confirmedInput = useRef(draftInput);
  const [draftInstrumentKey, setDraftInstrumentKey] = useState<KeyName>('C');
  const [dontRemindToday, setDontRemindToday] = useState(false);
  const [recordingKey, setRecordingKey] = useState<KeyName | null>(null);
  const range = recordingRange(draftInput, draftInstrumentKey);
  const pendingRecordingKeyRef = useRef<KeyName | null>(null);
  const scoreKey = score?.metadata.key;

  function selectInstrument(id: string) {
    if (!isRecordingInstrument(id)) return;
    const { key, octave } = instrumentSettings(id);
    setDraftInstrumentKey(key);
    setDraftInput(fitRecordingInput({ ...draftInput, instrument: id, octave }, key));
  }

  function selectKey(key: KeyName, input = draftInput) {
    setDraftInstrumentKey(key);
    setDraftInput(fitRecordingInput(input, key));
  }

  function beginWithInput(key?: KeyName) {
    trackProductFeature('recording');
    toggleRecording(key, key ? fitRecordingInput(confirmedInput.current, key) : confirmedInput.current);
  }

  const startRecordingFlow = (key?: KeyName) => {
    pendingRecordingKeyRef.current = key ?? null;
    setRecordingKey(key ?? null);
    if (layoutMode !== 'time') {
      setLayoutPromptOpen(true);
      return;
    }
    beginWithInput(key);
  };

  // 录音结束后恢复原曲谱调号提示。
  useEffect(() => {
    if (phase === 'idle') setRecordingKey(null);
  }, [phase]);

  // 曲谱或当天跳过记录变化时，同步录音按钮左侧展示的乐器调号。
  useEffect(() => {
    if (phase !== 'idle') return;
    setCurrentInstrumentKey(readEffectiveInstrumentKey(scoreKey, currentScoreId));
  }, [currentScoreId, phase, scoreKey]);

  const handleRecordClick = () => {
    if (phase !== 'idle') {
      toggleRecording();
      return;
    }

    const store = useStore.getState();
    const parsed = parse(store.source);
    const currentScore = parsed.score;
    if (!currentScore) {
      startRecordingFlow();
      return;
    }

    const currentKey = currentScore.metadata.key;
    const skip = readTodayKeyPromptSkip(store.currentScoreId);
    // 曲谱调号没变时沿用当天的选择；只做临时改调，不写入曲库。
    if (skip && skip.scoreKey === currentKey) {
      setCurrentInstrumentKey(skip.instrumentKey);
      startRecordingFlow(skip.instrumentKey);
      return;
    }

    selectKey(readLastInstrumentKey() ?? currentKey, confirmedInput.current);
    setDontRemindToday(false);
    setKeyPrompt({ mode: 'record', currentKey, scoreId: store.currentScoreId });
  };

  const handleSwitchKeyClick = () => {
    if (phase !== 'idle') return;
    const store = useStore.getState();
    const currentScore = parse(store.source).score;
    if (!currentScore) return;
    const currentKey = currentScore.metadata.key;
    const skip = readTodayKeyPromptSkip(store.currentScoreId);
    selectKey(readEffectiveInstrumentKey(currentKey, store.currentScoreId), confirmedInput.current);
    setDontRemindToday(skip !== null && skip.scoreKey === currentKey);
    setKeyPrompt({ mode: 'switch', currentKey, scoreId: store.currentScoreId });
  };

  useImperativeHandle(controlRef, () => ({
    start() {
      if (phase === 'idle' && !keyPrompt && !layoutPromptOpen && !storagePromptOpen && tooShortCompleteness === null) {
        handleRecordClick();
      }
    },
  }));

  const confirmKeyPrompt = () => {
    if (!keyPrompt) return;
    const prompt = keyPrompt;
    window.dispatchEvent(new Event('follow:pause-input'));
    confirmedInput.current = draftInput;
    saveRecordingInput(draftInput, draftInstrumentKey);
    saveInstrumentKeyChoice(prompt.scoreId, prompt.currentKey, draftInstrumentKey, dontRemindToday);
    setCurrentInstrumentKey(draftInstrumentKey);
    setKeyPrompt(null);
    if (prompt.mode === 'record') startRecordingFlow(draftInstrumentKey);
  };

  const cancelKeyPrompt = () => {
    setKeyPrompt(null);
  };

  const confirmLayoutSwitch = () => {
    onLayoutModeChange('time');
    setLayoutPromptOpen(false);
    beginWithInput(pendingRecordingKeyRef.current ?? undefined);
  };

  const keepLayoutAndRecord = () => {
    setLayoutPromptOpen(false);
    beginWithInput(pendingRecordingKeyRef.current ?? undefined);
  };

  const statusText = phase === 'arming' ? '准备录音…' : phase === 'paused' ? '已暂停' : '录音中';
  const displayedInstrumentKey = recordingKey ?? currentInstrumentKey;
  const temporaryKeyLabel = recordingKey && score && needsKeyChange(score.metadata.key, recordingKey)
    ? ` · 按 ${recordingKey} 调`
    : '';

  return (
    <div ref={rootRef} className="relative">
      <div
        ref={stackRef}
        className="fixed bottom-[calc(5.5rem+env(safe-area-inset-bottom))] left-3 z-10 flex max-h-[55vh] w-60 max-w-[calc(100vw-2rem)] flex-col-reverse gap-1.5 overflow-y-auto sm:absolute sm:bottom-full sm:left-0 sm:mb-16 lg:mb-2"
      >
        {isRecording && (
          <div
            role="status"
            className="flex items-center gap-2 self-start rounded-full border border-divider bg-error-soft px-3 py-1 text-xs font-medium text-error shadow-md"
          >
            <span className={`h-2 w-2 rounded-full bg-danger ${phase === 'recording' ? 'animate-pulse' : ''}`} />
            <span>{statusText}{temporaryKeyLabel}</span>
            <span className="tabular-nums">{formatRecordingDuration(elapsedSec)}</span>
          </div>
        )}
        {needsDirectoryPermission && !isRecording && (
          <Button variant="unstyled" size={null}
            type="button"
            onClick={() => void authorizeDirectory()}
            className="self-start rounded-full border border-divider bg-warning-soft px-3 py-1 text-xs font-medium text-warning shadow-md hover:bg-warning-soft"
          >
            本地录音目录未授权 · 点击授权
          </Button>
        )}
        {(isRecording || activeClipId) && (
          <div className="flex flex-wrap gap-x-3 gap-y-0.5 rounded-md border border-divider bg-paper px-2 py-1 text-xs text-secondary">
            <span className="inline-flex items-center gap-1">
              <span aria-hidden="true" className="w-3 border-t-[3px] border-dashed border-success" />
              {RECORDING_PITCH_LEGEND.target}
            </span>
            <span className="inline-flex items-center gap-1">
              <svg aria-hidden="true" width="16" height="12" viewBox="0 0 16 12" className="shrink-0" fill="none">
                <path d="M1 7 L4 3 L9 4.5 L15 7 Z" className="fill-warning" fillOpacity="0.35" />
                <path d="M1 7 L4 3 L9 4.5 L15 7" className="stroke-warning" strokeWidth="1.2" strokeLinecap="round" strokeLinejoin="round" />
                <path d="M0 7 H16" className="stroke-success" strokeWidth="1.8" strokeDasharray="3 2.5" strokeLinecap="round" />
              </svg>
              {RECORDING_PITCH_LEGEND.actual}
            </span>
          </div>
        )}
        {error && (
          <div role="alert" className="flex items-start gap-2 rounded-xl border border-divider bg-error-soft px-3 py-1.5 text-xs text-error shadow-md">
            <span className="flex-1">{error}</span>
            <Button variant="unstyled" size={null} type="button" onClick={dismissError} aria-label="关闭提示" className="rounded px-1 hover:bg-error-soft">✕</Button>
          </div>
        )}
      </div>

      <div className="flex shrink-0 items-center gap-1.5">
        {keyContainer && createPortal(
        <Tooltip
          content={isRecording ? `本次按 ${displayedInstrumentKey} 调录音` : `当前乐器 ${displayedInstrumentKey} 调，点击切换`}
          placement="top"
        >
          <Button variant="outline" size={null}
            type="button"
            onClick={handleSwitchKeyClick}
            disabled={isRecording || !score}
            aria-label={`切换乐器调号，当前 ${displayedInstrumentKey} 调`}
            className="secondary-control grid h-10 min-w-[2.75rem] shrink-0 place-items-center rounded-lg px-1.5 text-xs font-semibold tabular-nums sm:px-2 sm:text-sm"
          >
            {displayedInstrumentKey} 调
          </Button>
        </Tooltip>, keyContainer)}
        <ButtonTip
          type="button"
          onClick={handleRecordClick}
          aria-pressed={isRecording}
          aria-label={isRecording ? '结束录音' : '录音'}
          tipContent={isRecording ? '结束录音' : '录音（回车）'}
          position="top"
          variant="nude"
          size="sm"
          className={`grid h-10 w-10 shrink-0 place-items-center rounded-lg !p-0 transition-colors ${
            isRecording ? 'bg-recording text-dark-base hover:bg-error-soft' : 'secondary-control'
          }`}
        >
          {isRecording ? <StopIcon /> : <MicrophoneIcon />}
        </ButtonTip>
      </div>

      <RecordingResult result={lastResult} clips={clips} onClose={dismissResult} />

      <Modal
        open={tooShortCompleteness !== null}
        variant="overlay"
        onClose={dismissTooShort}
        onConfirm={dismissTooShort}
        labelledBy="recording-too-short-title"
        describedBy="recording-too-short-desc"
        className="z-[70] bg-scrim/45"
      >
        <div className="w-[calc(100%-2rem)] max-w-sm rounded-lg border border-divider bg-paper p-5 text-ink shadow-lg">
          <h2 id="recording-too-short-title" className="text-base font-semibold">{RECORDING_TOO_SHORT_COPY.title}</h2>
          <div id="recording-too-short-desc" className="mt-2 space-y-1.5 text-sm leading-relaxed text-played">
            {tooShortCompleteness !== null && <p>{RECORDING_TOO_SHORT_COPY.body(tooShortCompleteness)}</p>}
            <p>{RECORDING_TOO_SHORT_COPY.detail}</p>
          </div>
          <div className="mt-5 flex justify-end">
            <Button variant="default" size={null}
              type="button"
              onClick={dismissTooShort}
              className="primary-action inline-flex items-center gap-2 rounded-lg px-4 py-2 text-sm font-semibold"
            >
              {RECORDING_TOO_SHORT_COPY.confirm}
              <span className="text-[10px] font-normal opacity-75">{RECORDING_TOO_SHORT_COPY.keyHint}</span>
            </Button>
          </div>
        </div>
      </Modal>

      <Modal
        open={keyPrompt !== null}
        onClose={cancelKeyPrompt}
        onConfirm={confirmKeyPrompt}
        labelledBy="recording-key-title"
        className="max-w-[520px]"
      >
        <div className="overflow-y-auto p-4 sm:p-6">
          <div className="flex items-center justify-between gap-3">
            <h2 id="recording-key-title" className="flex items-center gap-2 text-lg font-semibold">
              <MicrophoneIcon />录音设置
            </h2>
            <span className="text-sm text-played">曲谱调号<strong className="ml-2 text-ink">{keyPrompt?.currentKey} 调</strong></span>
          </div>
          <div className="mt-5 grid grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)] gap-3">
            <InstrumentPicker recording value={draftInput.instrument} change={selectInstrument} />
            <div>
              <label htmlFor="recording-instrument-key" className="block text-sm font-medium">乐器调号</label>
              <Select<KeyName>
                id="recording-instrument-key"
                value={draftInstrumentKey}
                onChange={key => selectKey(key)}
                options={KEY_OPTIONS.map(key => ({ value: key, label: key }))}
                className="mt-2 font-semibold"
              />
            </div>
          </div>

          {keyPrompt && needsKeyChange(keyPrompt.currentKey, draftInstrumentKey) && (
            <p role="status" className="mt-2 text-xs leading-relaxed text-played">
              按 {draftInstrumentKey} 调录音和评分，原曲谱保持不变。
            </p>
          )}
          {keyPrompt && <div className="recording-setup mt-4">
            <OctaveControl recording noiseSuppression={draftInput.noiseSuppression}
              key={draftInput.instrument + draftInstrumentKey + draftInput.noiseSuppression}
              instrument={draftInput.instrument} tone={draftInstrumentKey} offset={draftInput.octave}
              min={range.min} max={range.max} holeShift={range.shift}
              stop={() => useStore.getState().stop()}
              apply={octave => setDraftInput(current => ({ ...current, octave }))} />
          </div>}
          <label className="flex cursor-pointer items-center justify-between mt-5 gap-3 border-y border-divider py-4">
            <span className="text-sm font-medium">杂音过滤
              <span className="mt-1 block text-xs font-normal leading-relaxed text-played">
                减少环境噪声。若长音或尾音变弱，可关闭。
              </span>
            </span>
            <input type="checkbox" role="switch" aria-label="杂音过滤"
              checked={draftInput.noiseSuppression}
              onChange={event => setDraftInput({ ...draftInput, noiseSuppression: event.target.checked })}
              className="h-6 w-11 shrink-0 cursor-pointer appearance-none rounded-full bg-played p-1 before:block before:size-4 before:rounded-full before:bg-white checked:bg-[#295eff] checked:before:translate-x-5" />
          </label>
          <div className="mt-4 flex flex-wrap items-center justify-between gap-4">
            <div>
              <div className="flex items-center gap-2 text-sm">
                <input
                  id="recording-key-dont-remind"
                  type="checkbox"
                  checked={dontRemindToday}
                  onChange={event => setDontRemindToday(event.target.checked)}
                  disabled={!keyPrompt?.scoreId}
                  className="h-4 w-4 accent-focus disabled:cursor-not-allowed"
                />
                <label htmlFor="recording-key-dont-remind" className="cursor-pointer select-none">
                  本曲谱今天不再提示
                </label>
              </div>
              {!keyPrompt?.scoreId && (
                <p className="mt-1 text-xs text-played">保存曲谱后可用。</p>
              )}
            </div>
            <div className="ml-auto flex gap-2">
              <Button variant="outline" size={null}
                type="button"
                onClick={cancelKeyPrompt}
                className="secondary-control rounded-lg px-3 py-2 text-sm"
              >
                取消
              </Button>
              <Button variant="default" size={null}
                type="button"
                data-modal-autofocus
                onClick={confirmKeyPrompt}
                className="primary-action rounded-lg px-4 py-2 text-sm font-semibold"
              >
                {keyPrompt?.mode === 'switch'
                  ? '确定'
                  : keyPrompt && needsKeyChange(keyPrompt.currentKey, draftInstrumentKey)
                    ? `按 ${draftInstrumentKey} 调录音`
                    : '开始录音'}
              </Button>
          </div>
          </div>
        </div>
      </Modal>

      <Modal
        open={storagePromptOpen}
        onClose={dismissStoragePrompt}
        onConfirm={() => void selectStorageDirectory()}
        labelledBy="recording-storage-title"
        className="max-w-sm"
      >
        <div className="overflow-y-auto p-5">
          <h2 id="recording-storage-title" className="text-base font-semibold">选择录音存储位置</h2>
          <p className="mt-2 text-sm leading-relaxed text-played">
            录音会保存到所选文件夹的「录音」目录，曲谱会保存到同一文件夹的「曲谱」目录。
            旧版目录中直接放在根目录的曲谱仍可正常读取。
          </p>
          <div className="mt-5 flex justify-end gap-2">
            <Button variant="outline" size={null}
              type="button"
              onClick={dismissStoragePrompt}
              className="secondary-control rounded-lg px-3 py-2 text-sm"
            >
              取消
            </Button>
            <Button variant="default" size={null}
              type="button"
              data-modal-autofocus
              onClick={() => void selectStorageDirectory()}
              className="primary-action rounded-lg px-4 py-2 text-sm font-semibold"
            >
              选择文件夹
            </Button>
          </div>
        </div>
      </Modal>

      <Modal
        open={layoutPromptOpen}
        onClose={() => {
          setLayoutPromptOpen(false);
          pendingRecordingKeyRef.current = null;
          setRecordingKey(null);
        }}
        onConfirm={confirmLayoutSwitch}
        labelledBy="recording-layout-title"
        className="max-w-sm"
      >
        <div className="overflow-y-auto p-5">
          <h2 id="recording-layout-title" className="text-base font-semibold">建议使用「时值排版」录音</h2>
          <p className="mt-2 text-sm leading-relaxed text-played">
            时值排版的横向间距与实际时值成比例，录制结束后的音高色带会更容易和节奏对齐。是否立即切换？
          </p>
          <div className="mt-5 flex justify-end gap-2">
            <Button variant="outline" size={null}
              type="button"
              onClick={keepLayoutAndRecord}
              className="secondary-control rounded-lg px-3 py-2 text-sm"
            >
              保持当前排版
            </Button>
            <Button variant="default" size={null}
              type="button"
              data-modal-autofocus
              onClick={confirmLayoutSwitch}
              className="primary-action rounded-lg px-4 py-2 text-sm font-semibold"
            >
              切换并录音
            </Button>
          </div>
        </div>
      </Modal>
    </div>
  );
};

export default RecordingControl;
