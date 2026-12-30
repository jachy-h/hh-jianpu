import { AccordionPanel } from '../components/ui/Accordion';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Pause, Play, Repeat, Square, Volume2 } from 'lucide-react';
import { createPlaybackMeasures, generateAccompaniment, parse, type AccompanimentStyle, type PlaybackStatus } from '@hh-jianpu/core';
import { LabHeader } from '../components/Labs/LabHeader';
import ScoreView from '../components/ScoreView/ScoreView';
import Select from '../components/ui/Select';
import { Button, Textarea } from '../components/ui/shadcn';
import { SCORE_CATEGORIES } from '../services/scoreLibrary';
import { loadMyScoresForPreview } from '../services/myScores';
import { LabAudio, type Parts } from '../features/accompaniment/audio';
import { addPartSpace, partMarks } from '../features/accompaniment/PartMarks';
import { ACCOMPANIMENT_DESCRIPTION, ACCOMPANIMENT_TITLE, COPY, MODES, STYLES, type ListenMode } from '../features/accompaniment/config';
import './labs.css';
import './accompaniment-lab.css';

const library = SCORE_CATEGORIES.flatMap(group => group.scores.map(item => ({
  value: group.id + '/' + item.id, label: item.name, group: group.name, source: item.source,
})));
const initial = library.find(item => item.value === 'examples/l_nrsry0000005') ?? library[0];

const AccompanimentLabPage: React.FC = () => {
  const [scores, setScores] = useState(library);
  const [chosen, setChosen] = useState(initial.value);
  const [custom, setCustom] = useState('');
  const [style, setStyle] = useState<AccompanimentStyle>('guzheng');
  const [mode, setMode] = useState<ListenMode>('mix');
  const [volume, setVolume] = useState(60);
  const [speed, setSpeed] = useState(1);
  const [loop, setLoop] = useState(false);
  const [occurrence, setOccurrence] = useState(0);
  const [active, setActive] = useState(-1);
  const [status, setStatus] = useState<PlaybackStatus>('idle');
  const [loading, setLoading] = useState(false);
  const [preview, setPreview] = useState(false);
  const [failure, setFailure] = useState('');
  const [directoryError, setDirectoryError] = useState<string | null>(null);
  const player = useRef<LabAudio | null>(null);
  const request = useRef(0);
  const current = scores.find(s => s.value === chosen);
  const source = current?.source ?? custom;
  const { score, errors } = useMemo(() => parse(source), [source]);
  const problem = score?.secondaryVoice ? COPY.duet : errors[0]?.message ||
    (!score?.measures.some(m => m.notes.some(n => n.type === 'note' && !n.isGrace)) ? COPY.empty : '');
  const parts = useMemo(() => Object.fromEntries(STYLES.map(({ id }) =>
    [id, score && !problem ? generateAccompaniment(score, id) : []])) as Parts, [score, problem]);
  const notes = parts[style];
  const bars = useMemo(() => score && !problem ? createPlaybackMeasures(score, null) : [], [score, problem]);
  const excerpt = bars[Math.min(3, bars.length - 1)]?.endBeat ?? 0;
  const now = bars[occurrence];
  const silentBar = !notes.some(note => note.occurrence === occurrence);
  const marks = useMemo(() => partMarks(bars, notes, occurrence), [bars, notes, occurrence]);
  const readPosition = useCallback(() => player.current?.position() ?? null, []);
  const instrument = STYLES.find(item => item.id === style)!;
  const bpm = (score?.metadata.tempo ?? 120) * speed;

  const caption = () => {
    if (failure) return failure;
    if (loading) return COPY.preparing;
    if (preview) return instrument.name + ' · ' + COPY.sample;
    if (problem) return problem;
    if (!notes.length) return COPY.silence;
    if (active >= 0 && now) return `第 ${now.measureNumber} 小节${silentBar ? ' · ' + COPY.silenceBar : ''}`;
    return `口琴主旋律 · 第 ${notes[0].measureNumber} 小节进入伴奏`;
  };

  const reset = useCallback(() => {
    request.current++;
    setStatus('idle');
    setLoading(false);
    setActive(-1);
    setOccurrence(0);
    setPreview(false);
    setFailure('');
  }, []);
  useEffect(() => {
    let disposed = false;
    void loadMyScoresForPreview().then(result => {
      if (disposed) return;
      setDirectoryError(result.directoryError);
      setScores([...library, ...result.scores.map(s => ({
        value: 'local/' + s.id, label: s.title, source: s.source, group: '我的谱子',
      }))]);
    });
    return () => {
      disposed = true;
      request.current = -1;
      player.current?.dispose();
      player.current = null;
    };
  }, []);
  useEffect(() => { player.current?.mix(mode, volume / 100); }, [mode, volume]);

  const handleStop = () => {
    player.current?.stop();
    reset();
  };
  const handlePlay = async (sample = false) => {
    const audio = player.current ??= new LabAudio(reset, index => {
      setActive(index);
      setOccurrence(player.current?.position()?.occurrence ?? 0);
    });
    if (!sample && status === 'playing') { audio.pause(); setStatus('paused'); return; }
    if (!sample && status === 'paused') { audio.resume(); setStatus('playing'); return; }
    const token = ++request.current;
    setFailure('');
    setLoading(true);
    setPreview(sample);
    audio.mix(mode, volume / 100);
    try {
      await audio.play(sample ? null : score, parts, style, bpm, loop);
      if (token === request.current && !sample) setStatus('playing');
    } catch {
      if (token === request.current) { handleStop(); setFailure(COPY.failed); }
    } finally {
      if (token === request.current) setLoading(false);
    }
  };
  const handleStyle = async (id: AccompanimentStyle) => {
    if (preview) handleStop();
    setFailure('');
    if (status === 'idle') { setStyle(id); return; }
    const token = ++request.current;
    setLoading(true);
    try {
      await player.current?.switchTo(id);
      if (token === request.current) setStyle(id);
    } catch {
      if (token === request.current) setFailure(COPY.failed);
    } finally {
      if (token === request.current) setLoading(false);
    }
  };

  return <main className="labs-page lab-shell accompaniment">
    <LabHeader title={ACCOMPANIMENT_TITLE} description={ACCOMPANIMENT_DESCRIPTION} actions={
      <Select ariaLabel="选择曲谱" className="ac-score-picker" value={chosen}
        options={[{ value: 'custom', label: '粘贴简谱' }, ...scores]}
        onChange={value => { handleStop(); setChosen(value); }} />
    } />
    <div className="labs-content lab-body">
      {directoryError && <p role="status" className="text-sm text-secondary">{directoryError}</p>}
      {chosen === 'custom' && <Textarea aria-label="单声部简谱" placeholder={COPY.placeholder} value={custom}
        className="mb-4 font-mono" rows={4} onChange={e => { handleStop(); setCustom(e.target.value); }} />}
      <div className="ac-options" role="group" aria-label="伴奏乐器">
        {STYLES.map(item => <Button key={item.id} variant="unstyled" aria-pressed={item.id === style} disabled={loading}
          onClick={() => void handleStyle(item.id)}>
          <span>{item.name}</span><small>{item.detail}</small>
          <svg className="ac-phrase" viewBox="0 0 100 36" aria-hidden="true">
            {[6, 18, 30].map(y => <path key={y} d={`M0 ${y}H100`} stroke="currentColor" opacity=".12" />)}
            {excerpt > 0 && parts[item.id].filter(n => n.startBeat < excerpt).map((n, index) =>
              <rect key={index} x={100 * n.startBeat / excerpt} y={31 - (n.midi - 36) * 0.81}
                width={Math.max(2, 98 * n.durationBeats / excerpt)} height="3" rx="1.5" fill="currentColor" />)}
          </svg>
        </Button>)}
      </div>
      <div className="ac-hint">
        <span key={style} className="hh-panel-enter">{instrument.hint}</span>
        <Button size="sm" variant="ghost" disabled={loading || status !== 'idle'}
          onClick={() => preview ? handleStop() : void handlePlay(true)}>
          <Volume2 size={15} />{preview ? '停止试听' : COPY.sample}
        </Button>
      </div>
      <section className="ac-stage" aria-label="伴奏试听">
        <div className="ac-controls">
          <div className="flex items-center gap-1">
            <Button disabled={!!problem || loading || preview} onClick={() => void handlePlay()}>
              {status === 'playing' ? <Pause size={16} /> : <Play size={16} />}
              {status === 'playing' ? '暂停' : status === 'paused' ? '继续' : '播放'}
            </Button>
            <Button variant="ghost" size="icon" aria-label="停止" disabled={!loading && !preview && status === 'idle'}
              onClick={handleStop}><Square size={15} /></Button>
            <Button variant="ghost" size="icon" aria-label="循环" disabled={loading} aria-pressed={loop}
              onClick={() => { setLoop(!loop); player.current?.setLoop(!loop); }}><Repeat size={17} /></Button>
          </div>
          <div role="group" aria-label="听法" className="ac-modes">
            {(Object.keys(MODES) as ListenMode[]).map(key => <Button key={key} size="sm" variant="ghost"
              aria-pressed={mode === key} onClick={() => setMode(key)}>{MODES[key]}</Button>)}
          </div>
          <label>速度
            <Select ariaLabel="速度" disabled={loading} className="w-24" value={String(speed)}
              options={[0.5, 0.75, 1, 1.25, 1.5, 2].map(n => ({ value: String(n), label: n + '×' }))}
              onChange={value => { setSpeed(Number(value)); if (!preview) player.current?.setSpeed(Number(value) * (score?.metadata.tempo ?? 120)); }} />
          </label>
          <label>伴奏音量<input type="range" min={0} max={100} value={volume} onChange={e => setVolume(Number(e.target.value))} />{volume}%</label>
        </div>
        <div className="ac-caption" role="status">
          <span>{caption()}</span>
          <span className="ac-key">{instrument.name} · {COPY.legend}</span>
        </div>
        <div className="ac-sheet">
          {score && !problem && <ScoreView key={chosen} score={score} currentNoteIndex={active}
            layoutMode="time" noteFontSize={23} timeCursorBottomOffset={27} compactHeader respectSourceLineBreaks playbackStatus={status} isPlaying={status === 'playing'}
            readPlaybackPosition={readPosition} layoutTransform={addPartSpace} notationOverlay={marks} />}
        </div>
      </section>
      <AccordionPanel className="ac-credits" title="音源与许可">
        <p>古筝 · <a href="https://freesound.org/people/Pufermufin/sounds/396868/">Pufermufin</a>（CC0） · 古琴 · <a href="https://freesound.org/people/RafaelCaro/sounds/176266/">RafaelCaro</a>（<a href="https://creativecommons.org/licenses/by/4.0/">CC BY 4.0</a>）</p>
        <p>民乐采样取自公开实录预览，经过切分、滤波、校音和响度调整，古琴按各弦实录的泛音补充渐弱余响。钢琴与古典吉他使用 JPW 音色。</p>
      </AccordionPanel>
    </div>
  </main>;
};

export default AccompanimentLabPage;
