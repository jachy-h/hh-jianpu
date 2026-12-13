import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { Player } from '../adapters/audio/synth';
import ScoreView from '../components/ScoreView/ScoreView';
import { loadMyScores, loadMyScoresForPreview } from '../services/myScores';
import { SCORE_CATEGORIES } from '../services/scoreLibrary';
import { TIMBRE_CATALOG } from '../services/timbres';
import { HarmonicaDiagram } from '../components/InstrumentFollow/HarmonicaDiagram';
import { XiaoDiagram } from '../components/InstrumentFollow/XiaoDiagram';
import { findFollowNote, prepareFollowScore, type FollowNote } from '../utils/instrumentFollow';
import { HARMONICA_EXAMPLE } from '../utils/harmonicaFingering';
import { XIAO_EXAMPLE } from '../utils/xiaoFingering';
import './labs.css';
import './instrument-follow.css';

const LIBRARY_GROUPS = SCORE_CATEGORIES.map(category => ({
  id: category.id, name: category.name,
  scores: category.scores.map(score => ({
    id: `library:${category.id}:${score.id}`, title: score.name, source: score.source,
  })),
}));
const LIBRARY_SCORES = LIBRARY_GROUPS.flatMap(group => group.scores);
const EXAMPLES = {
  harmonica: { title: '认识第 5 孔', data: prepareFollowScore(HARMONICA_EXAMPLE) },
  xiao: { title: '洞箫基础练习', data: prepareFollowScore(XIAO_EXAMPLE) },
};
type InstrumentId = keyof typeof EXAMPLES;

type AuditionState = 'idle' | 'preparing' | 'playing' | 'error';

const InstrumentFollowPage: React.FC = () => {
  const [myScores, setMyScores] = useState(loadMyScores);
  const [directoryError, setDirectoryError] = useState<string | null>(null);
  const [selectedId, setSelectedId] = useState('');
  const [sideBySide, setSideBySide] = useState(false);
  const [instrument, setInstrument] = useState<InstrumentId>('harmonica');
  const example = EXAMPLES[instrument];
  const localScores = useMemo(() => myScores.map(score => ({
    id: `local:${score.id}`, title: score.title || '未命名曲谱', source: score.source,
  })), [myScores]);
  const selected = localScores.find(score => score.id === selectedId)
    ?? LIBRARY_SCORES.find(score => score.id === selectedId);
  const source = selected?.source;
  const chosen = useMemo(() => source === undefined ? null : prepareFollowScore(source), [source]);
  const { score, frames } = chosen?.score ? chosen : example.data;
  const [state, setState] = useState<AuditionState>('idle');
  const [note, setNote] = useState<FollowNote | null>(null);
  const playerRef = useRef<Player>();
  const generation = useRef(0);

  useEffect(() => {
    let current = 0;
    const refresh = () => {
      const request = ++current;
      void loadMyScoresForPreview().then(result => {
        if (current !== request) return;
        setMyScores(result.scores);
        setDirectoryError(result.directoryError);
      }).catch(() => {
        if (current === request) setDirectoryError('暂时无法读取本地曲谱。');
      });
    };
    refresh();
    window.addEventListener('focus', refresh);
    window.addEventListener('storage', refresh);
    return () => {
      current++;
      window.removeEventListener('focus', refresh);
      window.removeEventListener('storage', refresh);
    };
  }, []);

  useLayoutEffect(() => {
    generation.current++;
    playerRef.current?.stop();
    setNote(null);
    setState('idle');
  }, [instrument, score, selectedId]);

  useLayoutEffect(() => () => {
    generation.current++;
    playerRef.current?.dispose();
    playerRef.current = undefined;
  }, []);

  useLayoutEffect(() => {
    if (state !== 'playing') return;
    const request = generation.current;
    let frameId: number;
    let previous: FollowNote | null = null;
    const update = () => {
      if (request !== generation.current) return;
      const position = playerRef.current?.getPlaybackPosition();
      const next = position ? findFollowNote(frames, position.playbackBeat) : null;
      if (next !== previous) {
        previous = next;
        setNote(next);
      }
      frameId = requestAnimationFrame(update);
    };
    frameId = requestAnimationFrame(update);
    return () => cancelAnimationFrame(frameId);
  }, [frames, state]);

  const handlePlay = async () => {
    if (!score) return;
    const request = ++generation.current;
    try {
      const player = playerRef.current ??= instrument === 'harmonica'
        ? new Player({ instruments: TIMBRE_CATALOG.map(({ voice }) => voice), instrumentId: 'harmonica-c' }) : new Player();
      player.loadScore(score);
      player.setMetronomeEnabled(false);
      player.setVoiceMuted('lower', true);
      setState('preparing');
      let started = false;
      player.setStatusChangeCallback(status => {
        if (generation.current !== request) return;
        if (status === 'playing') {
          started = true;
          setState('playing');
        } else if (status === 'idle') {
          generation.current++;
          setNote(null);
          setState('idle');
        }
      });
      await player.play();
      if (request === generation.current && !started) throw new Error('试听未开始');
    } catch {
      if (request !== generation.current) return;
      generation.current++;
      playerRef.current?.stop();
      setNote(null);
      setState('error');
    }
  };

  const handleStop = () => {
    generation.current++;
    playerRef.current?.stop();
    setNote(null);
    setState('idle');
  };

  const handleInstrument = (next: InstrumentId) => {
    if (next === instrument) return;
    handleStop();
    playerRef.current?.dispose();
    playerRef.current = undefined;
    setInstrument(next);
  };

  const busy = state === 'preparing' || state === 'playing';
  return (
    <main className="labs-page instrument-follow-page">
      <header className="labs-header"><Link to="/labs">← 返回实验室</Link><span>HH JIANPU / LABS</span></header>
      <section className="labs-content">
        <div className="instrument-follow-intro">
          <div>
            <h1>乐器跟谱</h1>
            <p>边听简谱，边看每个音的指法。</p>
          </div>
          <div className="instrument-layout-controls" role="group" aria-label="练习布局">
            <button type="button" aria-pressed={!sideBySide} onClick={() => setSideBySide(false)}>上下布局</button>
            <button type="button" aria-pressed={sideBySide} onClick={() => setSideBySide(true)}>左右布局</button>
          </div>
        </div>

        <div className="instrument-follow-controls">
          <div className="instrument-field">
            <label htmlFor="instrument-select">选择乐器</label>
            <select id="instrument-select" value={instrument} onChange={event => {
              handleInstrument(event.target.value === 'xiao' ? 'xiao' : 'harmonica');
            }}>
              <option value="harmonica">C 调 · 12 孔半音阶口琴</option>
              <option value="xiao">八孔 G 调洞箫</option>
            </select>
          </div>
          <div className="instrument-field">
            <label htmlFor="instrument-score-select">选择曲谱</label>
            <select id="instrument-score-select" value={selected?.id ?? ''} onChange={event => {
              handleStop();
              setSelectedId(event.target.value);
            }}>
              <option value="">内置练习：{example.title}</option>
              {localScores.length > 0 && <optgroup label="我的谱子">
                {localScores.map(item => <option key={item.id} value={item.id}>{item.title}</option>)}
              </optgroup>}
              {LIBRARY_GROUPS.map(group => <optgroup key={group.id} label={group.name}>
                {group.scores.map(item => <option key={item.id} value={item.id}>{item.title}</option>)}
              </optgroup>)}
            </select>
          </div>
          <div className="instrument-follow-buttons" role="group" aria-label="曲谱试听">
            <button type="button" disabled={busy || !score} onClick={() => void handlePlay()}>播放试听</button>
            <button type="button" disabled={!busy} onClick={handleStop}>停止</button>
            <span role="status">{state === 'preparing' ? '正在准备试听…' : state === 'playing' ? '正在播放' : ''}</span>
          </div>
        </div>
        <div className="instrument-follow-notices">
          {directoryError && <p role="status">{directoryError} <Link to="/">我的谱子</Link></p>}
          {selectedId && !chosen?.score && <p role="alert">{chosen?.error ?? '所选曲谱已不可用。'} 已显示内置练习。</p>}
          {state === 'error' && <p role="alert">试听未开始，请检查音频或网络后重试。</p>}
        </div>

        <div className="instrument-follow-practice" data-layout={sideBySide ? 'side-by-side' : 'stacked'}>
          <section className="instrument-follow-sheet" aria-labelledby="instrument-follow-title">
            <h2 id="instrument-follow-title">{chosen?.score ? selected?.title : example.title}</h2>
            {score?.secondaryVoice && <p className="instrument-follow-note">这份曲谱有双声部，试听和指法只跟随上声部。</p>}
            {score && <div className="instrument-follow-score">
              <ScoreView key={selectedId || instrument} score={score} currentNoteIndex={note?.index ?? -1} measuresPerLine={2} compactHeader isPlaying={state === 'playing'} followResumeDelayMs={1800} />
            </div>}
          </section>

          <section className="instrument-follow-card" aria-labelledby="instrument-diagram-title">
            <h2 id="instrument-diagram-title">{instrument === 'harmonica' ? '口琴吹吸' : '洞箫指法'}</h2>
            {instrument === 'harmonica' ? (
              <HarmonicaDiagram note={note} playing={state === 'playing'} />
            ) : (
              <XiaoDiagram key={selectedId} note={note} playing={state === 'playing'} busy={busy} />
            )}
          </section>
        </div>
      </section>
    </main>
  );
};

export default InstrumentFollowPage;
