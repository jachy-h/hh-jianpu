import { ReviewItemButton } from '../features/melody-lab/ReviewItemButton';
import { useNavigate } from 'react-router-dom';
import { reviewFromDraft, saveDraftReview } from '../features/melody-lab/draftReview';
import { MELODY_LAB_EDITOR_ENTRY } from '../features/melody-lab/editorEntry';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { type KeyName } from '@hh-jianpu/core';
import { Progress } from '../components/ui/Progress';
import { LabHeader } from '../components/Labs/LabHeader';
import ScoreView from '../components/ScoreView/ScoreView';
import {
  AudioLines,
  FileMusic,
  Mic,
  Play,
  Square,
  Upload,
  Headphones,
  ShieldCheck,
  ArrowRight,
  LoaderCircle,
  Pencil,
  TriangleAlert,
} from 'lucide-react';
import { Card, Badge, Button, Input, Textarea } from '../components/ui/shadcn';
import { Select } from '../components/ui/Select';
import Modal from '../components/ui/Modal';
import { createClipAnalyzer, decodeClip, preview, readMidi } from '../features/melody-lab/audio';
import {
  KEYS,
  estimateKey,
  selectMelody,
  type Mode,
  type MelodyNote,
  SAMPLE_RATE,
  type BeatGrid,
  type Transcription,
} from '../features/melody-lab/transcription';
import { createMyScore } from '../services/myScores';
import { myScorePath } from '../services/scoreRoutes';
import { useRecorder } from '../features/melody-lab/useRecorder';
import { makeDraft } from '../features/melody-lab/editorAdapter';
import { AccordionPanel } from '../components/ui/Accordion';
import { RecognitionSettings, type RecognitionOptions } from '../features/melody-lab/RecognitionSettings';
import { METERS, REVIEW_GUIDANCE, fingering } from '../features/melody-lab/settings';
import {
  AUDIO_LIMIT_HINT,
  formatRecognitionTime,
  MAX_AUDIO_DURATION_SECONDS,
  MAX_AUDIO_FILE_BYTES,
  MAX_AUDIO_FILE_MB,
} from '../features/melody-lab/limits';
import './melody-lab.css';

const WAVE_BARS = 108;

function waveform(samples: Float32Array) {
  const bars = Array.from({ length: WAVE_BARS }, (_, index) => {
    let peak = 0;
    const end = Math.floor(((index + 1) * samples.length) / WAVE_BARS);
    for (let i = Math.floor((index * samples.length) / WAVE_BARS); i < end; i += 16) {
      peak = Math.max(peak, Math.abs(samples[i]));
    }
    return peak;
  });
  const max = Math.max(0.05, ...bars);
  return bars.map((peak) => Math.max(4, 96 * Math.sqrt(peak / max)));
}

function formatTime(seconds: number) {
  const tenths = Math.round(seconds * 10);
  return Math.floor(tenths / 600) + ':' + ((tenths % 600) / 10).toFixed(1).padStart(4, '0');
}

const MelodyLabPage: React.FC = () => {
  const navigate = useNavigate();
  const filePicker = useRef<HTMLInputElement>(null);
  const [activeNote, setActiveNote] = useState(-1);
  const [dragging, setDragging] = useState(false);
  const audio = useRef<HTMLAudioElement>(null);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const job = useRef<AbortController | null>(null);
  const [analyzer] = useState(createClipAnalyzer);
  const [file, setFile] = useState<File>();
  const [fast, setFast] = useState(false);
  const [separator, setSeparator] = useState<File>();
  const jobId = useRef(0);
  const [downbeats, setDownbeats] = useState<number[]>([]);
  const [progress, setProgress] = useState<number>();
  const [audioUrl, setAudioUrl] = useState('');
  const [result, setResult] = useState<Transcription>();

  const [mode, setMode] = useState<Mode>('voice');
  const [meter, setMeter] = useState<NonNullable<BeatGrid['meter']>>('4/4');
  const [step, setStep] = useState<120 | 160 | 240>(120);
  const [bpm, setBpm] = useState('');
  const [beat, setBeat] = useState<number>();
  const [key, setKey] = useState<KeyName>();
  const [stage, setStage] = useState('');
  const [error, setError] = useState('');
  const [title, setTitle] = useState('');
  const [bars, setBars] = useState<number[]>([]);
  const [duration, setDuration] = useState(0);
  const [time, setTime] = useState(0);
  const [isolate, setIsolate] = useState(false);
  const [edited, setEdited] = useState<MelodyNote[]>();
  const [selected, setSelected] = useState(0);
  const [review, setReview] = useState<{ index: number; reason: string; token: number }>();
  const [editorError, setEditorError] = useState('');
  const scorePanel = useRef<HTMLDivElement>(null);
  const [rate, setRate] = useState(1);
  const [click, setClick] = useState(false);
  const [playing, setPlaying] = useState(false);
  const [original, setOriginal] = useState(false);
  const [midi, setMidi] = useState<Awaited<ReturnType<typeof readMidi>>>();
  const [track, setTrack] = useState('0');
  const [fallback, setFallback] = useState(false);
  const [recognitionMs, setRecognitionMs] = useState<number | null>(null);
  const stopPreview = useRef<() => void>();
  const taps = useRef<number[]>([]);
  const busy = !!stage;
  const isMidi = /\.midi?$/i.test(file?.name ?? '');
  const recorder = useRecorder(handleFile, setError);
  const recording = recorder.seconds !== undefined;
  useEffect(
    () => () => {
      job.current?.abort();
      analyzer.dispose();
      stopPreview.current?.();
    },
    [analyzer],
  );
  useEffect(() => {
    if (!file || isMidi) return;
    const url = URL.createObjectURL(file);
    setAudioUrl(url);
    const player = audio.current;
    return () => {
      player?.pause();
      URL.revokeObjectURL(url);
    };
  }, [file, isMidi]);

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
  const notes = edited ?? filtered;
  const suggested = useMemo(() => estimateKey(notes), [notes]);
  const tempo = Number(bpm || result?.grid.tempo || midi?.tempo || 100);
  const valid = Number.isInteger(tempo) && tempo >= 20 && tempo <= 480;
  const firstBeat = beat ?? Math.min(duration, result?.grid.firstBeat ?? 0);
  const draft = useMemo(
    () =>
      valid && notes.length
        ? makeDraft(
            notes,
            { tempo, firstBeat, meter, step, downbeats },
            key ?? suggested,
            title || '听音扒谱初稿',
          )
        : null,
    [notes, tempo, firstBeat, meter, step, key, suggested, title, valid, downbeats],
  );
  const note = notes[selected];
  const reviewLocation = useMemo(() => {
    if (!review || !draft?.score || !draft.cues.length) return null;
    const closest = draft.cues.reduce((best, cue) =>
      Math.abs(cue.index - review.index) < Math.abs(best.index - review.index) ? cue : best,
    );
    const fragments = draft.cues.filter((cue) => cue.index === closest.index);
    const measure = draft.score.measures.find((item) =>
      item.notes.some(
        ({ sourceRange }) => sourceRange && sourceRange.from < closest.to && sourceRange.to > closest.from,
      ),
    );
    return {
      range: { from: closest.from, to: fragments[fragments.length - 1].to },
      anchor: measure ? { measure: measure.number, token: review.token } : null,
      index: closest.index,
    };
  }, [draft, review]);
  const [pendingDestination, setPendingDestination] = useState<'editor' | 'follow'>();
  const ready = !!draft?.score && !draft.error;
  const collisions = draft?.warnings.filter((w) => w.reason.startsWith('起止点')) ?? [];
  function stop() {
    audio.current?.pause();
    stopPreview.current?.();
    stopPreview.current = undefined;
    setPlaying(false);
    setActiveNote(-1);
    setOriginal(false);
  }
  function handleCancel() {
    job.current?.abort();
    job.current = null;
    setStage('');
  }
  function resetNotes() {
    stop();
    setSelected(0);
    setReview(undefined);
    setEditorError('');
    setPendingDestination(undefined);
    setEdited(undefined);
    setFallback(false);
  }
  function clear() {
    handleCancel();
    resetNotes();
    setResult(undefined);
    setDownbeats([]);
    setMidi(undefined);
    setTrack('0');
    setError('');
    setRecognitionMs(null);
  }
  function handleFile(next: File) {
    recorder.cancel();
    clear();
    setFile(next);
    setTitle(next.name.replace(/\.[^.]+$/, ''));
    setBeat(undefined);
    setKey(undefined);
    setBars([]);
    setDuration(0);
    setTime(0);
  }
  function handleStart(options: RecognitionOptions) {
    setSettingsOpen(false);
    setBpm(options.bpm);
    setMeter(options.meter);
    setMode(options.mode);
    setFast(options.fast);
    setIsolate(options.isolate);
    setSeparator(options.separator);
    const mix = options.mode === 'mix';
    const sameEngine = (mix ? false : options.fast) === (mode === 'mix' ? false : fast);
    if (
      result &&
      (mode !== options.mode || meter !== options.meter || bpm !== options.bpm) &&
      sameEngine &&
      (mix && options.isolate) === (mode === 'mix' && isolate) &&
      (mix ? options.separator : undefined) === (mode === 'mix' ? separator : undefined)
    ) {
      if (mode !== options.mode) resetNotes();
      return;
    }
    void handleAnalyze(options);
  }
  async function handleAnalyze({ mode, fast, isolate, separator }: RecognitionOptions) {
    if (!file || job.current) return;
    clear();
    setProgress(undefined);
    const request = new AbortController();
    job.current = request;
    const startedAt = performance.now();
    try {
      if (file.size > MAX_AUDIO_FILE_BYTES) throw new Error(`文件超过 ${MAX_AUDIO_FILE_MB} MB，请压缩或截短后重试。`);
      if (isMidi) {
        setStage('读取 MIDI 音轨');
        const data = await readMidi(file);
        request.signal.throwIfAborted();
        setMidi(data);
        setDuration(data.tracks.reduce((max, t) => t.notes.reduce((end, n) => Math.max(end, n.end), max), 0));
        setMeter(METERS.find((m) => m === data.meter) ?? '4/4');
        setRecognitionMs(Math.round(performance.now() - startedAt));
        return;
      }
      setStage('解码音频');
      const samples = await decodeClip(file, MAX_AUDIO_DURATION_SECONDS, mode === 'mix' && isolate);
      request.signal.throwIfAborted();
      setBars(waveform(samples));
      setDuration(samples.length / SAMPLE_RATE);
      if (mode === 'mix' && separator && separator.size > 250 * 1024 * 1024)
        throw new Error('分离模型不得超过 250 MB。');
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
      setStage('生成预览');
      await new Promise((resolve) => setTimeout(resolve, 20));
      request.signal.throwIfAborted();
      setRecognitionMs(Math.round(performance.now() - startedAt));
      setResult(analysis);
    } catch (e) {
      if (!request.signal.aborted)
        setError(
          isMidi
            ? '无法解析 MIDI，请选择含旋律的标准 MIDI 文件。'
            : e instanceof Error
              ? e.message
              : '识别失败，请尝试短片段。',
        );
    } finally {
      if (job.current === request) {
        job.current = null;
        setStage('');
      }
    }
  }
  async function seek(seconds: number, play = false) {
    const player = audio.current;
    if (!player || recording) return;
    if (play) stop();
    try {
      player.currentTime = Math.max(0, seconds);
      setTime(seconds);
      if (play) await player.play();
    } catch {
      setError('原音暂不可播放，请检查音频格式。');
    }
  }
  function handlePreview() {
    stop();
    if (playing || !draft) return;
    const offset = ((480 - (draft.events[0].startTick % 480)) % 480) * draft.seconds;
    try {
      stopPreview.current = preview(
        draft.played,
        480 * draft.seconds,
        offset,
        rate,
        click,
        stop,
        setActiveNote,
      );
      setPlaying(true);
    } catch {
      setError('无法启动谱音，请检查浏览器音频权限。');
    }
  }
  function handleOpen(destination: 'editor' | 'follow') {
    if (!ready || recording) return;
    if (collisions.length) {
      setPendingDestination(destination);
    } else {
      saveDraft(destination);
    }
  }
  function saveDraft(destination: 'editor' | 'follow') {
    setPendingDestination(undefined);
    if (!ready || !draft || recording) return;
    setEditorError('');
    stop();
    try {
      const score = createMyScore(draft.source, title.trim() || '听音扒谱初稿');
      if (destination === 'follow') {
        window.location.assign('/labs/instruments?' +
          new URLSearchParams({ draft: score.id, instrument: mode === 'xiao' ? 'xiao' : 'harmonica' }));
      } else {
        const review = reviewFromDraft(draft);
        saveDraftReview(score.id, review);
        navigate(myScorePath(score.id) + '?' + MELODY_LAB_EDITOR_ENTRY, {
          state: { melodyLabScrollY: window.scrollY },
        });
      }
    } catch {
      setEditorError('无法保存草稿，请检查存储空间。也可以复制源码。');
      setFallback(true);
    }
  }
  function handleReview(index: number, reason: string) {
    stop();
    setSelected(index);
    setReview((previous) => ({ index, reason, token: (previous?.token ?? 0) + 1 }));
    if (!midi) void seek(notes[index].start);
    scorePanel.current?.focus({ preventScroll: true });
    scorePanel.current?.scrollIntoView({ block: 'nearest' });
  }
  function handleEdit(split: boolean) {
    setReview(undefined);
    stop();
    const next = notes[selected + 1];
    const editedNotes = notes.slice();
    if (split) {
      const at = time > note.start && time < note.end ? time : (note.start + note.end) / 2;
      editedNotes.splice(selected, 1, { ...note, end: at }, { ...note, start: at, id: note.id + '-b' });
    } else if (next) editedNotes.splice(selected, 2, { ...note, end: next.end });
    setEdited(editedNotes);
  }
  function handleTap() {
    const now = performance.now();
    taps.current = [...taps.current.filter((t) => now - t < 6000), now].slice(-6);
    if (taps.current.length > 1)
      setBpm(String(Math.round(((taps.current.length - 1) * 60000) / (now - taps.current[0]))));
  }
  return (
    <main className="lab-shell melody-lab">
      {settingsOpen && (
        <RecognitionSettings
          initial={{ mode, fast, isolate, separator, bpm, meter }}
          midi={isMidi}
          onClose={() => setSettingsOpen(false)}
          onStart={handleStart}
        />
      )}
      <Modal
        open={pendingDestination !== undefined}
        onClose={() => setPendingDestination(undefined)}
        labelledBy="melody-edit-confirm-title"
        describedBy="melody-edit-confirm-description"
        className="max-w-md"
      >
        <header className="melody-heading">
          <h2 id="melody-edit-confirm-title">按当前预览保存草稿</h2>
        </header>
        <div className="melody-settings">
          <p id="melody-edit-confirm-description">
            有 {collisions.length} 个识别到的音符因量化后起止点重合而未写入谱面。草稿将保存当前预览中的音符。
          </p>
        </div>
        <footer className="melody-dialog-footer">
          <Button variant="outline" onClick={() => setPendingDestination(undefined)}>
            返回校对
          </Button>
          <Button onClick={() => pendingDestination && saveDraft(pendingDestination)}>
            {pendingDestination === 'follow' ? '继续跟练' : '继续去编辑'}
          </Button>
        </footer>
      </Modal>
      <LabHeader title="听音扒谱" description="将清唱、哼唱或乐器独奏转成简谱。无伴奏录音效果更好。" />
      <div className="lab-body melody-lab-workspace">
        <Card asChild>
          <section className="melody-lab-input">
            <header className="melody-heading">
              <h2>
                <AudioLines />
                音源
              </h2>
              <span>
                <ShieldCheck size={15} />
                仅本机处理
              </span>
            </header>
            <div className="melody-source">
              <div
                className="melody-lab-file"
                data-dragging={dragging}
                onDragOver={(e) => {
                  e.preventDefault();
                  setDragging(true);
                }}
                onDragLeave={() => setDragging(false)}
                onDrop={(e) => {
                  e.preventDefault();
                  setDragging(false);
                  const f = e.dataTransfer.files[0];
                  if (f) handleFile(f);
                }}
              >
                <Button
                  variant="unstyled"
                  className="flex w-full flex-col items-center justify-center gap-2 px-2 py-4"
                  onClick={() => filePicker.current?.click()}
                >
                  {file ? <FileMusic size={26} /> : <Upload size={24} />}
                  <span className="melody-filename">{file ? file.name : '点击或拖入音频文件'}</span>
                  <span className="melody-hint">
                    {file ? '点击更换文件' : `MP3、WAV、M4A、MIDI · ${AUDIO_LIMIT_HINT}`}
                  </span>
                </Button>
                <input
                  hidden
                  ref={filePicker}
                  aria-label="选择音频文件"
                  onClick={(event) => {
                    event.currentTarget.value = '';
                  }}
                  type="file"
                  accept="audio/*,.mp3,.wav,.m4a,.mid,.midi"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) handleFile(f);
                  }}
                />
              </div>
              <div className="melody-source-actions">
                {' '}
                <Button
                  size="lg"
                  disabled={busy}
                  variant={recording ? 'destructive' : 'outline'}
                  onClick={() => {
                    if (recording) recorder.stop();
                    else {
                      handleCancel();
                      stop();
                      setError('');
                      void recorder.start();
                    }
                  }}
                >
                  {recording ? <Square size={16} /> : <Mic size={16} />}
                  {recording
                    ? recorder.seconds! < 0
                      ? '取消麦克风请求'
                      : '结束录音 · ' + formatTime(recorder.seconds!)
                    : file
                      ? '重新录音'
                      : '麦克风录音'}
                </Button>
                {busy ? (
                  <Button size="lg" variant="outline" onClick={handleCancel}>
                    <LoaderCircle size={16} className="motion-safe:animate-spin" />
                    取消识别
                  </Button>
                ) : (
                  <Button
                    size="lg"
                    disabled={!file || recording}
                    onClick={() => {
                      stop();
                      setSettingsOpen(true);
                    }}
                  >
                    {candidates ? '重新识别' : '识别'}
                    <ArrowRight size={16} />
                  </Button>
                )}
              </div>{' '}
              {file && !isMidi && audioUrl && (
                <audio
                  ref={audio}
                  src={audioUrl}
                  controls={!recording}
                  preload="metadata"
                  aria-label="原音播放"
                  onPlay={() => {
                    if (audio.current) audio.current.playbackRate = rate;
                    stopPreview.current?.();
                    setPlaying(false);
                    setActiveNote(-1);
                    setOriginal(true);
                  }}
                  onPause={() => setOriginal(false)}
                  onTimeUpdate={() => setTime(audio.current?.currentTime ?? 0)}
                />
              )}
              {!isMidi && duration > 0 && (
                <div className="melody-lab-track">
                  <div className="melody-lab-wave" aria-hidden="true">
                    {bars.map((height, index) => (
                      <i key={index} style={{ height: height + '%' }} />
                    ))}
                    {result && (
                      <span
                        className="melody-lab-downbeat"
                        style={{ left: (firstBeat / duration) * 100 + '%' }}
                      />
                    )}
                    <span className="melody-lab-cursor" style={{ left: (time / duration) * 100 + '%' }} />
                  </div>
                  <input
                    aria-label="定位原音时间"
                    type="range"
                    min="0"
                    max={duration}
                    step="0.01"
                    value={Math.min(time, duration)}
                    onChange={(event) => void seek(event.currentTarget.valueAsNumber)}
                  />
                  <div className="melody-lab-time">
                    <span>{formatTime(time)}</span>
                    <span>{formatTime(duration)}</span>
                  </div>
                </div>
              )}
            </div>
            <div className="melody-source-feedback">
              {busy && (
                <div>
                  <div className="melody-progress-label" role="status">
                    <span>{stage}</span>
                    <span>{progress !== undefined ? Math.round(progress * 100) + '%' : '处理中'}</span>
                  </div>
                  <Progress aria-label="识别进度" value={progress === undefined ? undefined : progress * 100} className="mt-1.5" />
                </div>
              )}
              {error && (
                <p className="melody-lab-error" role="alert">
                  {error}
                </p>
              )}
            </div>
          </section>
        </Card>
        <Card asChild>
          <section className="melody-lab-score">
            <header className="melody-heading">
              <h2>
                <FileMusic />
                简谱初稿
              </h2>
              {draft ? <Badge>{draft.measures} 小节{recognitionMs !== null ? ` · 识别 ${formatRecognitionTime(recognitionMs)}` : ''}</Badge> : <Badge>{busy ? '识别中' : '等待识别'}</Badge>}
            </header>
            {draft && (
              <div className="melody-lab-actions melody-lab-controls">
                <Button disabled={!ready || recording} onClick={handlePreview} aria-pressed={playing}>
                  {playing ? (
                    <Square size={15} fill="currentColor" />
                  ) : (
                    <Play size={15} fill="currentColor" />
                  )}
                  {playing ? '停止试听' : '试听简谱'}
                </Button>{' '}
                {!midi && (
                  <Button
                    variant="outline"
                    disabled={recording}
                    onClick={() => (original ? stop() : void seek(Math.max(0, notes[0].start - 0.05), true))}
                  >
                    <Headphones size={16} />
                    {original ? '停止原音' : '听原音'}
                  </Button>
                )}
              </div>
            )}
            {!candidates ? (
              <div className="melody-lab-empty hh-panel-enter" role="status" key={busy ? 'busy' : 'empty'}>
                <div className="melody-illustration" aria-hidden="true">
                  <svg viewBox="0 0 244 80" width="244" height="80" fill="none">
                    {[6, 13, 21, 12, 30, 54, 32, 19, 38, 62, 43, 28, 14, 22, 9, 5].map((v, i) => (
                      <rect
                        key={i}
                        x={4 + i * 6}
                        y={40 - v / 2}
                        width="3.5"
                        height={v}
                        rx="2"
                        fill="currentColor"
                        opacity={0.35 + (0.65 * v) / 62}
                      />
                    ))}
                    <path
                      d="M109 40H135M129 34L135 40L129 46"
                      stroke="var(--hh-control-border)"
                      strokeWidth="2"
                      strokeLinecap="round"
                    />
                    <g transform="translate(150 11) rotate(-5 44 29)">
                      <rect width="88" height="58" rx="8" fill="var(--hh-primary-soft)" />
                      <text x="12" y="37" fontSize="24" fontWeight="600" fill="currentColor">
                        1 2 3
                      </text>
                      <path d="M12 43h35M74 17v26" stroke="currentColor" strokeWidth="2" />
                    </g>
                  </svg>
                </div>
                <strong>{stage || (file ? '音源已就绪' : '简谱将在这里显示')}</strong>
                <p>
                  {busy
                    ? '正在本机处理，请保留此页面。'
                    : file
                      ? '点击「识别」选择音源类型与节奏设置。'
                      : '导入文件或录音，生成后可试听简谱、校对音符。'}
                </p>
              </div>
            ) : !notes.length ? (
              <p role="alert">没有清晰旋律，请靠近麦克风重录或移除伴奏。</p>
            ) : (
              <>
                <div className="melody-lab-actions melody-speed">
                  {' '}
                  {midi && (
                    <>
                      <Select
                        ariaLabel="旋律轨"
                        value={track}
                        options={midi.tracks.map((t, i) => ({ value: String(i), label: t.label }))}
                        onChange={(v) => {
                          resetNotes();
                          setTrack(v);
                        }}
                      />
                      <p>MIDI 按音符位置读取，统一使用起始速度与拍号，忽略鼓轨。</p>
                    </>
                  )}{' '}
                  <Select
                    className="max-w-24"
                    ariaLabel="试听倍速"
                    value={String(rate)}
                    onChange={(v) => {
                      stop();
                      setRate(Number(v));
                      if (audio.current) audio.current.playbackRate = Number(v);
                    }}
                    options={[0.5, 0.75, 1, 1.25, 1.5].map((v) => ({ value: String(v), label: v + '×' }))}
                  />
                  <label>
                    <input
                      type="checkbox"
                      checked={click}
                      onChange={(e) => {
                        stop();
                        setClick(e.target.checked);
                      }}
                    />{' '}
                    节拍器
                  </label>
                  <p>{midi ? '点音符校对' : '点音符回听原音'}</p>
                </div>
                <AccordionPanel
                  className="melody-fold"
                  title={
                    <span>
                      谱名与节奏校准{' '}
                      <small>
                        1={key ?? suggested} · {meter} · {valid ? tempo : '—'} BPM
                      </small>
                    </span>
                  }
                >
                  <div className="melody-calibration-grid">
                    {' '}
                    <label>
                      谱名
                      <Input value={title} onChange={(e) => setTitle(e.target.value)} />
                    </label>
                    <div>
                      调号
                      <Select
                        ariaLabel="调号"
                        value={key ?? suggested}
                        options={KEYS.map((v) => ({ value: v, label: '1=' + v }))}
                        onChange={setKey}
                      />
                    </div>
                    <div>
                      节奏网格
                      <Select
                        ariaLabel="节奏网格"
                        value={String(step)}
                        options={[
                          { value: '240', label: '八分音符' },
                          { value: '120', label: '十六分音符' },
                          { value: '160', label: '三连音' },
                        ]}
                        onChange={(v) => {
                          stop();
                          setStep(Number(v) as typeof step);
                        }}
                      />
                    </div>
                  </div>
                  <div className="melody-tempo-row">
                    <div className="melody-lab-fields">
                      <label>
                        四分音符 BPM
                        <Input
                          type="number"
                          min="20"
                          max="480"
                          placeholder={candidates ? String(tempo) : '自动'}
                          value={bpm}
                          onChange={(e) => {
                            stop();
                            setBpm(e.target.value);
                          }}
                        />
                      </label>
                      <div>
                        拍号
                        <Select
                          ariaLabel="拍号"
                          value={meter}
                          options={METERS.map((v) => ({ value: v, label: v }))}
                          onChange={(v) => {
                            stop();
                            setMeter(v);
                          }}
                        />
                      </div>
                    </div>
                    <div className="melody-lab-actions">
                      <Button
                        variant="outline"
                        disabled={!valid || tempo < 40}
                        onClick={() => {
                          stop();
                          setBpm(String(Math.round(tempo / 2)));
                        }}
                      >
                        减半
                      </Button>
                      <Button
                        variant="outline"
                        disabled={!valid || tempo > 240}
                        onClick={() => {
                          stop();
                          setBpm(String(tempo * 2));
                        }}
                      >
                        加倍
                      </Button>
                      <Button
                        variant="outline"
                        onClick={() => {
                          stop();
                          handleTap();
                        }}
                      >
                        打拍测速
                      </Button>
                    </div>
                  </div>
                  {!valid && <p role="alert">请输入 20 至 480 的整数速度。</p>}
                  <div className="melody-beat-row">
                    {' '}
                    <label>
                      首个完整小节 · {firstBeat.toFixed(2)} 秒
                      <input
                        type="range"
                        min="0"
                        max={duration}
                        step=".01"
                        value={firstBeat}
                        onChange={(e) => {
                          stop();
                          setDownbeats([]);
                          setBeat(e.target.valueAsNumber);
                        }}
                      />
                    </label>
                    {!midi && (
                      <Button
                        variant="outline"
                        onClick={() => {
                          stop();
                          setDownbeats([]);
                          setBeat(Math.min(time, duration));
                        }}
                      >
                        用播放头定强拍
                      </Button>
                    )}
                    <Button
                      variant="ghost"
                      onClick={() => {
                        stop();
                        setDownbeats([]);
                        setBeat(undefined);
                        setBpm('');
                        setKey(undefined);
                        setStep(120);
                      }}
                    >
                      恢复自动估计
                    </Button>
                  </div>
                  {!midi && (
                    <AccordionPanel
                      className="melody-fold"
                      title={
                        <span>
                          变速录音校准 <small>已标记 {downbeats.length} 个后续强拍</small>
                        </span>
                      }
                    >
                      <p>
                        先确定首个强拍，再按顺序把播放头移到每个下一小节的第一拍。已标记区间按小节对齐，导入后统一按所选
                        BPM 播放。
                      </p>
                      <div className="melody-lab-actions">
                        <Button
                          variant="outline"
                          disabled={time <= (downbeats[downbeats.length - 1] ?? firstBeat) + 0.15}
                          onClick={() => setDownbeats([...downbeats, time])}
                        >
                          标记下一小节 · {time.toFixed(2)} 秒
                        </Button>
                        <Button
                          variant="ghost"
                          disabled={!downbeats.length}
                          onClick={() => setDownbeats(downbeats.slice(0, -1))}
                        >
                          撤销标记
                        </Button>
                      </div>
                    </AccordionPanel>
                  )}
                  <p>
                    建议 1={suggested} · {result?.grid.tempo ?? midi?.tempo} BPM
                    {notes.length < 4 ? ' · 节拍证据少，建议手填或打拍测速' : ''}
                  </p>
                  {step === 160 && draft && (
                    <p>
                      三连音用 {meter === '4/4' ? '12/8' : meter === '2/4' ? '6/8' : '9/8'}{' '}
                      复拍子记谱，每组三个八分音符，谱面速度取整为 {draft.tempo} BPM。
                    </p>
                  )}
                </AccordionPanel>{' '}
                {draft?.error && <p role="alert">{draft.error}</p>}
                {ready && draft?.score ? (
                  <div className="melody-lab-notation" ref={scorePanel} tabIndex={-1}>
                    <ScoreView
                      score={draft.score}
                      viewportProps={{ 'aria-label': '简谱滚动区域' }}
                      currentNoteIndex={activeNote}
                      selectedSourceRange={reviewLocation?.range}
                      layoutAnchor={reviewLocation?.anchor}
                      compactHeader
                      onSourceRangeSelect={(range) => {
                        const cue = draft.cues.find((c) => c.from < range.to && c.to > range.from);
                        if (cue) {
                          setReview(undefined);
                          setSelected(cue.index);
                          if (!midi) void seek(cue.time, true);
                        }
                      }}
                    />
                  </div>
                ) : (
                  <p>当前无法生成可导入的谱面，请调整速度或网格。</p>
                )}
                <div className="melody-editor-actions">
                  <div>
                    <p role="status">
                      {review &&
                        (reviewLocation?.index === review.index
                          ? '已定位第 ' + (review.index + 1) + ' 音'
                          : '第 ' +
                            (review.index + 1) +
                            ' 音未写入谱面' +
                            (reviewLocation ? '，已标出相邻的第 ' + (reviewLocation.index + 1) + ' 音' : ''))}
                    </p>
                    {ready && collisions.length > 0 && <p>有 {collisions.length} 个音符未写入预览。</p>}
                    {ready && recording && <p>结束录音后即可去编辑。</p>}
                    {!review && ready && !collisions.length && !recording && <p>以当前预览新建简谱草稿。</p>}
                    {editorError && <p role="alert">{editorError}</p>}
                  </div>
                  <Button disabled={!ready || recording} onClick={() => handleOpen('editor')}>
                    <Pencil size={16} aria-hidden="true" /> 去编辑
                  </Button>
                </div>
                {note && (
                  <div className="melody-lab-calibration">
                    <p>
                      第 {selected + 1} 音 · {note.start.toFixed(2)}–{note.end.toFixed(2)} 秒 · MIDI{' '}
                      {note.midi} {fingering(mode, note.midi)}
                    </p>
                    <Button variant="outline" onClick={() => handleEdit(true)}>
                      拆分{time > note.start && time < note.end ? '于播放头' : '为两半'}
                    </Button>
                    <Button
                      variant="outline"
                      disabled={!notes[selected + 1]}
                      onClick={() => handleEdit(false)}
                    >
                      合并后音（保留当前音高）
                    </Button>
                    {edited && (
                      <Button variant="ghost" onClick={resetNotes}>
                        还原音符
                      </Button>
                    )}
                  </div>
                )}
                {!!draft?.warnings.length && (
                  <AccordionPanel
                    className="melody-fold melody-review"
                    title={
                      <span className="flex items-center gap-2">
                        <TriangleAlert aria-hidden size={20} className="shrink-0 text-warning" />
                        {draft.warnings.length} 处待校对
                      </span>
                    }
                  >
                    <div className="space-y-1 pb-2 text-xs leading-5 text-secondary">
                      {REVIEW_GUIDANCE.map((paragraph) => (
                        <p key={paragraph}>{paragraph}</p>
                      ))}
                    </div>
                    <div className="melody-review-list">
                      {draft.warnings.map(({ index, reason }) => (
                        <ReviewItemButton
                          key={index + ':' + reason}
                          index={index}
                          reason={reason}
                          selected={review?.index === index && review.reason === reason}
                          onClick={() => handleReview(index, reason)}
                        />
                      ))}
                    </div>
                  </AccordionPanel>
                )}
                <div className="melody-lab-actions melody-export">
                  {' '}
                  {(mode === 'harp' || mode === 'xiao') && (
                    <Button
                      variant="outline"
                      disabled={!ready || recording}
                      onClick={() => handleOpen('follow')}
                    >
                      新建并跟练
                    </Button>
                  )}
                  <Button
                    variant="ghost"
                    disabled={!draft}
                    onClick={async () => {
                      try {
                        await navigator.clipboard.writeText(draft!.source);
                        setFallback(true);
                      } catch {
                        setFallback(true);
                      }
                    }}
                  >
                    复制源码
                  </Button>
                </div>
                <p>草稿保存到本机「我的曲谱」，沿用已有同步设置。原音不会随谱面保存。</p>{' '}
                {fallback && (
                  <Textarea
                    aria-label="简谱源码"
                    readOnly
                    value={draft?.source}
                    onFocus={(e) => e.target.select()}
                  />
                )}
              </>
            )}
          </section>
        </Card>
      </div>
    </main>
  );
};
export default MelodyLabPage;
