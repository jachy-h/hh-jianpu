import { AnimatePresence } from 'motion/react';
import { NATURAL_NOTES } from '../utils/harmonicaFingering';
import { LabHeader } from '../components/Labs/LabHeader';
import { Badge, Button } from '../components/ui/shadcn';
import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Player } from '../adapters/audio/synth';
import ScoreView from '../components/ScoreView/ScoreView';
import Select from '../components/ui/Select';
import type { SelectOption } from '../components/ui/Select';
import { loadMyScores, loadMyScoresForPreview } from '../services/myScores';
import { SCORE_CATEGORIES } from '../services/scoreLibrary';
import { TIMBRE_CATALOG } from '../services/timbres';
import { beginProductTask, finishProductTask } from '../services/productAnalytics';
import { FollowSetup, type FollowSettings } from '../components/InstrumentFollow/FollowSetup';
import { createFollowTimeline } from '../utils/instrumentFollow';
import { InstrumentPractice } from '../components/InstrumentFollow/InstrumentPractice';
import { InstrumentCalibration } from '../components/InstrumentFollow/InstrumentCalibration';
import { InstrumentScoreFollow } from '../components/InstrumentFollow/InstrumentScoreFollow';
import { WhistleRangeTest } from '../components/InstrumentFollow/WhistleRangeTest';
import { InstrumentDiagramCard } from '../components/InstrumentFollow/InstrumentDiagramCard';
import { findFollowNote, prepareFollowScore, type FollowNote } from '../utils/instrumentFollow';
import { octavePlan, savedOctave } from '../utils/followOctave';
import { OctaveControl, rangeOverlay } from '../components/InstrumentFollow/OctaveControl';
import { INSTRUMENT_FOLLOW_MODE_LABELS } from '../utils/instrumentFollowConfig';
import { createTuningPractice } from '../utils/instrumentPractice';
import {
  FOLLOW_INSTRUMENTS, FOLLOW_TUNINGS, formatFollowTuningDetail, getDefaultFollowTuning, getFollowInstrument, getFollowTunings, getFollowTuning,
  type FollowInstrumentKind, type FollowTuningId,
} from '../utils/followInstruments';
import './labs.css';
import './instrument-follow.css';

const LIBRARY_GROUPS = SCORE_CATEGORIES.map(category => ({
  id: category.id, name: category.name,
  scores: category.scores.map(score => ({
    id: `library:${category.id}:${score.id}`, title: score.name, source: score.source,
  })),
}));
const LIBRARY_SCORES = LIBRARY_GROUPS.flatMap(group => group.scores);
const EXAMPLES = Object.fromEntries(FOLLOW_TUNINGS.map(tuning => [
  tuning.id, { title: tuning.exampleTitle, data: prepareFollowScore(tuning.exampleSource) },
])) as Record<FollowTuningId, { readonly title: string; readonly data: ReturnType<typeof prepareFollowScore> }>;

type AuditionState = 'idle' | 'preparing' | 'playing' | 'error';
type FollowMode = 'audition' | 'practice' | 'calibrate' | 'follow';
const FOLLOW_MODE_ORDER: readonly FollowMode[] = ['audition', 'practice', 'calibrate', 'follow'];

export const InstrumentClassroomTool: React.FC<{
  readonly initialDraft?: string;
  readonly initialInstrument?: FollowInstrumentKind;
  readonly trackProductUsage?: boolean;
}> = ({ initialDraft, initialInstrument = 'harmonica', trackProductUsage = false }) => {
  const [myScores, setMyScores] = useState(loadMyScores);
  const [directoryError, setDirectoryError] = useState<string | null>(null);
  const [selectedId, setSelectedId] = useState(() => initialDraft ? 'local:'+initialDraft : '');
  const [sideBySide, setSideBySide] = useState(true);
  const [tuningId, setTuningId] = useState<FollowTuningId>(() => getDefaultFollowTuning(initialInstrument).id);
  const tuning = getFollowTuning(tuningId);
  const instrument = tuning.instrument;
  const instrumentConfig = getFollowInstrument(instrument);
  const example = EXAMPLES[tuningId];
  const tuningOptions = useMemo<readonly SelectOption<FollowTuningId>[]>(
    () => getFollowTunings(instrument).map(({ id, label }) => ({ value: id, label })),
    [instrument],
  );
  const localScores = useMemo(() => myScores.map(score => ({
    id: `local:${score.id}`, title: score.title || '未命名曲谱', source: score.source,
  })), [myScores]);
  const scoreOptions = useMemo<readonly SelectOption<string>[]>(() => [
    { value: '', label: `内置练习：${example.title}` },
    ...localScores.map(item => ({ value: item.id, label: item.title, hint: '我的谱子' })),
    ...LIBRARY_GROUPS.flatMap(group => group.scores.map(item => ({
      value: item.id, label: item.title, hint: group.name,
    }))),
  ], [example.title, localScores]);
  const selected = localScores.find(score => score.id === selectedId)
    ?? LIBRARY_SCORES.find(score => score.id === selectedId);
  const source = selected?.source;
  const chosen = useMemo(() => source === undefined ? null : prepareFollowScore(source), [source]);
  const original = chosen?.score ? chosen : example.data;
  const [mode, setMode] = useState<FollowMode>(initialDraft ? 'follow' : 'audition');
  const [offsets, setOffsets] = useState<Partial<Record<FollowInstrumentKind, number>>>({});
  const offset = offsets[instrument] ?? savedOctave(instrument);
  const practice = useMemo(() => createTuningPractice(tuningId, offset), [tuningId, offset]);
  const min = practice.notes[0].midi;
  const max = practice.notes[practice.notes.length - 1].midi;
  const fixed = instrument === 'harmonica' && !chosen?.score;
  const [setup, setSetup] = useState(false);
  const [settings,setSettings] = useState<FollowSettings | null>(null);
  const [session,setSession] = useState(0);
  const playable = instrument === 'harmonica' ? NATURAL_NOTES : undefined;
  const plan = useMemo(() => {
    const key = settings?.key;
    const sheet = original.score;
    if (!key || !sheet || fixed || sheet.metadata.key === key)
      return octavePlan(sheet, original.frames, offset, fixed, min, max, playable);
    const transposed = { ...sheet, metadata: { ...sheet.metadata, key } };
    return octavePlan(transposed, createFollowTimeline(transposed), offset, false, min, max, playable);
  }, [original, offset, fixed, min, max, settings, playable]);
  const { score, frames } = plan;
  const followSteps = plan.steps;
  const practicing = mode === 'practice';
  const calibrating = mode === 'calibrate';
  const following = mode === 'follow';
  const showScoreSelect = mode === 'audition' || following;
  // 定调不读取预设调；口哨没有固定调，其他模式也不显示选择调。
  const showTuning = mode !== 'calibrate' && instrument !== 'whistle';
  const sheetTitle = chosen?.score ? selected?.title : example.title;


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
  }, [tuningId, score, selectedId]);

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
    window.dispatchEvent(new Event('follow:pause-input'));
    const attempt = trackProductUsage ? beginProductTask('play') : undefined;
    const request = ++generation.current;
    try {
      const player = playerRef.current ??= instrument === 'harmonica'
        ? new Player({ instruments: TIMBRE_CATALOG.map(({ voice }) => voice), instrumentId: 'harmonica-c' }) : new Player();
      player.loadScore(plan.playback ?? score);
      player.setMetronomeEnabled(false);
      player.setVoiceMuted('lower', true);
      setState('preparing');
      let started = false;
      player.setStatusChangeCallback(status => {
        if (generation.current !== request) return;
        if (status === 'playing') {
          started = true;
          finishProductTask(attempt, 'success');
          setState('playing');
        } else if (status === 'idle') {
          generation.current++;
          setNote(null);
          setState('idle');
        }
      });
      await player.play();
      if (request !== generation.current && !started) finishProductTask(attempt, 'cancel');
      if (request === generation.current && !started) throw new Error('试听未开始');
    } catch {
      finishProductTask(attempt, request === generation.current ? 'failure' : 'cancel', { reason: 'audio' });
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

  const handleInstrument = (next: FollowInstrumentKind) => {
    if (next === instrument) return;
    handleStop();
    playerRef.current?.dispose();
    playerRef.current = undefined;
    setTuningId(getDefaultFollowTuning(next).id);
  };

  const handleTuning = (next: FollowTuningId) => {
    if (next === tuningId) return;
    handleStop();
    setTuningId(next);
  };

  const busy = state === 'preparing' || state === 'playing';
  const activeNote = note;
  const handleMode = (next: FollowMode) => {
    if (mode === next) return;
    handleStop();
    setSettings(null);
    setMode(next);
  };
  const diagramKey = `${offset}:${tuningId}:${selectedId}`;
  const sheetStatus = state === 'preparing' ? '正在准备试听…' : state === 'playing' ? '正在播放' : '';

  return (
    <div className="instrument-follow-page instrument-classroom-tool">
      <section className="labs-content lab-body">
        <div className="instrument-workbench" data-mode={mode} data-instrument={instrument}>
          <div className="instrument-console">
            <div className="instrument-console-top">
              <div className="instrument-mode-controls" role="group" aria-label="跟谱模式">
                {FOLLOW_MODE_ORDER.map(item => (
                  <Button key={item} variant={mode === item ? 'default' : 'ghost'} type="button"
                    aria-pressed={mode === item} onClick={() => handleMode(item)}>
                    {INSTRUMENT_FOLLOW_MODE_LABELS[item]}
                  </Button>
                ))}
              </div>
              {!practicing && <div className="instrument-layout-controls" role="group" aria-label="跟谱布局">
                <Button variant={!sideBySide ? 'default' : 'ghost'} type="button" aria-pressed={!sideBySide} onClick={() => setSideBySide(false)}>上下布局</Button>
                <Button variant={sideBySide ? 'default' : 'ghost'} type="button" aria-pressed={sideBySide} onClick={() => setSideBySide(true)}>左右布局</Button>
              </div>}
            </div>

            {!practicing && <div className="instrument-control-grid" data-practice={calibrating}
              data-follow={following} data-whistle={instrument === 'whistle'} data-mode={mode}>
              {!following && <div className="instrument-field instrument-field-instrument">
                <span className="instrument-field-label" id="instrument-select-label">选择乐器</span>
                <div className="instrument-instrument-options" role="group" aria-labelledby="instrument-select-label">
                  {FOLLOW_INSTRUMENTS.map(item => (
                    <Button variant="unstyled" key={item.id} type="button" className="instrument-instrument-option"
                      aria-pressed={instrument === item.id} aria-label={item.label} title={item.label}
                      onClick={() => handleInstrument(item.id)}>
                      {item.shortLabel}
                    </Button>
                  ))}
                </div>
              </div>}
              {!following && showTuning && <div className="instrument-field instrument-field-tuning">
                <label htmlFor="instrument-tuning-select">选择调</label>
                <Select
                  id="instrument-tuning-select"
                  ariaLabel="选择调"
                  className="w-full min-w-0"
                  value={tuningId}
                  options={tuningOptions}
                  onChange={handleTuning}
                />
                <p className="instrument-field-note">{formatFollowTuningDetail(tuning)}</p>
              </div>}
              {showScoreSelect && <div className="instrument-field instrument-field-score">
                <label htmlFor="instrument-score-select">选择曲谱</label>
                <Select
                  id="instrument-score-select"
                  ariaLabel="选择曲谱"
                  className="w-full min-w-0"
                  value={selected?.id ?? ''}
                  options={scoreOptions}
                  onChange={value => {
                    handleStop();
                    setSettings(null);
                    setSelectedId(value);
                  }}
                />
              </div>}
            </div>}
            {mode === 'audition' && <OctaveControl key={diagramKey + mode} instrument={instrument}
              tone={showScoreSelect && score ? score.metadata.key : practice.key}
              offset={offset} min={min} max={max} stop={handleStop}
              apply={value => {
                handleStop();
                setOffsets(old => ({ ...old, [instrument]: value }));
              }} />}
            {showScoreSelect && (!following || settings) && plan.total > 0 &&
              <p className={plan.skipped.size ? "octave-warning" : "instrument-field-note"} role="status"><Badge>可演奏 {plan.steps.length} / {plan.total}</Badge>{plan.skipped.size > 0 && <> · 橙色标记的 {plan.total - plan.steps.length} 个音符超出音域或没有对应孔位，跟练时跳过，不计分。</>}
                {!plan.steps.length && '请调整八度或调号。'}</p>}
          </div>

          {mode !== 'practice' && mode !== 'calibrate' && <div className="instrument-follow-notices">
            {directoryError && <p role="status">{directoryError} <a href="/">我的谱子</a></p>}
            {selectedId && !chosen?.score && <p role="alert">{chosen?.error ?? '所选曲谱已不可用。'} 已显示内置练习。</p>}
            {state === 'error' && <p role="alert">试听未开始，请检查音频或网络后重试。</p>}
          </div>}

          <AnimatePresence>{setup && <FollowSetup initial={settings ?? {instrument,key:score?.metadata.key ?? tuning.key}}
            builtIn={!chosen?.score} close={()=>setSetup(false)} start={value=>{
              handleInstrument(value.instrument);
              setSettings(value);
              setSession(n=>n+1);
              setSetup(false);
            }}/>}</AnimatePresence>
          <div className="instrument-workspace" data-mode={mode} data-instrument={instrument}
            data-layout={sideBySide ? 'side-by-side' : 'stacked'}>
            {practicing && <InstrumentPractice />}

            {mode === 'audition' && <>
              <section className="instrument-follow-sheet instrument-stage instrument-audition-sheet" aria-labelledby="instrument-follow-title">
                <div className="audition-sheet-header">
                  <div className="audition-sheet-title">
                    <h2 id="instrument-follow-title">{sheetTitle}</h2>
                    {score?.secondaryVoice && <p className="instrument-follow-note">这份曲谱有双声部，试听和指法跟随上声部。</p>}
                  </div>
                  <div className="instrument-follow-buttons sheet-transport" role="group" aria-label="曲谱试听">
                    <Button variant="default" type="button" disabled={busy || !score} onClick={() => void handlePlay()}>播放试听</Button>
                    <Button variant="outline" type="button" disabled={!busy} onClick={handleStop}>停止</Button>
                    <span role="status" className="sheet-status" data-state={state}>{sheetStatus}</span>
                  </div>
                </div>
                {score && <div className="instrument-follow-score">
                  <ScoreView notationOverlay={rangeOverlay(plan.skipped)} key={diagramKey} score={score} currentNoteIndex={note?.index ?? -1} measuresPerLine={2} compactHeader isPlaying={state === 'playing'} followResumeDelayMs={1800} />
                </div>}
              </section>
              <InstrumentDiagramCard offset={offset}
                key={`audition:${diagramKey}`}
                titleId="instrument-diagram-title"
                instrument={instrument}
                tuning={tuning}
                title={instrumentConfig.cardTitle}
                note={activeNote}
                playing={state === 'playing'}
                busy={busy || practicing}
                practicing={practicing}
              />
            </>}

            {mode === 'calibrate' && (instrument === 'whistle' ? (
              <WhistleRangeTest key={instrument} />
            ) : (
              <InstrumentCalibration key={instrument} instrument={instrument} />
            ))}

            {mode === 'follow' && (
              <InstrumentScoreFollow
                key={diagramKey + ':' + session} offset={offset} skipped={plan.skipped}
                onSetup={()=>setSetup(true)} autoStart={Boolean(settings)}
                summary={settings ? instrumentConfig.shortLabel+' · '+settings.key+' 调' : undefined}
                score={score}
                steps={followSteps}
                instrument={instrument}
                tuning={tuning}
                title={sheetTitle ?? example.title}
                secondaryVoice={Boolean(score?.secondaryVoice)}
              />
            )}
          </div>
        </div>
      </section>
    </div>
  );
};

const InstrumentFollowPage: React.FC = () => {
  const params = new URLSearchParams(typeof window === 'undefined' ? '' : window.location.search);
  return (
  <main className="lab-shell labs-page instrument-follow-page">
    <LabHeader title="乐器跟谱" description="跟着简谱看指法，用麦克风练音准、定调，并按自己的吹奏进度跟练；支持口琴、洞箫、笛子与口哨音域测试。" />
    <InstrumentClassroomTool initialDraft={params.get('draft') ?? undefined}
      initialInstrument={params.get('instrument') === 'xiao' ? 'xiao' : 'harmonica'} />
  </main>
  );
};

export default InstrumentFollowPage;
