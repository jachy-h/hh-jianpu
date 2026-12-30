import React, { useEffect, useMemo, useRef, useState } from 'react';
import { parse, type KeyName } from '@hh-jianpu/core';
import { LabHeader } from '../components/Labs/LabHeader';
import ScoreView from '../components/ScoreView/ScoreView';
import { Button } from '../components/ui/shadcn';
import { Select } from '../components/ui/Select';
import { createClipAnalyzer, decodeClip } from '../features/melody-lab/audio';
import {
  KEYS, makeDraft, MAX_TEMPO, MIN_TEMPO, SAMPLE_RATE, type BeatGrid, type Transcription,
} from '../features/melody-lab/transcription';
import { createMyScore } from '../services/myScores';
import { myScorePath } from '../services/scoreRoutes';
import './melody-lab.css';

const WAVE_BARS = 108;

function waveform(samples: Float32Array) {
  const bars = Array.from({ length: WAVE_BARS }, (_, index) => {
    let peak = 0;
    const end = Math.floor((index + 1) * samples.length / WAVE_BARS);
    for (let i = Math.floor(index * samples.length / WAVE_BARS); i < end; i += 16) {
      peak = Math.max(peak, Math.abs(samples[i]));
    }
    return peak;
  });
  const max = Math.max(0.05, ...bars);
  return bars.map(peak => Math.max(4, 96 * Math.sqrt(peak / max)));
}

function formatTime(seconds: number) {
  const tenths = Math.round(seconds * 10);
  return Math.floor(tenths / 600) + ':' + ((tenths % 600) / 10).toFixed(1).padStart(4, '0');
}

const MelodyLabPage: React.FC = () => {
  const audio = useRef<HTMLAudioElement>(null);
  const modelInput = useRef<HTMLInputElement>(null);
  const job = useRef<AbortController | null>(null);
  const [analyzer] = useState(createClipAnalyzer);
  const [file, setFile] = useState<File>();
  const [model, setModel] = useState<File>();
  const [audioUrl, setAudioUrl] = useState('');
  const [result, setResult] = useState<Transcription>();
  const [grid, setGrid] = useState<BeatGrid>();
  const [key, setKey] = useState<KeyName>('C');
  const [progress, setProgress] = useState<number>();
  const [error, setError] = useState('');
  const [bars, setBars] = useState<number[]>([]);
  const [duration, setDuration] = useState(0);
  const [time, setTime] = useState(0);
  const [elapsed, setElapsed] = useState(0);
  const [usedModel, setUsedModel] = useState('');
  const busy = progress !== undefined;
  const title = file?.name.replace(/\.[^.]+$/, '') || '听歌识谱初稿';

  useEffect(() => () => {
    job.current?.abort();
    analyzer.dispose();
  }, [analyzer]);
  useEffect(() => {
    if (!file) return;
    const url = URL.createObjectURL(file);
    setAudioUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [file]);

  const draft = useMemo(
    () => result && grid ? makeDraft(result.notes, grid, key, title) : null,
    [result, grid, key, title],
  );
  const parsed = useMemo(() => draft ? parse(draft.source) : null, [draft]);

  function clearResult() {
    setError('');
    setResult(undefined);
    setGrid(undefined);
  }

  async function handleAnalyze() {
    if (!file || job.current) return;
    const request = new AbortController();
    job.current = request;
    const started = performance.now();
    clearResult();
    setProgress(0);
    try {
      const samples = await decodeClip(file);
      request.signal.throwIfAborted();
      setBars(waveform(samples));
      setDuration(samples.length / SAMPLE_RATE);
      if (model && model.size > 250 * 1024 * 1024) throw new Error('请选择小于 250 MB 的 RMVPE 模型。');
      const weights = await model?.arrayBuffer();
      const analysis = await analyzer.analyze({ samples, model: weights }, request.signal, setProgress);
      if (!analysis.notes.length) {
        setError('没有识别到清晰的旋律。请试一段主唱更突出的音频。');
        return;
      }
      setElapsed((performance.now() - started) / 1000);
      setUsedModel(model ? 'RMVPE' : 'Basic Pitch');
      setResult(analysis);
      setGrid(analysis.grid);
      setKey(analysis.key);
    } catch (failure) {
      if (!request.signal.aborted) setError(failure instanceof Error ? failure.message : '识谱失败，请重试。');
    } finally {
      if (job.current === request) {
        job.current = null;
        setProgress(undefined);
      }
    }
  }

  function handleCancel() {
    job.current?.abort();
    job.current = null;
    setProgress(undefined);
  }

  async function seek(seconds: number, play = false) {
    const player = audio.current;
    if (!player || !Number.isFinite(player.duration)) return;
    player.currentTime = Math.min(player.duration, Math.max(0, seconds));
    setTime(player.currentTime);
    if (play) {
      try {
        await player.play();
      } catch {
        setError('无法回听原音，请使用音频播放按钮重试。');
      }
    }
  }

  function handleOpenEditor() {
    if (!draft || !parsed?.score || parsed.errors.length) return;
    try {
      const score = createMyScore(draft.source, title);
      window.location.assign(myScorePath(score.id));
    } catch {
      setError('无法保存曲谱。请检查浏览器存储空间后重试。');
    }
  }

  return (
    <main className="lab-shell melody-lab">
      <LabHeader title="听歌识谱" />
      <div className="lab-body melody-lab-workspace">
        <section className="melody-lab-input" aria-labelledby="melody-input-title">
          <h2 id="melody-input-title">原音</h2>
          <p>选择带伴奏的歌曲音频，初稿按 4/4 拍生成。音频只在这台设备上处理。</p>
          <label className="melody-lab-file">
            <span>选择音频</span>
            <input type="file" accept="audio/*,.mp3,.wav,.m4a,.flac,.ogg" disabled={busy} onChange={event => {
              setFile(event.currentTarget.files?.[0]);
              clearResult();
              setDuration(0);
              setTime(0);
              setBars([]);
            }} />
          </label>
          {file && audioUrl && (
            <audio ref={audio} key={audioUrl} src={audioUrl} aria-label="原音播放" controls preload="metadata"
              onTimeUpdate={() => setTime(audio.current?.currentTime ?? 0)} />
          )}
          {duration > 0 && (
            <div className="melody-lab-track">
              <div className="melody-lab-wave" aria-hidden="true">
                {bars.map((height, index) => <i key={index} style={{ height: height + '%' }} />)}
                {grid && <span className="melody-lab-downbeat" style={{ left: grid.firstBeat / duration * 100 + '%' }} />}
                <span className="melody-lab-cursor" style={{ left: time / duration * 100 + '%' }} />
              </div>
              <input aria-label="定位原音时间" type="range" min="0" max={duration} step="0.01"
                value={Math.min(time, duration)} onChange={event => void seek(event.currentTarget.valueAsNumber)} />
              <div className="melody-lab-time"><span>{formatTime(time)}</span><span>{formatTime(duration)}</span></div>
            </div>
          )}
          <details className="melody-lab-model">
            <summary>识别模型</summary>
            <p>默认使用 Basic Pitch。选择本地 RMVPE ONNX 模型可做主唱识别对照。{' '}
              <a href="https://huggingface.co/lj1995/VoiceConversionWebUI/blob/main/rmvpe.onnx" target="_blank" rel="noreferrer">模型文件</a>
            </p>
            <label>RMVPE 模型文件
              <input ref={modelInput} type="file" accept=".onnx" disabled={busy} onChange={event => {
                setModel(event.currentTarget.files?.[0]);
              }} />
            </label>
            {model && <Button type="button" variant="outline" disabled={busy} onClick={() => {
              if (modelInput.current) modelInput.current.value = '';
              setModel(undefined);
            }}>恢复 Basic Pitch</Button>}
          </details>
          <div className="melody-lab-actions">
            <Button type="button" disabled={!file || busy} onClick={() => void handleAnalyze()}>
              {busy ? '正在识谱…' : '生成简谱'}
            </Button>
            {busy && <Button type="button" variant="outline" onClick={handleCancel}>取消</Button>}
          </div>
          {busy && <progress aria-label="本地识谱进度" max={1} value={progress || undefined} />}
          {error && <p className="melody-lab-error" role="alert">{error}</p>}
        </section>
        <section className="melody-lab-score" aria-labelledby="melody-score-title">
          <div className="melody-lab-score-heading">
            <div>
              <h2 id="melody-score-title">主唱简谱初稿</h2>
              {draft && <p aria-live="polite">{usedModel} · {draft.measures} 小节 · 用时 {elapsed.toFixed(1)} 秒 · 点音符回听原音</p>}
            </div>
            {draft && <Button type="button" variant="outline" onClick={handleOpenEditor} disabled={!!parsed?.errors.length}>作为新谱打开</Button>}
          </div>
          {result && grid ? (
            <>
              <div className="melody-lab-calibration">
                <label>速度 <span>{grid.tempo} BPM</span>
                  <input type="range" min={MIN_TEMPO} max={MAX_TEMPO} value={grid.tempo}
                    onChange={event => setGrid({ ...grid, tempo: event.currentTarget.valueAsNumber })} />
                </label>
                <label>小节第一拍 <span>{grid.firstBeat.toFixed(2)} 秒</span>
                  <input type="range" min="0" max={duration} step="0.01" value={Math.min(grid.firstBeat, duration)}
                    onChange={event => setGrid({ ...grid, firstBeat: event.currentTarget.valueAsNumber })} />
                </label>
                <Button type="button" variant="outline" onClick={() => setGrid({ ...grid, firstBeat: Math.min(time, duration) })}>用播放头定第一拍</Button>
                <div>
                  <span>调号</span>
                  <Select ariaLabel="调号" value={key} onChange={setKey}
                    options={KEYS.map(item => ({ value: item, label: '1=' + item }))} />
                </div>
                <Button type="button" variant="outline" onClick={() => { setGrid(result.grid); setKey(result.key); }}>恢复自动估计</Button>
              </div>
              {parsed?.score && draft && !parsed.errors.length ? (
                <div className="melody-lab-notation">
                  <ScoreView score={parsed.score} currentNoteIndex={-1} compactHeader
                    onSourceRangeSelect={range => {
                      const cue = draft.cues.find(item => item.from < range.to && item.to > range.from);
                      if (cue) void seek(cue.time, true);
                    }} />
                </div>
              ) : <p className="melody-lab-empty">当前设置下没有可用的小节。请调整速度或第一拍。</p>}
            </>
          ) : <p className="melody-lab-empty">生成后可在这里对照原音、校准节拍。</p>}
        </section>
      </div>
    </main>
  );
};

export default MelodyLabPage;
