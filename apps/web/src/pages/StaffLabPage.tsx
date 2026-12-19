import { LabHeader } from '../components/Labs/LabHeader';
import Select from '../components/ui/Select';
import { Button, Textarea } from '../components/ui/shadcn';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { PlaybackPosition, PlaybackStatus } from '@hh-jianpu/core';
import { Player } from '../adapters/audio/synth';
import { STAFF_LAB_COPY, STAFF_LAB_DESCRIPTION, STAFF_LAB_TITLE, STAFF_SAMPLES } from '../features/staff-lab/config';
import { readStaffSource } from '../features/staff-view/model';
import type { StaffLayoutMode } from '../features/staff-view/time-layout';
import StaffScore from '../features/staff-view/StaffScore';
import './labs.css';
import './staff-lab.css';

const StaffLabPage: React.FC = () => {
  const [sampleId, setSampleId] = useState(STAFF_SAMPLES[0]?.id ?? '');
  const [customSource, setCustomSource] = useState('');
  const [compare, setCompare] = useState(false);
  const [mode, setMode] = useState<StaffLayoutMode>('natural');
  const [ready, setReady] = useState(false);
  const [status, setStatus] = useState<PlaybackStatus>('idle');
  const [preparing, setPreparing] = useState(false);
  const [audioFailed, setAudioFailed] = useState(false);
  const [activeIndex, setActiveIndex] = useState(-1);
  const playerRef = useRef<Player | null>(null);
  const pausedPosition = useRef<PlaybackPosition | null>(null);
  const readPosition = useCallback(() =>
    pausedPosition.current ?? playerRef.current?.getPlaybackPosition() ?? null, []);
  const playRequest = useRef(0);
  const sample = STAFF_SAMPLES.find(value => value.id === sampleId);
  const source = sample?.source ?? customSource;
  const result = useMemo(() => readStaffSource(source), [source]);
  const score = result.model?.score;

  useEffect(() => () => {
    playRequest.current++;
    const player = playerRef.current;
    if (player) {
      player.setNoteHighlightCallback(() => {});
      player.setStatusChangeCallback(() => {});
      player.dispose();
      playerRef.current = null;
    }
  }, []);

  const handleStop = () => {
    playRequest.current++;
    playerRef.current?.stop();
    setPreparing(false);
    setAudioFailed(false);
  };

  const handleSourceChange = (nextSource: string) => {
    handleStop();
    if (nextSource !== source) setReady(false);
  };

  const handlePlay = async () => {
    if (!score || !ready || preparing) return;
    const player = playerRef.current ?? new Player();
    if (!playerRef.current) {
      playerRef.current = player;
      player.setStatusChangeCallback(nextStatus => {
        pausedPosition.current = nextStatus === 'paused' ? player.getPlaybackPosition() : null;
        setStatus(nextStatus);
      });
      player.setNoteHighlightCallback(setActiveIndex);
    }
    if (status === 'playing') {
      player.pause();
      return;
    }
    if (status === 'idle') player.loadScore(score);
    const request = ++playRequest.current;
    setPreparing(true);
    setAudioFailed(false);
    try {
      await player.play();
    } catch {
      if (request === playRequest.current) {
        player.stop();
        setAudioFailed(true);
      }
    } finally {
      if (request === playRequest.current) setPreparing(false);
    }
  };

  const playbackMessage = audioFailed ? STAFF_LAB_COPY.audioError
    : preparing ? STAFF_LAB_COPY.preparing
      : status === 'playing' ? STAFF_LAB_COPY.playing : status === 'paused' ? STAFF_LAB_COPY.paused : '';

  return (
    <main className="lab-shell labs-page staff-lab">
      <LabHeader title={STAFF_LAB_TITLE} description={STAFF_LAB_DESCRIPTION} />
      <div className="staff-lab-content">
        <div className="staff-controls">
          <label className="staff-song">
            <span className="staff-field-label">曲谱</span>
            <Select ariaLabel="曲谱" value={sampleId} className="min-w-36" onChange={nextId => {
              handleSourceChange(STAFF_SAMPLES.find(value => value.id === nextId)?.source ?? customSource);
              setSampleId(nextId);
            }} options={[
              ...STAFF_SAMPLES.map(sample => ({ value: sample.id, label: sample.name })),
              { value: '', label: STAFF_LAB_COPY.custom },
            ]} />
          </label>
          <label className="staff-layout">
            <span className="staff-field-label">{STAFF_LAB_COPY.layout}</span>
            <Select ariaLabel={STAFF_LAB_COPY.layout} value={mode} onChange={setMode} className="min-w-24" options={[
              { value: 'natural', label: STAFF_LAB_COPY.natural },
              { value: 'time', label: STAFF_LAB_COPY.time },
            ]} />
          </label>
          <label className="staff-compare">
            <input type="checkbox" checked={compare} onChange={event => setCompare(event.currentTarget.checked)} />
            {STAFF_LAB_COPY.compare}
          </label>
          <div className="staff-transport">
            <Button variant="default" type="button" disabled={!ready || !score || preparing}
              onClick={() => void handlePlay()}>
              {status === 'playing' ? '暂停' : status === 'paused' ? '继续' : '播放'}
            </Button>
            <Button variant="outline" type="button" disabled={status === 'idle' && !preparing} onClick={handleStop}>停止</Button>
          </div>
        </div>
        {!sample && (
          <label className="staff-source">
            {STAFF_LAB_COPY.sourceLabel}
            <Textarea rows={6} value={customSource} placeholder={STAFF_LAB_COPY.sourcePlaceholder}
              spellCheck={false} onChange={event => {
                const next = event.currentTarget.value;
                handleSourceChange(next);
                setCustomSource(next);
              }} />
          </label>
        )}
        <div className="staff-status" role="status">{playbackMessage}</div>
        <section className="staff-sheet" aria-label="谱面">
          {result.model ? (
            <>
              <header className="staff-sheet-heading">
                <h2>{score?.metadata.title || sample?.name || STAFF_LAB_COPY.custom}</h2>
                <p>1 = {score?.metadata.key}<span aria-hidden="true"> · </span>♩ = {score?.metadata.tempo}</p>
              </header>
              <StaffScore model={result.model} compare={compare} mode={mode} activeIndex={activeIndex}
                onReady={setReady} status={status} readPosition={readPosition}
                errorMessage={STAFF_LAB_COPY.drawingError} />
            </>
          ) : <p className="staff-message" role="status">{result.problem}</p>}
        </section>
        <p className="staff-caption">{STAFF_LAB_COPY.constraints}</p>
      </div>
    </main>
  );
};

export default StaffLabPage;
