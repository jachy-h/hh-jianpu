import LoadingNote from '../components/ui/LoadingNote';
import { createTimbrePlayer } from '../services/timbrePlayer';
import { LabHeader } from '../components/Labs/LabHeader';
import React, { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { Pause, Play } from 'lucide-react';
import { parse, scheduleNotes } from '@hh-jianpu/core';
import type { Player } from '../adapters/audio/synth';
import { SCORE_CATEGORIES } from '../services/scoreLibrary';
import { getStorageLocation } from '../services/storageLocation';
import { getFilesystemSyncError, loadMyScores, scanScoresFromFileSystem } from '../services/myScores';
import { families, presets } from '../services/labTimbres';
import Select from '../components/ui/Select';
import { Button, Input } from '../components/ui/shadcn';
import './labs.css';
import './timbre-lab.css';

const DEFAULT_PHRASE = 'Q 1/ 2/ 3 5 - | 6/ 5/ 3 2 - | 1 - - - |';
const LIBRARY_GROUPS = SCORE_CATEGORIES.map(category => ({
  name: category.name,
  id: category.id,
  scores: category.scores.map(score => ({
    id: `library:${category.id}:${score.id}`, title: score.name, source: score.source,
  })),
}));
const LIBRARY_SCORES = LIBRARY_GROUPS.flatMap(group => group.scores);

const TimbreLabPage: React.FC = () => {
  const [chosen, setChosen] = useState(presets[0]);
  const preset = chosen.voice.id;
  const [query, setQuery] = useState('');
  const matches = presets.filter(p => [p.number, p.label, p.name, p.family]
    .some(text => text.toLowerCase().includes(query.trim().toLowerCase())));
  const [scores, setScores] = useState(loadMyScores);
  const [selectedId, setSelectedId] = useState(() => scores[0]?.id ?? '');
  const selected = scores.find(score => score.id === selectedId)
    ?? LIBRARY_SCORES.find(score => score.id === selectedId)
    ?? scores[0] ?? LIBRARY_SCORES[0];
  const [directoryError, setDirectoryError] = useState<string | null>(null);
  const [preview, setPreview] = useState<{ id: string; status: 'loading' | 'playing' | 'paused' } | null>(null);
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
    const disposePreview = () => {
      request.current++;
      playerRef.current?.dispose();
      playerRef.current = null;
    };
    return () => {
      mounted = false;
      window.removeEventListener('focus', refresh);
      window.removeEventListener('storage', refreshCache);
      disposePreview();
    };
  }, []);

  useEffect(() => {
    request.current++;
    playerRef.current?.stop();
    setPreview(null);
    setError('');
  }, [selected?.id, selected?.source, preset]);

  const handlePreview = async (id: string) => {
    const isCurrent = preview?.id === id;
    if (isCurrent && preview.status === 'loading') return;
    const token = isCurrent ? request.current : ++request.current;
    let player = playerRef.current;
    if (!player) {
      player = createTimbrePlayer();
      player.setMetronomeEnabled(false);
      playerRef.current = player;
    }
    setError('');
    try {
      if (isCurrent && player.status === 'playing') {
        player.pause();
        return;
      }
      if (isCurrent && player.status === 'paused') {
        setPreview({ id, status: 'loading' });
        await player.play();
        return;
      }
      player.stop();
      setPreview(null);
      const { score, errors } = parse(selected?.source ?? DEFAULT_PHRASE);
      if (!score || !scheduleNotes(score, score.metadata.tempo).length) {
        setError(errors[0]?.message ?? '这份曲谱没有可试听的音符。');
        return;
      }
      player.setInstrument(id);
      player.loadScore(score);
      player.setStatusChangeCallback(status => {
        if (request.current === token) setPreview(status === 'idle' ? null : { id, status });
      });
      setPreview({ id, status: 'loading' });
      await player.play();
    } catch {
      if (request.current !== token) return;
      player.stop();
      setPreview(null);
      setError('试听失败，请重试。');
    }
  };

  const previewAction = (id: string) => {
    if (preview?.id !== id) return '试听';
    if (preview.status === 'loading') return '加载中';
    return preview.status === 'playing' ? '暂停' : '继续';
  };

  const jpwAction = previewAction(preset);
  return (
    <main className="lab-shell labs-page">
      <LabHeader actions={<Link className="text-sm text-link hover:underline" to="/labs/folk">民乐符号 ↗</Link>} title="音色" description="增强版 SF2 · 16 类乐器与音效 · 128 种音色" />
      <section className="labs-content lab-body timbre-browser">
        <div className="timbre-toolbar">
          <div className="timbre-score">
            <label htmlFor="tone-search">搜索音色</label>
            <Input id="tone-search" type="search" value={query} placeholder="名称、类别或编号"
              onChange={event => setQuery(event.target.value)} />
          </div>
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
          <Button type="button" disabled={jpwAction === '加载中'} onClick={() => void handlePreview(preset)}>
            {jpwAction === '加载中' ? <LoadingNote small /> : jpwAction === '暂停' ? <Pause size={16} /> : <Play size={16} />}
            {jpwAction === '加载中' ? jpwAction : [jpwAction, chosen.number, chosen.label].join(' ')}
          </Button>
        </div>
        {directoryError && <p role="status">{directoryError} <a href="/">检查存储位置</a></p>}
        {error && <p role="alert">{error}</p>}
        {!matches.length && <p role="status">没有匹配的音色，请更换名称或编号。</p>}
        <div className="tone-families" role="radiogroup" aria-label="增强版 SF2 音色">
          {families.map(family => {
            const items = matches.filter(item => item.family === family);
            return items.length > 0 && (
              <section key={family}>
                <h2>{family}</h2>
                {items.map(item => (
                  <label key={item.number} title={item.name}>
                    <input type="radio" name="lab-tone" checked={chosen === item}
                      onChange={() => setChosen(item)} />
                    <span>{item.number}</span>{item.label}
                  </label>
                ))}
              </section>
            );
          })}
        </div>
      </section>
    </main>
  );
};

export default TimbreLabPage;
