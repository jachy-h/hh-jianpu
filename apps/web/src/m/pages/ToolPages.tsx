import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { parse } from '@hh-jianpu/core';
import type { OmrProgress } from '@hh-jianpu/omr';
import { Player } from '../../adapters/audio/synth';
import { BUILTIN_SCORES } from '../catalog';
import { recognizeInBrowser } from '../../services/ocr/browser-engine';
import { loadRecognitionImage } from '../../services/ocr/recognitionImage';
import { validateImage } from '../../services/ocr/preprocessor';
import { useMStore } from '../store';
import { Button, Icon, IconButton, Spinner, Textarea } from '../ui';
import { usePitchMicrophone } from '../../components/InstrumentFollow/usePitchMicrophone';
import {
  beginProductTask,
  finishProductTask,
  recordProductRecognitionApplied,
  trackProductFeature,
  type ProductAttempt,
} from '../../services/productAnalytics';
import { SectionHeader, TopBar } from '../components/Chrome';

const ToolPage: React.FC<{ readonly title: string; readonly children: React.ReactNode }> = ({ title, children }) => {
  const navigate = useNavigate();
  const handleBack = () => {
    const historyState = window.history.state as { idx?: number } | null;
    if ((historyState?.idx ?? 0) > 0) navigate(-1);
    else navigate('/tools', { replace: true });
  };

  return (
    <div className="m-page">
      <TopBar className="m-tool-topbar">
        <IconButton icon="arrow_back" label="返回" onClick={handleBack} />
        <h1 className="m-page-title">{title}</h1>
      </TopBar>
      <main className="m-page-scroll m-tool-workspace">{children}</main>
    </div>
  );
};

const TOOL_LINKS = [
  { to: '/tools/ocr', icon: 'photo_camera', title: '图片识谱', description: '把照片或截图转换成可编辑的简谱' },
  { to: '/tools/metronome', icon: 'timer', title: '节拍器', description: '调整速度，听清每小节的第一拍' },
  { to: '/tools/tuner', icon: 'mic', title: '音准检测', description: '检测长音的音名和音分偏差' },
] as const;

export const ToolsPage: React.FC = () => {
  const navigate = useNavigate();
  const importLocalScores = useMStore(state => state.importLocalScores);
  const notify = useMStore(state => state.notify);
  const fileRef = useRef<HTMLInputElement>(null);
  const [importing, setImporting] = useState(false);
  const [error, setError] = useState('');

  const handleFile = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    setImporting(true);
    setError('');
    try {
      const result = importLocalScores(await file.text());
      notify(`已导入 ${result.imported} 首曲谱${result.skipped ? `，跳过 ${result.skipped} 首已有或无效条目` : ''}`);
      navigate('/library');
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : '导入曲谱失败，请检查文件格式');
    } finally {
      setImporting(false);
    }
  };

  return (
    <div className="m-page">
      <TopBar><h1 className="m-page-title">小工具</h1></TopBar>
      <main className="m-page-scroll m-tool-workspace">
        <div className="m-tools-index">
          <section>
            <div className="m-tools-directory">
              {TOOL_LINKS.map(tool => (
                <Link key={tool.to} to={tool.to} className="m-tool-directory-row">
                  <span className="m-tool-directory-icon"><Icon name={tool.icon} /></span>
                  <span className="m-tool-directory-copy"><strong>{tool.title}</strong><small>{tool.description}</small></span>
                  <Icon name="chevron_right" />
                </Link>
              ))}
            </div>
          </section>
          <section>
            <SectionHeader title="创建与导入曲谱" />
            <div className="m-create-grid">
              <Link className="m-create-tile" to="/tools/ocr?capture=1">
                <Icon name="photo_camera" /><span>拍照识谱</span>
              </Link>
              <Button variant="ghost" className="m-create-tile" onClick={() => fileRef.current?.click()} disabled={importing}>
                <Icon name="folder_open" /><span>{importing ? '正在导入…' : '导入曲谱文件'}</span>
              </Button>
              <Link className="m-create-tile" to="/editor?new=1&paste=1">
                <Icon name="content_paste" /><span>粘贴简谱源码</span>
              </Link>
              <Link className="m-create-tile" to="/editor?new=1">
                <Icon name="edit_note" /><span>新建空白曲谱</span>
              </Link>
            </div>
            {error && <p className="m-form-error" role="alert">{error}</p>}
            <input
              ref={fileRef}
              type="file"
              accept=".json,.jsonc,application/json,text/plain"
              className="m-hidden-input"
              onChange={event => { void handleFile(event); }}
              tabIndex={-1}
            />
          </section>
        </div>
      </main>
    </div>
  );
};

export const OcrPage: React.FC = () => {
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const camera = params.get('capture') === '1';
  const saveNewLocalScore = useMStore(state => state.saveNewLocalScore);
  const abortRef = useRef<AbortController | null>(null);
  const recognitionAttemptRef = useRef<ProductAttempt | undefined>(undefined);
  const previewRef = useRef<Player | null>(null);
  const [file, setFile] = useState<File | null>(null);
  const [imageUrl, setImageUrl] = useState<string | null>(null);
  const [status, setStatus] = useState<'idle' | 'recognizing' | 'done' | 'error'>('idle');
  const [progress, setProgress] = useState<OmrProgress | null>(null);
  const [warnings, setWarnings] = useState<readonly string[]>([]);
  const [sourceText, setSourceText] = useState('');
  const [error, setError] = useState('');
  const [previewPlaying, setPreviewPlaying] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const parsed = useMemo(() => parse(sourceText), [sourceText]);

  useEffect(() => () => {
    abortRef.current?.abort();
    finishProductTask(recognitionAttemptRef.current, 'cancel');
    recognitionAttemptRef.current = undefined;
    previewRef.current?.dispose();
    previewRef.current = null;
  }, []);

  useEffect(() => {
    if (!file) {
      setImageUrl(null);
      return undefined;
    }
    const url = URL.createObjectURL(file);
    setImageUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [file]);

  const pickFile = (event: React.ChangeEvent<HTMLInputElement>) => {
    const next = event.target.files?.[0];
    event.target.value = '';
    if (!next) return;
    const invalid = validateImage(next);
    if (invalid) {
      setError(invalid.message);
      return;
    }
    previewRef.current?.stop();
    setFile(next);
    setStatus('idle');
    setError('');
    setSourceText('');
    setWarnings([]);
    setProgress(null);
  };

  const recognize = async () => {
    if (!file || status === 'recognizing') return;
    const attempt = beginProductTask('recognition');
    recognitionAttemptRef.current = attempt;
    const invalid = validateImage(file);
    if (invalid) {
      finishProductTask(attempt, 'failure', { reason: 'invalid_image' });
      setError(invalid.message);
      return;
    }
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    setStatus('recognizing');
    setError('');
    setWarnings([]);
    setProgress({ stage: 'decode', fraction: 0, label: '正在读取图片…' });
    let cache: 'warm' | 'cold' | 'unknown' = 'unknown';
    let loadingModel = false;
    try {
      const image = await loadRecognitionImage(file);
      if (controller.signal.aborted) return;
      const draft = await recognizeInBrowser(image.preview, {
        signal: controller.signal,
        onModelCache: hit => {
          if (cache !== 'cold') cache = hit ? 'warm' : 'cold';
          loadingModel = true;
        },
        onProgress: next => {
          if (next.stage === 'verify' || next.stage === 'assemble') loadingModel = false;
          if (!controller.signal.aborted) setProgress(next);
        },
      });
      if (controller.signal.aborted) return;
      setWarnings(draft.issues);
      setSourceText(draft.source);
      setStatus('done');
      setProgress(null);
      if (draft.source.trim()) finishProductTask(attempt, 'success', { cache });
      else finishProductTask(attempt, 'failure', { reason: 'processing', cache });
    } catch (reason) {
      if (controller.signal.aborted || (reason instanceof DOMException && reason.name === 'AbortError')) return;
      const failure = reason instanceof DOMException && reason.name === 'TimeoutError' ? 'timeout'
        : loadingModel ? 'model' : 'processing';
      finishProductTask(attempt, 'failure', { reason: failure, cache });
      setStatus('error');
      setError(reason instanceof Error ? reason.message : '图片识谱失败，请重试');
      setProgress(null);
    }
  };

  const cancelRecognition = () => {
    finishProductTask(recognitionAttemptRef.current, 'cancel');
    recognitionAttemptRef.current = undefined;
    abortRef.current?.abort();
    setStatus('idle');
    setProgress(null);
    setError('');
  };

  const togglePreview = async () => {
    const player = previewRef.current;
    if (player && previewPlaying) {
      player.stop();
      return;
    }
    if (!parsed.score || parsed.errors.length > 0) {
      setError(parsed.errors[0]?.message ?? '当前识别结果暂时无法试听');
      return;
    }
    setError('');
    const instance = player ?? new Player();
    previewRef.current = instance;
    instance.setStatusChangeCallback(statusChange => setPreviewPlaying(statusChange === 'playing'));
    instance.loadScore(parsed.score);
    try {
      await instance.play();
    } catch {
      setPreviewPlaying(false);
      setError('试听失败，请检查浏览器声音权限后重试');
    }
  };

  const apply = () => {
    if (!parsed.score || parsed.errors.length > 0) {
      setError(parsed.errors[0]?.message ?? '请先修正识别结果中的语法问题');
      return;
    }
    try {
      const saved = saveNewLocalScore(sourceText.trim(), parsed.score.metadata.title ?? '图片识谱');
      recordProductRecognitionApplied(recognitionAttemptRef.current);
      recognitionAttemptRef.current = undefined;
      previewRef.current?.dispose();
      previewRef.current = null;
      navigate(`/score/${saved.id}?mode=listen`);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : '保存识谱结果失败，请重试');
    }
  };

  return (
    <ToolPage title={camera ? '拍照识谱' : '图片识谱'}>
      <div className="m-tool-panel">
        {status === 'idle' && (
          <>
            <Button variant="ghost" className="m-upload-zone" onClick={() => fileRef.current?.click()}>
              {imageUrl
                ? <img className="m-upload-preview" src={imageUrl} alt="" />
                : <span className="m-upload-icon"><Icon name="add_photo_alternate" /></span>}
              <strong>{file ? file.name : camera ? '拍摄简谱照片' : '选择简谱照片或截图'}</strong>
              <span>{file ? '更换图片' : '支持 JPG、PNG、WebP，最大 10 MB'}</span>
              {!file && <span>图片只在浏览器内处理</span>}
            </Button>
            {file && <p className="m-file-hint">已选择 · {(file.size / 1024).toFixed(0)} KB</p>}
            {error && <p className="m-form-error" role="alert">{error}</p>}
            <Button variant="primary" block onClick={() => { void recognize(); }} disabled={!file}>
              <Icon name="auto_awesome" />开始识别
            </Button>
          </>
        )}
        {status === 'recognizing' && (
          <div className="m-ocr-progress">
            <Spinner label={progress?.label ?? '正在识别简谱…'} />
            <div className="m-progress-track"><span style={{ width: `${Math.round((progress?.fraction ?? 0.05) * 100)}%` }} /></div>
            <p>模型需要首次下载，请保持页面打开。</p>
            <Button variant="secondary" block onClick={cancelRecognition}>取消识别</Button>
          </div>
        )}
        {status === 'error' && (
          <>
            <div className="m-error-panel" role="alert">
              <Icon name="error" />
              <span>{error || '识别失败，请重试'}</span>
            </div>
            <Button variant="primary" block onClick={() => { setStatus('idle'); setError(''); fileRef.current?.click(); }}>重新选择图片</Button>
          </>
        )}
        {status === 'done' && (
          <div className="m-ocr-result">
            <div className="m-ocr-result-head">
              <div>
                <strong>识别结果</strong>
                <p>请核对音符、节拍和歌词，可直接修改源码。</p>
              </div>
              <Button variant="secondary" size="sm" onClick={() => { void togglePreview(); }} disabled={parsed.errors.length > 0}>
                <Icon name={previewPlaying ? 'stop' : 'play_arrow'} />{previewPlaying ? '停止试听' : '试听旋律'}
              </Button>
            </div>
            <Textarea
              aria-label="识别结果源码"
              value={sourceText}
              onChange={event => setSourceText(event.target.value)}
              spellCheck={false}
              rows={10}
            />
            {parsed.errors.length > 0 ? (
              <p className="m-form-error" role="alert">第 {parsed.errors[0]?.position.line} 行：{parsed.errors[0]?.message}</p>
            ) : (
              <p className="m-parse-ok"><Icon name="check_circle" />源码可解析，可以试听或导入</p>
            )}
            {warnings.length > 0 && (
              <div className="m-warning-panel">
                <strong>请核对以下内容</strong>
                <ul>{warnings.map((warning, index) => <li key={index}>{warning}</li>)}</ul>
              </div>
            )}
            {error && <p className="m-form-error" role="alert">{error}</p>}
            <Button variant="primary" block onClick={apply} disabled={!parsed.score || parsed.errors.length > 0}>
              <Icon name="library_add" />导入到我的谱夹
            </Button>
            <Button variant="ghost" block onClick={() => { previewRef.current?.stop(); setStatus('idle'); setFile(null); setError(''); fileRef.current?.click(); }}>
              重新选择图片
            </Button>
          </div>
        )}
        <input
          ref={fileRef}
          type="file"
          accept="image/jpeg,image/jpg,image/png,image/webp"
          capture={camera ? 'environment' : undefined}
          className="m-hidden-input"
          onChange={pickFile}
          tabIndex={-1}
        />
      </div>
    </ToolPage>
  );
};

type AudioContextCtor = new () => AudioContext;

function getAudioContextCtor(): AudioContextCtor | null {
  const candidate = window.AudioContext ?? (window as Window & { webkitAudioContext?: AudioContextCtor }).webkitAudioContext;
  return candidate ?? null;
}

export const MetronomePage: React.FC = () => {
  const [bpm, setBpm] = useState(84);
  const beats = 4;
  const [starting, setStarting] = useState(false);
  const [running, setRunning] = useState(false);
  const [currentBeat, setCurrentBeat] = useState(-1);
  const [error, setError] = useState('');
  const contextRef = useRef<AudioContext | null>(null);

  useEffect(() => {
    if (!running) return undefined;
    const audio = contextRef.current;
    if (!audio) return undefined;
    let cancelled = false;
    let beat = 0;
    let timer = 0;
    const tick = () => {
      if (cancelled) return;
      const now = audio.currentTime;
      const beatIndex = beat % beats;
      const oscillator = audio.createOscillator();
      const gain = audio.createGain();
      oscillator.type = 'sine';
      oscillator.frequency.setValueAtTime(beatIndex === 0 ? 1280 : 880, now);
      oscillator.frequency.exponentialRampToValueAtTime(beatIndex === 0 ? 600 : 420, now + 0.045);
      gain.gain.setValueAtTime(beatIndex === 0 ? 0.25 : 0.15, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.05);
      oscillator.connect(gain);
      gain.connect(audio.destination);
      oscillator.start(now);
      oscillator.stop(now + 0.055);
      setCurrentBeat(beatIndex);
      beat += 1;
      timer = window.setTimeout(tick, 60000 / bpm);
    };
    tick();
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [running, bpm, beats]);

  useEffect(() => () => {
    void contextRef.current?.close().catch(() => undefined);
    contextRef.current = null;
  }, []);

  const toggle = async () => {
    if (running) {
      setRunning(false);
      setCurrentBeat(-1);
      return;
    }
    setError('');
    setStarting(true);
    try {
      const Constructor = getAudioContextCtor();
      if (!Constructor) throw new Error('当前浏览器不支持音频播放');
      const audio = contextRef.current ?? new Constructor();
      contextRef.current = audio;
      await audio.resume();
      if (contextRef.current === audio) {
        trackProductFeature('metronome');
        setRunning(true);
      }
    } catch {
      setError('无法开始节拍器，请检查浏览器声音权限');
    } finally {
      setStarting(false);
    }
  };

  return (
    <ToolPage title="节拍器">
      <div className="m-tool-panel m-metronome">
        <div className="m-tool-readout">
          <p className="m-sheet-kicker">4/4 拍 · 第一拍重音</p>
          <div className="m-bpm-display" aria-live="off">{bpm}<span>BPM</span></div>
          <div className="m-metro-dots" aria-hidden="true">
            {Array.from({ length: beats }, (_, index) => (
              <span key={index} className={`m-metro-dot ${currentBeat === index ? 'is-lit' : ''} ${index === 0 ? 'is-accent' : ''}`} />
            ))}
          </div>
        </div>
        <label className="m-range-label" htmlFor="m-metronome-bpm">
          <span>节拍速度</span><span className="m-mono">{bpm} BPM</span>
        </label>
        <input
          id="m-metronome-bpm"
          className="m-range"
          type="range"
          min="40"
          max="180"
          value={bpm}
          onChange={event => setBpm(Number(event.target.value))}
        />
        {error && <p className="m-form-error" role="alert">{error}</p>}
        <Button variant="primary" block disabled={starting} onClick={() => { void toggle(); }}>
          <Icon name={running ? 'pause' : 'play_arrow'} />{running ? '暂停节拍器' : starting ? '正在启动…' : '启动节拍器'}
        </Button>
      </div>
    </ToolPage>
  );
};

const NOTE_NAMES = ['C', 'C♯', 'D', 'D♯', 'E', 'F', 'F♯', 'G', 'G♯', 'A', 'A♯', 'B'];

function noteNameForMidi(midi: number): string {
  const rounded = Math.round(midi);
  const index = ((rounded % 12) + 12) % 12;
  return `${NOTE_NAMES[index]}${Math.floor(rounded / 12) - 1}`;
}

export const TunerPage: React.FC = () => {
  const navigate = useNavigate();
  const [pitch, setPitch] = useState<{ readonly midi: number | null; readonly cents: number | null }>({ midi: null, cents: null });
  const handleFrame = useCallback((frame: { readonly midi: number | null }) => {
    if (frame.midi === null) {
      setPitch(previous => previous.midi === null ? previous : { midi: null, cents: null });
      return;
    }
    const nearest = Math.round(frame.midi);
    const cents = Math.round((frame.midi - nearest) * 100);
    setPitch({ midi: nearest, cents });
  }, []);
  const microphone = usePitchMicrophone({ onFrame: handleFrame, noiseSuppression: true, settleFrames: 2 });
  const listening = microphone.state === 'listening';
  const cents = listening ? pitch.cents : null;
  const assessment = cents === null ? '等待声音…' : Math.abs(cents) <= 15 ? '音准极佳' : Math.abs(cents) <= 30 ? '接近了，再稳一点' : cents > 0 ? '略偏高' : '略偏低';
  const needle = cents === null ? 50 : 50 + Math.max(-1, Math.min(1, cents / 50)) * 44;
  const targetScore = BUILTIN_SCORES.find(score => score.title === '茉莉花') ?? BUILTIN_SCORES[0];
  return (
    <ToolPage title="音准检测">
      <div className="m-tool-panel m-tuner">
        <div className="m-tool-readout">
          <p className="m-sheet-kicker">吹奏或唱一个长音 · A4 = 440 Hz</p>
          <div className="m-tuner-note">{!listening || pitch.midi === null ? '—' : noteNameForMidi(pitch.midi)}</div>
          <div className="m-tuner-status" aria-live="polite">
            {cents === null ? (listening ? assessment : '开启麦克风后开始检测') : `${cents > 0 ? '+' : ''}${cents} 音分 · ${assessment}`}
          </div>
          <div className={`m-tuner-meter is-${cents === null ? 'idle' : Math.abs(cents) <= 15 ? 'good' : 'warn'}`}>
            <div className="m-tuner-meter-track" />
            <span className="m-tuner-needle" style={{ left: `${needle}%` }} />
          </div>
          <div className="m-tuner-scale"><span>偏低 -50¢</span><span>标准 0¢</span><span>偏高 +50¢</span></div>
        </div>
        {microphone.state === 'error' && <p className="m-form-error" role="alert">{microphone.error}</p>}
        <p className="m-tuner-help">需要麦克风权限。声音只在本机分析，不会上传。</p>
        <Button
          variant={microphone.state === 'listening' ? 'secondary' : 'primary'}
          block
          onClick={() => {
            if (listening) microphone.stop();
            else {
              setPitch({ midi: null, cents: null });
              void microphone.start();
            }
          }}
          disabled={microphone.state === 'opening'}
        >
          <Icon name={microphone.state === 'listening' ? 'mic_off' : 'mic'} />
          {microphone.state === 'opening' ? '正在打开麦克风…' : microphone.state === 'listening' ? '关闭麦克风' : '开启麦克风'}
        </Button>
        <Button variant="ghost" block onClick={() => { microphone.stop(); navigate(`/score/${targetScore.id}?mode=assess`); }}>
          进入《{targetScore.title}》实战音准测评<Icon name="arrow_forward" />
        </Button>
      </div>
    </ToolPage>
  );
};
