import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { durationInBeats, getScoreVoices, LAYOUT_TUNING, parse, type PlaybackPosition, type PlaybackStatus, type ScoreLayout } from '@hh-jianpu/core';
import { Pause, Play, Square } from 'lucide-react';
import { Player } from '../adapters/audio/synth';
import { LabHeader } from '../components/Labs/LabHeader';
import ScoreView from '../components/ScoreView/ScoreView';
import Select from '../components/ui/Select';
import { Button, Textarea } from '../components/ui/shadcn';
import { spaceAnnotations } from '../features/solfege-lab/annotations';
import { ScoreAnnotations } from '../features/solfege-lab/ScoreAnnotations';
import { SOLFEGE_LAB_COPY as COPY, SOLFEGE_LAB_DESCRIPTION, SOLFEGE_LAB_TITLE, SOLFEGE_SAMPLES } from '../features/solfege-lab/config';
import './labs.css';
import './solfege-lab.css';

const SAMPLE_OPTIONS = [
  ...SOLFEGE_SAMPLES.map(sample => ({ value: sample.id, label: sample.name })),
  { value: 'custom', label: COPY.custom },
];
const SOLFEGE_LAYOUT = {
  marginLeft: 12,
  tuning: {
    ...LAYOUT_TUNING,
    time: { ...LAYOUT_TUNING.time, spacing: { ...LAYOUT_TUNING.time.spacing, minMargin: 0.6, noteGap: 0.4 } },
  },
};

const SolfegeLabPage: React.FC = () => {
  const [sampleId, setSampleId] = useState<string>(SOLFEGE_SAMPLES[0].id);
  const [custom, setCustom] = useState('');
  const [parsedCustom, setParsedCustom] = useState('');
  const [showSolfege, setShowSolfege] = useState(true);
  const [showRhythm, setShowRhythm] = useState(true);
  const [status, setStatus] = useState<PlaybackStatus>('idle');
  const [active, setActive] = useState<number[]>([]);
  const [preparing, setPreparing] = useState(false);
  const [audioFailed, setAudioFailed] = useState(false);
  const player = useRef<Player | null>(null);
  const request = useRef(0);
  const pausedPosition = useRef<PlaybackPosition | null>(null);
  const sample = SOLFEGE_SAMPLES.find(item => item.id === sampleId);
  const source = sample?.source ?? parsedCustom;
  const checking = !sample && custom !== parsedCustom;
  const { score, errors } = useMemo(() => parse(source), [source]);
  const hasNotes = useMemo(() => score && getScoreVoices(score).some(voice => voice.measures.some(measure =>
    measure.notes.some(note => (note.type === 'note' || note.type === 'rest') && durationInBeats(note) > 0))), [score]);
  const readPosition = useCallback(() => pausedPosition.current ?? player.current?.getPlaybackPosition() ?? null, []);
  const layoutTransform = useCallback((layout: ScoreLayout) =>
    spaceAnnotations(layout, showSolfege, showRhythm), [showSolfege, showRhythm]);

  useEffect(() => {
    const timer = window.setTimeout(() => setParsedCustom(custom), 300);
    return () => window.clearTimeout(timer);
  }, [custom]);

  useEffect(() => () => {
    request.current++;
    const instance = player.current;
    player.current = null;
    instance?.setStatusChangeCallback(() => {});
    instance?.setNoteHighlightCallback(() => {});
    instance?.dispose();
  }, []);

  const handleStop = () => {
    request.current++;
    player.current?.stop();
    setPreparing(false);
    setAudioFailed(false);
  };

  const handlePlay = async () => {
    if (!score || !hasNotes || checking || preparing) return;
    if (status === 'playing') {
      player.current?.pause();
      return;
    }

    const token = ++request.current;
    setPreparing(true);
    setAudioFailed(false);
    try {
      if (!player.current) {
        const instance = new Player();
        instance.setMetronomeEnabled(false);
        instance.setStatusChangeCallback(next => {
          pausedPosition.current = next === 'paused' ? instance.getPlaybackPosition() : null;
          setStatus(next);
        });
        instance.setNoteHighlightCallback((index, indices) => setActive(indices ?? (index < 0 ? [] : [index])));
        player.current = instance;
      }
      if (status === 'idle') player.current.loadScore(score);
      await player.current.play();
    } catch {
      if (token === request.current) {
        player.current?.stop();
        setAudioFailed(true);
      }
    } finally {
      if (token === request.current) setPreparing(false);
    }
  };

  return (
    <main className="lab-shell labs-page solfege-lab">
      <LabHeader title={SOLFEGE_LAB_TITLE} description={SOLFEGE_LAB_DESCRIPTION} />
      <div className="lab-body solfege-content">
        <div className="solfege-controls">
          <div className="solfege-controls-group">
            <span>{COPY.score}</span>
            <Select ariaLabel={COPY.score} className="w-auto min-w-32" value={sampleId} options={SAMPLE_OPTIONS} onChange={next => {
              handleStop();
              setSampleId(next);
            }} />
          </div>
          <div className="solfege-controls-group">
            <label><input type="checkbox" checked={showSolfege} onChange={event => setShowSolfege(event.currentTarget.checked)} />{COPY.solfege}</label>
            <label><input type="checkbox" checked={showRhythm} onChange={event => setShowRhythm(event.currentTarget.checked)} />{COPY.rhythm}</label>
          </div>
          <div className="solfege-controls-group solfege-transport">
            <Button type="button" onClick={() => void handlePlay()} disabled={!score || !hasNotes || checking || preparing}>
              {status === 'playing' ? <Pause aria-hidden="true" /> : <Play aria-hidden="true" />}
              {status === 'playing' ? '暂停' : status === 'paused' ? '继续' : '播放'}
            </Button>
            <Button variant="outline" type="button" onClick={handleStop} disabled={status === 'idle' && !preparing}>
              <Square aria-hidden="true" />停止
            </Button>
          </div>
        </div>
        {!sample && (
          <label className="solfege-source">
            {COPY.source}
            <Textarea rows={5} value={custom} placeholder={COPY.placeholder} spellCheck={false}
              onChange={event => {
                handleStop();
                setCustom(event.currentTarget.value);
              }} />
          </label>
        )}
        {(checking || preparing || audioFailed || errors.length > 0) && (
          <p className="solfege-message" role="status">{checking ? COPY.checking
            : preparing ? COPY.preparing : audioFailed ? COPY.audioError
              : errors[0] && `第 ${errors[0].position.line} 行 · ${errors[0].message}`}</p>
        )}
        <section className="solfege-sheet" aria-label="播放谱面">
          {showRhythm && hasNotes && <p className="solfege-guide">{COPY.rhythmGuide}</p>}
          {score && hasNotes ? (
            <div className="solfege-preview">
              <ScoreView key={sampleId} score={score} currentNoteIndex={active[0] ?? -1} activeNoteIndices={active}
                isPlaying={status === 'playing'} playbackStatus={status}
                compactHeader layoutMode="time" respectSourceLineBreaks layoutConfig={showSolfege ? SOLFEGE_LAYOUT : undefined}
                layoutTransform={layoutTransform}
                systemOverlay={showSolfege || showRhythm ? context => (
                  <ScoreAnnotations {...context} score={score} showSolfege={showSolfege}
                    showRhythm={showRhythm} activeNotes={active} status={status} readPosition={readPosition} />
                ) : undefined} />
            </div>
          ) : <p className="solfege-empty">{source.trim() ? COPY.noNotes : COPY.empty}</p>}
        </section>
      </div>
    </main>
  );
};

export default SolfegeLabPage;
