/**
 * 听音识谱弹窗：在当前编辑页内选择音频 / 录音并生成简谱初稿。
 */

import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AudioLines,
  FileMusic,
  LoaderCircle,
  Mic,
  ShieldCheck,
  SlidersHorizontal,
  Square,
  TriangleAlert,
  Upload,
  X,
} from 'lucide-react';
import { parse, type KeyName } from '@hh-jianpu/core';
import { useShallow } from 'zustand/react/shallow';
import { useStore } from '../../store/useStore';
import { AccordionPanel } from '../ui/Accordion';
import Modal from '../ui/Modal';
import { Progress } from '../ui/Progress';
import Select from '../ui/Select';
import { Badge, Button, Input, Textarea } from '../ui/shadcn';
import { createClipAnalyzer, decodeClip, readMidi } from '../../features/melody-lab/audio';
import { makeDraft } from '../../features/melody-lab/editorAdapter';
import {
  reconcileDraftReview,
  reviewFromDraft,
  type DraftReview,
} from '../../features/melody-lab/draftReview';
import { RecognitionSettingsFields, type RecognitionOptions } from '../../features/melody-lab/RecognitionSettingsFields';
import {
  AUDIO_LIMIT_HINT,
  formatRecognitionTime,
  MAX_AUDIO_DURATION_SECONDS,
  MAX_AUDIO_FILE_BYTES,
  MAX_AUDIO_FILE_MB,
} from '../../features/melody-lab/limits';
import { METERS, MODES } from '../../features/melody-lab/settings';
import {
  estimateKey,
  KEYS,
  SAMPLE_RATE,
  selectMelody,
  type BeatGrid,
  type Mode,
  type Transcription,
} from '../../features/melody-lab/transcription';
import { useRecorder } from '../../features/melody-lab/useRecorder';

interface AudioImportModalProps {
  readonly isOpen: boolean;
  readonly onClose: () => void;
  /** 应用识别结果后把待校验项交给当前编辑页；仅在替换内容时传入。 */
  readonly onApplied?: (review?: DraftReview) => void;
}

type GridStep = 120 | 160 | 240;

function formatTime(seconds: number) {
  const tenths = Math.round(seconds * 10);
  return Math.floor(tenths / 600) + ':' + ((tenths % 600) / 10).toFixed(1).padStart(4, '0');
}

export const AudioImportModal: React.FC<AudioImportModalProps> = ({ isOpen, onClose, onApplied }) => {
  const applyImportedSource = useStore(useShallow((state) => state.applyImportedSource));
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [audioUrl, setAudioUrl] = useState('');
  const [dragActive, setDragActive] = useState(false);
  const [selectionError, setSelectionError] = useState<string | null>(null);
  const [error, setError] = useState('');
  const [stage, setStage] = useState('');
  const [progress, setProgress] = useState<number | undefined>();
  const [result, setResult] = useState<Transcription>();
  const [midi, setMidi] = useState<Awaited<ReturnType<typeof readMidi>>>();
  const [track, setTrack] = useState('0');
  const [mode, setMode] = useState<Mode>('voice');
  const [fast, setFast] = useState(false);
  const [isolate, setIsolate] = useState(false);
  const [separator, setSeparator] = useState<File>();
  const [meter, setMeter] = useState<NonNullable<BeatGrid['meter']>>('4/4');
  const [step, setStep] = useState<GridStep>(120);
  const [bpm, setBpm] = useState('');
  const [beat, setBeat] = useState<number>();
  const [key, setKey] = useState<KeyName>();
  const [title, setTitle] = useState('');
  const [duration, setDuration] = useState(0);
  const [recognitionMs, setRecognitionMs] = useState<number | null>(null);
  const [sourceOverride, setSourceOverride] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const job = useRef<AbortController | null>(null);
  const jobId = useRef(0);
  const [analyzer] = useState(createClipAnalyzer);
  const recorderRef = useRef<ReturnType<typeof useRecorder> | null>(null);

  const isMidi = /\.midi?$/i.test(selectedFile?.name ?? '');
  const busy = stage !== '';

  function clearRecognition() {
    job.current?.abort();
    job.current = null;
    setStage('');
    setProgress(undefined);
    setError('');
    setResult(undefined);
    setMidi(undefined);
    setTrack('0');
    setSourceOverride(null);
    setBeat(undefined);
    setKey(undefined);
    setDuration(0);
    setRecognitionMs(null);
  }

  function handleFile(next: File) {
    recorderRef.current?.cancel();
    clearRecognition();
    setSelectionError(null);
    setSelectedFile(next);
    setTitle(next.name.replace(/\.[^.]+$/, '') || '我的录音');
  }

  const recorder = useRecorder(handleFile, (message) => setError(message));
  recorderRef.current = recorder;
  const recording = recorder.seconds !== undefined;

  useEffect(() => {
    if (isOpen) return;
    recorderRef.current?.cancel();
    clearRecognition();
    setSelectedFile(null);
    setSelectionError(null);
    setDragActive(false);
    setTitle('');
    setBpm('');
    setMeter('4/4');
    setStep(120);
    setMode('voice');
    setFast(false);
    setIsolate(false);
    setSeparator(undefined);
  }, [isOpen]);

  useEffect(() => () => {
    job.current?.abort();
    recorderRef.current?.cancel();
    analyzer.dispose();
  }, [analyzer]);

  useEffect(() => {
    if (!selectedFile || isMidi) {
      setAudioUrl('');
      return;
    }
    const url = URL.createObjectURL(selectedFile);
    setAudioUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [selectedFile, isMidi]);

  const candidates = midi?.tracks[Number(track)]?.notes ?? result?.candidates;
  const filtered = useMemo(
    () =>
      result?.mode === mode
        ? result.notes
        : candidates
          ? selectMelody(candidates, duration, midi ? 'midi' : mode)
          : [],
    [candidates, duration, midi, mode, result],
  );
  const notes = filtered;
  const suggested = useMemo(() => estimateKey(notes), [notes]);
  const tempo = Number(bpm || result?.grid.tempo || midi?.tempo || 100);
  const validTempo = Number.isInteger(tempo) && tempo >= 20 && tempo <= 480;
  const firstBeat = beat ?? Math.min(duration, result?.grid.firstBeat ?? 0);
  const draft = useMemo(
    () =>
      validTempo && notes.length
        ? makeDraft(notes, { tempo, firstBeat, meter, step }, key ?? suggested, title || '听音识谱初稿')
        : null,
    [notes, tempo, firstBeat, meter, step, key, suggested, title, validTempo],
  );
  const sourceText = sourceOverride ?? draft?.source ?? '';
  const parsedSource = useMemo(() => (sourceText.trim() ? parse(sourceText) : null), [sourceText]);
  const showResult = candidates !== undefined;
  const canApply = Boolean(sourceText.trim()) && (sourceOverride !== null || (draft !== null && !draft.error));

  function handleDrop(event: React.DragEvent) {
    event.preventDefault();
    setDragActive(false);
    const file = event.dataTransfer.files?.[0];
    if (file) handleFile(file);
  }

  function handleDrag(event: React.DragEvent) {
    event.preventDefault();
    event.stopPropagation();
    setDragActive(event.type === 'dragenter' || event.type === 'dragover');
  }

  function handleCancel() {
    job.current?.abort();
    job.current = null;
    setStage('');
    setProgress(undefined);
  }

  async function handleAnalyze() {
    if (!selectedFile || job.current) return;
    if (!validTempo) {
      setError('请输入 20 至 480 的整数速度。');
      return;
    }
    if (selectedFile.size > MAX_AUDIO_FILE_BYTES) {
      setError(`文件超过 ${MAX_AUDIO_FILE_MB} MB，请压缩或截短后重试。`);
      return;
    }
    const request = new AbortController();
    job.current = request;
    const startedAt = performance.now();
    setRecognitionMs(null);
    setError('');
    setSelectionError(null);
    setResult(undefined);
    setMidi(undefined);
    setTrack('0');
    setSourceOverride(null);
    setBeat(undefined);
    setKey(undefined);
    setProgress(undefined);
    try {
      if (/\.midi?$/i.test(selectedFile.name)) {
        setStage('读取 MIDI 音轨');
        const data = await readMidi(selectedFile);
        request.signal.throwIfAborted();
        setMidi(data);
        setDuration(data.tracks.reduce((max, item) => item.notes.reduce((end, note) => Math.max(end, note.end), max), 0));
        setMeter(METERS.find((item) => item === data.meter) ?? '4/4');
        setRecognitionMs(Math.round(performance.now() - startedAt));
        return;
      }
      setStage('解码音频');
      const samples = await decodeClip(selectedFile, MAX_AUDIO_DURATION_SECONDS, mode === 'mix' && isolate);
      request.signal.throwIfAborted();
      setDuration(samples.length / SAMPLE_RATE);
      if (mode === 'mix' && separator && separator.size > 250 * 1024 * 1024) {
        throw new Error('分离模型不得超过 250 MB。');
      }
      const separation = mode === 'mix' ? await separator?.arrayBuffer() : undefined;
      request.signal.throwIfAborted();
      setStage(fast && mode !== 'mix' ? '识别单音' : '加载本地模型');
      const analysis = await analyzer.analyze(
        {
          jobId: ++jobId.current,
          separator: separation,
          samples,
          mode,
          fast: fast && mode !== 'mix',
        },
        request.signal,
        (value, label) => {
          setStage(label ?? '识别音符');
          setProgress(value > 0 ? value : undefined);
        },
      );
      request.signal.throwIfAborted();
      setProgress(1);
      setStage('生成简谱');
      await new Promise((resolve) => setTimeout(resolve, 20));
      request.signal.throwIfAborted();
      setRecognitionMs(Math.round(performance.now() - startedAt));
      setResult(analysis);
    } catch (failure) {
      if (!request.signal.aborted) {
        setError(
          /\.midi?$/i.test(selectedFile.name)
            ? '无法解析 MIDI，请选择含旋律的标准 MIDI 文件。'
            : failure instanceof Error ? failure.message : '识别失败，请尝试短片段。',
        );
      }
    } finally {
      if (job.current === request) {
        job.current = null;
        setStage('');
      }
    }
  }

  function handleApply(modeValue: 'replace' | 'append') {
    if (!canApply || !sourceText.trim()) return;
    const nextReview = modeValue === 'replace' && draft
      ? reconcileDraftReview(reviewFromDraft(draft), sourceText)
      : undefined;
    applyImportedSource(modeValue, sourceText);
    onApplied?.(nextReview);
    onClose();
  }

  function handleRecognitionOptions(next: RecognitionOptions) {
    setMode(next.mode);
    setFast(next.fast);
    setIsolate(next.isolate);
    setSeparator(next.separator);
    setBpm(next.bpm);
    setMeter(next.meter);
  }

  const selectedModeLabel = MODES.find((item) => item.value === mode)?.label ?? '人声 / 哼唱';
  const modelSummary = isMidi ? 'MIDI' : mode === 'mix' ? 'Basic Pitch' : fast ? '快速单音' : 'Basic Pitch';
  const modeSummary = isMidi ? '直接读取 MIDI' : `${modelSummary} · ${selectedModeLabel} · ${meter}`;

  return (
    <Modal
      open={isOpen}
      onClose={onClose}
      onConfirm={!showResult && !busy ? () => { if (selectedFile && !recording) void handleAnalyze(); } : undefined}
      labelledBy="audio-import-title"
      className="max-w-2xl"
    >
      <div className="flex max-h-[calc(100dvh-4rem)] min-h-0 flex-1 flex-col">
        <div className="shrink-0 border-b border-barline bg-paper px-6 py-4">
          <div className="flex items-center justify-between">
            <h2 id="audio-import-title" className="flex items-center gap-2 text-lg font-semibold text-ink">
              <AudioLines size={19} aria-hidden />
              从音频识别简谱
            </h2>
            <Button
              variant="unstyled"
              size={null}
              type="button"
              onClick={onClose}
              className="text-played transition-colors hover:text-ink"
              aria-label="关闭"
            >
              <X size={24} />
            </Button>
          </div>
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto p-4 sm:px-6 sm:py-5">
          {!showResult && busy ? (
            <div className="flex flex-col items-center gap-4 rounded-lg border border-divider bg-canvas px-5 py-10 text-center">
              <span className="grid size-12 place-items-center rounded-full bg-selection text-link" aria-hidden>
                <AudioLines size={22} />
              </span>
              <div>
                <p className="text-base font-medium text-ink" role="status">{stage}</p>
                <p className="mt-1 text-sm text-secondary">正在浏览器本机识别，音频不会上传。</p>
              </div>
              <div className="w-full max-w-sm">
                <div className="mb-1.5 flex justify-between text-xs text-secondary">
                  <span>{stage}</span>
                  <span>{progress !== undefined ? Math.round(progress * 100) + '%' : '处理中'}</span>
                </div>
                <Progress aria-label="音频识别进度" value={progress === undefined ? undefined : progress * 100} />
              </div>
            </div>
          ) : !showResult ? (
            <div className="space-y-4">
              {!selectedFile && !recording && (
                <div
                  role="button"
                  tabIndex={0}
                  onKeyDown={(event) => {
                    if (event.key === 'Enter' || event.key === ' ') {
                      event.preventDefault();
                      fileInputRef.current?.click();
                    }
                  }}
                  onDragEnter={handleDrag}
                  onDragLeave={handleDrag}
                  onDragOver={handleDrag}
                  onDrop={handleDrop}
                  onClick={() => fileInputRef.current?.click()}
                  className={`cursor-pointer rounded-lg border-2 border-dashed p-8 text-center transition-colors ${
                    dragActive ? 'border-highlight bg-selection' : 'border-barline hover:border-highlight hover:bg-canvas'
                  }`}
                >
                  <div className="space-y-3">
                    <div className="mx-auto grid size-14 place-items-center rounded-full bg-selection text-link" aria-hidden>
                      <AudioLines size={26} />
                    </div>
                    <div>
                      <p className="text-lg font-medium text-ink">拖拽音频到此处、点击选择文件，或直接录音</p>
                      <p className="mt-2 text-sm text-played">支持 MP3、WAV、M4A、MIDI，{AUDIO_LIMIT_HINT}</p>
                    </div>
                  </div>
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept="audio/*,.mp3,.wav,.m4a,.mid,.midi"
                    aria-label="选择音频文件"
                    onChange={(event) => {
                      const file = event.target.files?.[0];
                      if (file) handleFile(file);
                      event.target.value = '';
                    }}
                    className="hidden"
                  />
                </div>
              )}

              {recording && (
                <div className="rounded-lg border border-error-mark bg-error-soft px-4 py-4 text-center">
                  <p className="flex items-center justify-center gap-2 text-sm font-medium text-error">
                    <span aria-hidden="true" className="size-2 rounded-full bg-error motion-safe:animate-pulse" />
                    正在录音 · {recorder.seconds !== undefined && recorder.seconds > 0 ? formatTime(recorder.seconds) : '准备麦克风…'}
                  </p>
                  <p className="mt-1 text-xs text-secondary">结束后自动载入录音，可继续选择识别设置。</p>
                </div>
              )}

              {selectedFile && !recording && (
                <div className="rounded-lg border border-divider bg-canvas p-3">
                  <div className="flex items-start gap-3">
                    <span className="grid size-10 shrink-0 place-items-center rounded-md bg-selection text-link" aria-hidden>
                      <FileMusic size={20} />
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-medium text-ink">{selectedFile.name}</p>
                      <p className="mt-0.5 text-xs text-secondary">{(selectedFile.size / (1024 * 1024)).toFixed(2)} MB</p>
                      {!isMidi && audioUrl && (
                        <audio controls src={audioUrl} className="mt-2 h-9 w-full" aria-label="音频预览" />
                      )}
                    </div>
                  </div>
                </div>
              )}

              <div className="flex flex-wrap gap-2">
                <Button
                  variant="outline"
                  type="button"
                  disabled={busy || recording}
                  onClick={() => fileInputRef.current?.click()}
                >
                  <Upload size={16} aria-hidden />
                  {selectedFile ? '更换音频' : '选择音频文件'}
                </Button>
                <Button
                  variant={recording ? 'destructive' : 'outline'}
                  type="button"
                  disabled={busy}
                  onClick={() => {
                    if (recording) {
                      recorder.stop();
                    } else {
                      setError('');
                      setSelectionError(null);
                      void recorder.start();
                    }
                  }}
                >
                  {recording ? <Square size={15} aria-hidden /> : <Mic size={15} aria-hidden />}
                  {recording
                    ? recorder.seconds !== undefined && recorder.seconds < 0
                      ? '取消麦克风请求'
                      : '结束录音 · ' + formatTime(recorder.seconds ?? 0)
                    : selectedFile ? '重新录音' : '麦克风录音'}
                </Button>
              </div>
              {selectedFile && !recording && (
                <p className="text-xs text-secondary">文件已就绪，点击「开始识别」生成简谱初稿。</p>
              )}

              <AccordionPanel
                className="overflow-hidden rounded-xl border border-divider bg-canvas/50"
                triggerClassName="px-4 py-3 hover:bg-canvas"
                title={
                  <span className="flex min-w-0 flex-1 items-center gap-3 pr-2 text-left">
                    <span aria-hidden="true" className="grid size-9 shrink-0 place-items-center rounded-lg border border-divider bg-paper text-link shadow-[var(--ui-shadow-panel)]">
                      <SlidersHorizontal size={17} />
                    </span>
                    <span className="min-w-0">
                      <span className="block text-sm font-semibold text-ink">识别设置</span>
                      <span className="mt-0.5 block truncate text-xs font-normal text-secondary">{modeSummary}</span>
                    </span>
                  </span>
                }
              >
                <div className="border-t border-divider bg-paper px-4 py-4">
                  <RecognitionSettingsFields
                    value={{ mode, fast, isolate, separator, bpm, meter }}
                    onChange={handleRecognitionOptions}
                    midi={isMidi}
                  />
                </div>
              </AccordionPanel>

              {(selectionError || error) && (
                <div role="alert" className="rounded-md border border-error-mark bg-error-soft p-4">
                  <p className="text-sm font-medium text-error">{selectionError ?? error}</p>
                </div>
              )}
            </div>
          ) : (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <label htmlFor="audio-import-source" className="text-sm font-semibold text-ink">识别结果</label>
                  <p className="mt-0.5 text-xs tabular-nums text-secondary">
                    {draft?.measures ?? 0} 小节 · {sourceText.length} 字符 · 待校对 {draft?.warnings.length ?? 0} 处
                    {recognitionMs !== null && <> · 识别耗时 {formatRecognitionTime(recognitionMs)}</>}
                  </p>
                </div>
                {notes.length > 0 && (
                  <div className="flex flex-wrap items-center gap-1.5">
                    <Badge>建议 1={key ?? suggested}</Badge>
                    <Badge>{meter}</Badge>
                    <Badge>{validTempo ? tempo : '—'} BPM</Badge>
                  </div>
                )}
              </div>

              {!notes.length ? (
                <div role="alert" className="rounded-md border border-error-mark bg-error-soft p-4 text-sm text-error">
                  没有清晰旋律，请靠近麦克风重录或移除伴奏。
                  <div className="mt-3">
                    <Button
                      variant="outline"
                      size="sm"
                      type="button"
                      onClick={() => {
                        clearRecognition();
                        setSelectedFile(null);
                        setSelectionError(null);
                      }}
                    >
                      重新选择音频
                    </Button>
                  </div>
                </div>
              ) : (
                <>
                  {draft && (
                    <AccordionPanel
                      className="rounded-lg border border-divider bg-canvas/60 px-4"
                      title={
                        <span className="text-sm font-medium">
                          谱名与节奏校准{' '}
                          <small className="font-normal text-secondary">
                            1={key ?? suggested} · {meter} · {validTempo ? tempo : '—'} BPM
                          </small>
                        </span>
                      }
                    >
                      <div className="grid gap-3 pb-3 pt-1 sm:grid-cols-2">
                        <label className="grid gap-1.5 text-xs text-secondary">
                          谱名
                          <Input
                            value={title}
                            onChange={(event) => {
                              setSourceOverride(null);
                              setTitle(event.target.value);
                            }}
                          />
                        </label>
                        <label className="grid gap-1.5 text-xs text-secondary">
                          调号
                          <Select
                            ariaLabel="调号"
                            value={key ?? suggested}
                            options={KEYS.map((value) => ({ value, label: '1=' + value }))}
                            onChange={(value) => {
                              setSourceOverride(null);
                              setKey(value);
                            }}
                          />
                        </label>
                        <label className="grid gap-1.5 text-xs text-secondary">
                          节奏网格
                          <Select
                            ariaLabel="节奏网格"
                            value={String(step)}
                            options={[
                              { value: '240', label: '八分音符' },
                              { value: '120', label: '十六分音符' },
                              { value: '160', label: '三连音' },
                            ]}
                            onChange={(value) => {
                              setSourceOverride(null);
                              setStep(Number(value) as GridStep);
                            }}
                          />
                        </label>
                        <label className="grid gap-1.5 text-xs text-secondary">
                          四分音符 BPM
                          <Input
                            type="number"
                            min={20}
                            max={480}
                            placeholder={candidates ? String(tempo) : '自动'}
                            value={bpm}
                            onChange={(event) => {
                              setSourceOverride(null);
                              setBpm(event.target.value);
                            }}
                          />
                        </label>
                        <label className="grid gap-1.5 text-xs text-secondary">
                          拍号
                          <Select
                            ariaLabel="拍号"
                            value={meter}
                            options={METERS.map((value) => ({ value, label: value }))}
                            onChange={(value) => {
                              setSourceOverride(null);
                              setMeter(value);
                            }}
                          />
                        </label>
                        {midi && (
                          <label className="grid gap-1.5 text-xs text-secondary">
                            旋律轨
                            <Select
                              ariaLabel="旋律轨"
                              value={track}
                              options={midi.tracks.map((item, index) => ({ value: String(index), label: item.label }))}
                              onChange={(value) => {
                                setSourceOverride(null);
                                setTrack(value);
                              }}
                            />
                          </label>
                        )}
                      </div>
                      <div className="grid gap-2 pb-3">
                        <label className="grid gap-1.5 text-xs text-secondary">
                          首个完整小节 · {firstBeat.toFixed(2)} 秒
                          <input
                            type="range"
                            min={0}
                            max={Math.max(duration, 0.01)}
                            step={0.01}
                            value={Math.min(firstBeat, duration || 0)}
                            onChange={(event) => {
                              setSourceOverride(null);
                              setBeat(event.currentTarget.valueAsNumber);
                            }}
                            className="w-full accent-[var(--hh-primary)]"
                          />
                        </label>
                        <div className="flex flex-wrap gap-2">
                          <Button
                            variant="outline"
                            size="sm"
                            type="button"
                            disabled={!validTempo || tempo < 40}
                            onClick={() => {
                              setSourceOverride(null);
                              setBpm(String(Math.round(tempo / 2)));
                            }}
                          >
                            减半
                          </Button>
                          <Button
                            variant="outline"
                            size="sm"
                            type="button"
                            disabled={!validTempo || tempo > 240}
                            onClick={() => {
                              setSourceOverride(null);
                              setBpm(String(tempo * 2));
                            }}
                          >
                            加倍
                          </Button>
                          <Button
                            variant="ghost"
                            size="sm"
                            type="button"
                            onClick={() => {
                              setSourceOverride(null);
                              setBeat(undefined);
                              setBpm('');
                              setKey(undefined);
                              setStep(120);
                            }}
                          >
                            恢复自动估计
                          </Button>
                        </div>
                      </div>
                    </AccordionPanel>
                  )}

                  {draft?.error && (
                    <p role="alert" className="rounded-md border border-divider bg-error-soft px-4 py-3 text-sm text-error">
                      {draft.error}
                    </p>
                  )}

                  <Textarea
                    id="audio-import-source"
                    aria-label="识别结果源码"
                    value={sourceText}
                    spellCheck={false}
                    onChange={(event) => setSourceOverride(event.currentTarget.value)}
                    className="block h-[clamp(9rem,30dvh,16rem)] w-full resize-none rounded-lg border border-divider bg-canvas px-4 py-3 font-mono text-sm leading-6 text-ink"
                  />
                  <p className="text-xs leading-5 text-secondary">
                    {parsedSource?.errors.length
                      ? `当前源码有 ${parsedSource.errors.length} 个语法问题，可在应用后继续修改。`
                      : '请核对音符和节奏，可直接在上方修改；应用后可继续在编辑器中编辑。'}
                  </p>

                  {draft && draft.warnings.length > 0 && (
                    <AccordionPanel
                      className="overflow-hidden rounded-lg border border-divider bg-warning-soft/50"
                      triggerClassName="px-4 py-2.5"
                      title={
                        <span className="flex items-center gap-2 text-sm font-medium text-warning">
                          <TriangleAlert size={16} aria-hidden />
                          {draft.warnings.length} 处待校对
                        </span>
                      }
                    >
                      <div className="max-h-40 overflow-y-auto px-4 py-3 text-xs leading-5 text-secondary">
                        <div className="space-y-1">
                          {draft.warnings.map(({ index, reason }) => (
                            <p key={index + ':' + reason}>第 {index + 1} 音 · {reason}</p>
                          ))}
                        </div>
                      </div>
                    </AccordionPanel>
                  )}
                </>
              )}

              {(selectionError || error) && (
                <div role="alert" className="rounded-md border border-error-mark bg-error-soft p-4">
                  <p className="text-sm font-medium text-error">{selectionError ?? error}</p>
                </div>
              )}
            </div>
          )}
        </div>

        {showResult ? (
          <div className="flex shrink-0 flex-wrap items-center justify-end gap-2 border-t border-divider px-4 py-3 sm:px-6">
            <Button type="button" variant="ghost" className="mr-auto px-2" onClick={onClose}>取消</Button>
            <Button type="button" variant="outline" disabled={!canApply} onClick={() => handleApply('append')}>追加到末尾</Button>
            <Button type="button" disabled={!canApply} onClick={() => handleApply('replace')}>替换内容</Button>
          </div>
        ) : (
          <div className="flex shrink-0 items-center justify-between gap-3 border-t border-barline bg-paper px-4 py-3 sm:px-6">
            <span className="flex items-center gap-1.5 text-xs text-secondary">
              <ShieldCheck size={14} aria-hidden />
              音频仅在本机处理，不会上传
            </span>
            <div className="flex items-center gap-3">
              {busy ? (
                <Button variant="outline" type="button" onClick={handleCancel}>
                  <LoaderCircle size={15} className="motion-safe:animate-spin" aria-hidden />
                  取消识别
                </Button>
              ) : (
                <>
                  <Button variant="outline" type="button" onClick={onClose}>取消</Button>
                  <Button
                    type="button"
                    onClick={() => void handleAnalyze()}
                    disabled={!selectedFile || recording || !validTempo}
                  >
                    开始识别
                  </Button>
                </>
              )}
            </div>
          </div>
        )}
      </div>
    </Modal>
  );
};
