import React, { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { parse, scheduleNotes } from '@hh-jianpu/core';
import { Player } from '../adapters/audio/synth';
import { SCORE_CATEGORIES } from '../services/scoreLibrary';
import { getStorageLocation } from '../services/storageLocation';
import { getFilesystemSyncError, loadMyScores, scanScoresFromFileSystem } from '../services/myScores';
import { PLAYBACK_INSTRUMENTS, SELECTABLE_TIMBRES, TIMBRE_ASSETS } from '../services/timbres';
import './labs.css';
import './timbre-lab.css';

const DEFAULT_PHRASE = 'Q 1/ 2/ 3/ 5/ 6/ 5/ 3/ 1/ |';

const LIBRARY_GROUPS = SCORE_CATEGORIES.map(category => ({
  name: category.name,
  id: category.id,
  scores: category.scores.map(score => ({
    id: `library:${category.id}:${score.id}`, title: score.name, source: score.source,
  })),
}));
const LIBRARY_SCORES = LIBRARY_GROUPS.flatMap(group => group.scores);

const TimbreLabPage: React.FC = () => {
  const [scores, setScores] = useState(loadMyScores);
  const [selectedId, setSelectedId] = useState(() => scores[0]?.id ?? '');
  const selected = scores.find(score => score.id === selectedId)
    ?? LIBRARY_SCORES.find(score => score.id === selectedId)
    ?? scores[0] ?? LIBRARY_SCORES[0];
  const [directoryError, setDirectoryError] = useState<string | null>(null);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [error, setError] = useState('');
  const playerRef = useRef<Player | null>(null);
  const request = useRef(0);

  useEffect(() => {
    let mounted = true;
    let scanning = false;
    const refreshCache = () => setScores(loadMyScores());
    const refresh = async () => {
      refreshCache();
      if (scanning) return;
      scanning = true;
      try {
        if ((await getStorageLocation()).type === 'fileSystem' && mounted) {
          await scanScoresFromFileSystem();
          if (mounted) {
            refreshCache();
            setDirectoryError(getFilesystemSyncError());
          }
        } else if (mounted) setDirectoryError(null);
      } catch {
        if (mounted) setDirectoryError('无法读取本地存储位置。');
      } finally {
        scanning = false;
      }
    };
    void refresh();
    window.addEventListener('focus', refresh);
    window.addEventListener('storage', refreshCache);
    return () => {
      mounted = false;
      window.removeEventListener('focus', refresh);
      window.removeEventListener('storage', refreshCache);
      request.current = -1;
      playerRef.current?.dispose();
      playerRef.current = null;
    };
  }, []);

  useEffect(() => {
    request.current++;
    playerRef.current?.stop();
    setActiveId(null);
    setError('');
  }, [selected?.id, selected?.source]);

  const handlePreview = async (id: string) => {
    const token = ++request.current;
    let player = playerRef.current;
    if (!player) {
      player = new Player({ instruments: PLAYBACK_INSTRUMENTS });
      player.setMetronomeEnabled(false);
      playerRef.current = player;
    }
    player.stop();
    setActiveId(null);
    setError('');
    if (activeId === id) return;
    try {
      const { score, errors } = parse(selected?.source ?? DEFAULT_PHRASE);
      if (!score || !scheduleNotes(score, score.metadata.tempo).length) {
        setError(errors[0]?.message ?? '这份曲谱没有可试听的音符。');
        return;
      }
      player.setInstrument(id);
      player.loadScore(score);
      player.setStatusChangeCallback(status => {
        if (request.current === token && status === 'idle') setActiveId(null);
      });
      setActiveId(id);
      await player.play();
    } catch {
      if (request.current !== token) return;
      player.stop();
      setActiveId(null);
      setError('试听失败，请重试。');
    }
  };

  return (
    <main className="labs-page">
      <header className="labs-header"><Link to="/labs">← 返回实验室</Link><span>HH JIANPU / LABS</span></header>
      <section className="labs-content timbre-content">
        <div className="labs-intro">
          <h1>音色</h1>
          <div>选择本地曲谱，试听钢琴、古典吉他和小提琴的实录音色。</div>
        </div>
        <label className="timbre-score">
          试听曲谱
          <select value={selected?.id ?? ''} onChange={event => setSelectedId(event.target.value)} disabled={!selected}>
            {!selected && <option value="">暂无本地曲谱 · 使用示例短句</option>}
            {scores.length > 0 && <optgroup label="我的谱子">
              {scores.map(score => <option key={score.id} value={score.id}>{score.title || '未命名曲谱'}</option>)}
            </optgroup>}
            {LIBRARY_GROUPS.map(group => <optgroup key={group.id} label={group.name}>
              {group.scores.map(score => <option key={score.id} value={score.id}>{score.title}</option>)}
            </optgroup>)}
          </select>
        </label>
        {directoryError && <p role="status">{directoryError} <Link to="/">前往我的谱子检查存储位置</Link></p>}
        <ul className="timbre-grid">
          {SELECTABLE_TIMBRES.map(instrument => {
            const active = activeId === instrument.voice.id;
            const action = active ? '停止' : '试听';
            return (
              <li className="timbre-card" key={instrument.voice.id}>
                <div className={instrument.image ? 'timbre-picture' : 'timbre-picture timbre-picture-plain'}>
                  {instrument.image && <img src={`${TIMBRE_ASSETS}${instrument.image}.jpg`} alt="" width="512" height="512" />}
                  <button
                    type="button"
                    className="timbre-preview"
                    aria-label={`${action}${instrument.voice.label}`}
                    aria-pressed={active}
                    onClick={() => void handlePreview(instrument.voice.id)}
                  >
                    <span aria-hidden="true">{active ? '■' : '▶'}</span> {action}
                  </button>
                </div>
                <div className="timbre-card-caption">
                  <h2>{instrument.voice.label}</h2>
                  <span className="timbre-card-tuning">{instrument.source}{instrument.detail && ` · ${instrument.detail}`}</span>
                </div>
              </li>
            );
          })}
        </ul>
        {error && <p role="alert">{error}</p>}
      </section>
    </main>
  );
};

export default TimbreLabPage;
