import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { Pause, Play, Square } from 'lucide-react';
import { getScoreVoices, parse, scheduleNotes, type PlaybackStatus } from '@hh-jianpu/core';
import { SCORE_CATEGORIES } from '@hh-jianpu/score-library';
import { Player } from '../adapters/audio/synth';
import { SINGING_INSTRUMENTS } from '../adapters/audio/singing-instrument';
import { LabHeader } from '../components/Labs/LabHeader';
import Select from '../components/ui/Select';
import { Button } from '../components/ui/shadcn';
import {
  SINGING_COPY as COPY, SINGING_LAB_DESCRIPTION, SINGING_LAB_TITLE, SINGING_PARTS,
  SINGING_SAMPLE, type SingingPart,
} from '../features/singing-lab/config';
import { SAMPLE_VOICES, V13_VOICE } from '../adapters/audio/solfege-samples';
import { TimeScoreView } from '../features/time-score/TimeScoreView';
import { loadMyScoresForPreview, type MyScore } from '../services/myScores';
import './labs.css';
import './solfege-lab.css';

const builtIns = [
  { ...SINGING_SAMPLE, group: COPY.sample },
  ...SCORE_CATEGORIES.flatMap(category => category.scores.map(item => ({
    id: 'library:' + category.id + ':' + item.id,
    title: item.name,
    source: item.source,
    group: COPY.sample + ' · ' + category.name,
  }))),
];

const SCORE_ANNOTATIONS = { solfege: true, rhythm: false } as const;
const voices = [...SAMPLE_VOICES, ...SINGING_INSTRUMENTS, V13_VOICE];
const VOICE_OPTIONS = voices.map(({ id, label }) => ({ value: id, label }));

const SingingLabPage: React.FC = () => {
  const [localScores, setLocalScores] = useState<MyScore[]>([]);
  const [resolvedLocal, setResolvedLocal] = useState(false);
  const [directoryError, setDirectoryError] = useState<string | null>(null);
  const [selectedId, setSelectedId] = useState(SINGING_SAMPLE.id);
  const [voice, setVoice] = useState<string>(voices[0].id);
  const [part, setPart] = useState<SingingPart>('upper');
  const [status, setStatus] = useState<PlaybackStatus>('idle');
  const [active, setActive] = useState<number[]>([]);
  const [preparing, setPreparing] = useState(false);
  const [audioFailed, setAudioFailed] = useState(false);
  const player = useRef<Player | null>(null);
  const request = useRef({ generation: 0 });

  const choices = useMemo(() => [
    ...localScores.map(item => ({
      id: 'local:' + item.id, title: item.title || COPY.unnamed, source: item.source, group: COPY.local,
    })),
    ...builtIns,
  ], [localScores]);
  const selected = choices.find(item => item.id === selectedId) ?? SINGING_SAMPLE;
  const { score, errors } = useMemo(() => parse(selected.source), [selected.source]);
  const partToSing = score?.secondaryVoice ? part : 'upper';
  const lowerIndex = useMemo(() => score?.secondaryVoice ? getScoreVoices(score)[1].indexOffset : Infinity, [score]);
  const visibleActive = active.filter(index => partToSing === 'both' || (partToSing === 'lower' ? index >= lowerIndex : index < lowerIndex));
  const hasNotes = useMemo(() => {
    if (!score || errors.length) return false;
    try {
      return scheduleNotes(score).some(event => event.frequency !== null
        && (partToSing === 'both' || (event.voiceId ?? 'upper') === partToSing));
    } catch { return false; }
  }, [score, errors.length, partToSing]);

  useEffect(() => {
    let mounted = true;
    const session = request.current;
    void loadMyScoresForPreview().then(result => {
      if (!mounted) return;
      setLocalScores(result.scores);
      setDirectoryError(result.directoryError);
      setResolvedLocal(true);
    });
    return () => {
      mounted = false;
      session.generation++;
      const instance = player.current;
      player.current = null;
      instance?.setStatusChangeCallback(() => {});
      instance?.setNoteHighlightCallback(() => {});
      instance?.dispose();
    };
  }, []);

  const handleStop = () => {
    request.current.generation++;
    player.current?.stop();
    setPreparing(false);
    setAudioFailed(false);
  };

  const handlePlay = async () => {
    if (!score || !hasNotes || preparing) return;
    if (status === 'playing') {
      player.current?.pause();
      return;
    }
    const token = ++request.current.generation;
    setPreparing(true);
    setAudioFailed(false);
    try {
      if (!player.current) {
        const instance = new Player({ instruments: voices, maxResidentInstrumentBanks: 2, instrumentId: voice });
        instance.setMetronomeEnabled(false);
        instance.setStatusChangeCallback(setStatus);
        instance.setNoteHighlightCallback((index, indices) => setActive(indices ?? (index < 0 ? [] : [index])));
        player.current = instance;
      }
      const instance = player.current;
      if (status === 'idle') {
        instance.setInstrument(voice);
        instance.loadScore(score);
        instance.setVoiceMuted('upper', partToSing === 'lower');
        instance.setVoiceMuted('lower', partToSing === 'upper');
      }
      await instance.play();
    } catch {
      if (token !== request.current.generation) return;
      player.current?.stop();
      setAudioFailed(true);
    } finally {
      if (token === request.current.generation) setPreparing(false);
    }
  };

  return (
    <main className="lab-shell labs-page">
      <LabHeader title={SINGING_LAB_TITLE} description={SINGING_LAB_DESCRIPTION} />
      <div className="lab-body solfege-content">
        <div className="grid grid-cols-1 items-end gap-3 rounded-lg border border-divider bg-score-paper p-3 sm:grid-cols-2 xl:flex xl:flex-wrap" aria-label={SINGING_LAB_TITLE}>
          <div className="grid min-w-0 gap-1 xl:min-w-64">
            <label className="text-sm font-medium text-ink" htmlFor="singing-score">{COPY.score}</label>
            <Select id="singing-score" ariaLabel={COPY.score} value={selected.id} options={choices.map(item => ({
              value: item.id, label: item.title, group: item.group,
            }))} onChange={id => { handleStop(); setPart('upper'); setSelectedId(id); }} />
          </div>
          <div className="grid min-w-0 gap-1 xl:min-w-36">
            <label className="text-sm font-medium text-ink" htmlFor="singing-voice">{COPY.tone}</label>
            <Select id="singing-voice" ariaLabel={COPY.tone} value={voice} options={VOICE_OPTIONS}
              onChange={id => { handleStop(); setVoice(id); }} />
          </div>
          {score?.secondaryVoice && <div className="grid min-w-0 gap-1 xl:min-w-36">
            <label className="text-sm font-medium text-ink" htmlFor="singing-part">{COPY.part}</label>
            <Select id="singing-part" ariaLabel={COPY.part} value={part} options={SINGING_PARTS}
              onChange={id => { handleStop(); setPart(id); }} />
          </div>}
          <div className="flex flex-wrap gap-2 xl:ml-auto">
            <Button type="button" disabled={!hasNotes || preparing} onClick={() => void handlePlay()}>
              {status === 'playing' ? <Pause size={16} aria-hidden /> : <Play size={16} aria-hidden />}
              {status === 'playing' ? COPY.pause : status === 'paused' ? COPY.resume : COPY.play}
            </Button>
            <Button type="button" variant="outline" disabled={status === 'idle' && !preparing} onClick={handleStop}>
              <Square size={16} aria-hidden />{COPY.stop}
            </Button>
          </div>
        </div>
        {directoryError && <p className="solfege-message" role="status">{directoryError} {' '}
          <Link className="text-link underline" to="/">{COPY.checkStorage}</Link></p>}
        {resolvedLocal && localScores.length === 0 && !directoryError && <p className="solfege-message">{COPY.localEmpty}</p>}
        {preparing && <p className="solfege-message" role="status">{COPY.preparing}</p>}
        {audioFailed && <p className="solfege-message" role="alert">{COPY.audioError}</p>}
        {errors[0] && <p className="solfege-message" role="status">第 {errors[0].position.line} 行 · {errors[0].message}</p>}
        <section className="solfege-sheet" aria-label={COPY.scoreRegion}>
          <p className="solfege-guide">{COPY.guide}</p>
          {voice === V13_VOICE.id && (
            <p className="solfege-guide">
              V13 采用 ACV-001 合成男声采样，第 5、7 级唱 so、si。{' '}
              <a className="underline" href={import.meta.env.BASE_URL + 'labs/solfege/V13.txt'} target="_blank" rel="noreferrer">音源署名与许可 · CC BY-SA 4.0</a>
            </p>
          )}
          {SAMPLE_VOICES.some(item => item.id === voice) && (
            <p className="solfege-guide">
              真人录音的第 5、7 级唱 so、ti，对应谱面 sol、si。首次播放会加载所选音源。{' '}
              <a className="underline" href="https://github.com/wcgbg/solfege-samples" target="_blank" rel="noreferrer">Solfege Samples</a>
              {' · '}<a className="underline" href={import.meta.env.BASE_URL + 'labs/solfege/LICENSE.txt'}>GPL-3.0</a>
            </p>
          )}
          {score && hasNotes ? <div className="solfege-preview">
            <TimeScoreView key={selected.id} score={score} currentNoteIndex={visibleActive[0] ?? -1}
              activeNoteIndices={visibleActive} isPlaying={status === 'playing'} playbackStatus={status}
              layoutMode="time" respectSourceLineBreaks showDefaultTimeCursor={false} annotations={SCORE_ANNOTATIONS} />
          </div> : <p className="solfege-empty">{COPY.noNotes}</p>}
        </section>
      </div>
    </main>
  );
};

export default SingingLabPage;
