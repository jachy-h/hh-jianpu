import { LabHeader } from '../components/Labs/LabHeader';
import React, { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { parse, scheduleNotes } from '@hh-jianpu/core';
import { Player } from '../adapters/audio/synth';
import { SCORE_CATEGORIES } from '../services/scoreLibrary';
import { getStorageLocation } from '../services/storageLocation';
import { getFilesystemSyncError, loadMyScores, scanScoresFromFileSystem } from '../services/myScores';
import { PLAYBACK_INSTRUMENTS, SELECTABLE_TIMBRES, TIMBRE_ASSETS } from '../services/timbres';
import Select from '../components/ui/Select';
import { Badge, Button, Card } from '../components/ui/shadcn';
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
    <main className="lab-shell labs-page">
      <LabHeader title="音色" description="选择曲谱，试听钢琴、古典吉他和小提琴的实录音色。" />
      <section className="labs-content lab-body">
        <div className="timbre-score">
          <label htmlFor="timbre-preview-score">试听曲谱</label>
          <Select
            id="timbre-preview-score"
            value={selected?.id ?? ''}
            onChange={setSelectedId}
            disabled={!selected}
            placeholder="暂无本地曲谱 · 使用示例短句"
            options={[
              ...scores.map(score => ({ value: score.id, label: score.title || '未命名曲谱', group: '我的谱子' })),
              ...LIBRARY_GROUPS.flatMap(group => group.scores.map(score => ({
                value: score.id, label: score.title, group: group.name,
              }))),
            ]}
          />
        </div>
        {directoryError && <p role="status">{directoryError} <Link to="/">前往我的谱子检查存储位置</Link></p>}
        <ul className="timbre-grid">
          {SELECTABLE_TIMBRES.map(instrument => {
            const active = activeId === instrument.voice.id;
            const action = active ? '停止' : '试听';
            return (
              <Card asChild key={instrument.voice.id}><li className="timbre-card">
                <div className={instrument.image ? 'timbre-picture' : 'timbre-picture timbre-picture-plain'}>
                  {instrument.image && <img src={`${TIMBRE_ASSETS}${instrument.image}.jpg`} alt="" width="512" height="512" />}
                  <Button
                    size={null}
                    type="button"
                    className="timbre-preview"
                    aria-label={`${action}${instrument.voice.label}`}
                    aria-pressed={active}
                    onClick={() => void handlePreview(instrument.voice.id)}
                  >
                    <span aria-hidden="true">{active ? '■' : '▶'}</span> {action}
                  </Button>
                </div>
                <div className="timbre-card-caption">
                  <h2>{instrument.voice.label}</h2>
                  <Badge>{instrument.source}{instrument.detail && ` · ${instrument.detail}`}</Badge>
                </div>
              </li></Card>
            );
          })}
        </ul>
        {error && <p role="alert">{error}</p>}
      </section>
    </main>
  );
};

export default TimbreLabPage;
