import React, { useEffect, useLayoutEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { KEY_SEMITONE_OFFSET, parse, type KeyName, type Score } from '@hh-jianpu/core';
import { Player } from '../adapters/audio/synth';
import { createTransposeAudition, getTransposeAuditionScore, type AuditionSide, type AuditionState } from '../utils/transposeAudition';
import ScoreView from '../components/ScoreView/ScoreView';
import { loadMyScores, loadMyScoresForPreview } from '../services/myScores';
import { SCORE_CATEGORIES } from '../services/scoreLibrary';
import { PIANO } from '../services/timbres';
import { createTransposeLabPreview, getTransposeDistances, parseTransposeLabScore, type TransposeDirection, type TransposeLabMode } from '../utils/transposeLab';
import './labs.css';

const SAMPLE = `标题：移调与调号转换示例
调号：C
拍号：4/4
Q 1 2 3 5 | 6 5 3 - |
Q 4 3 2 5 | 1 - - - ||`;

const SAMPLE_SCORE = parse(SAMPLE).score;
const SOURCE_KEY = SAMPLE_SCORE?.metadata.key ?? 'C';
const KEY_OPTIONS = Object.keys(KEY_SEMITONE_OFFSET) as KeyName[];
const LIBRARY_GROUPS = SCORE_CATEGORIES.map(category => ({
  id: category.id,
  name: category.name,
  scores: category.scores.map(score => ({
    id: `library:${category.id}:${score.id}`, title: score.name, source: score.source,
  })),
}));
const LIBRARY_SCORES = LIBRARY_GROUPS.flatMap(group => group.scores);
const MODES: ReadonlyArray<{ key: TransposeLabMode; label: string }> = [
  { key: 'transpose', label: '整体移调' },
  { key: 'rewrite-key', label: '调号转换（保持音高）' },
];
const OPTION_CLASS = 'min-h-11 min-w-11 rounded-md border border-[#a6b4aa] px-2.5 font-sans text-sm hover:bg-[#e8ede3] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#355745] aria-pressed:border-[#355745] aria-pressed:bg-[#355745] aria-pressed:text-white';

function formatKey(key: KeyName) {
  return key.replace('#', '♯').replace('b', '♭');
}

function formatDirection(semitones: number) {
  return `${semitones > 0 ? '升高' : '降低'} ${Math.abs(semitones)} 个半音`;
}

interface PreviewSectionProps {
  readonly id: string;
  readonly label: string;
  readonly original: Score;
  readonly preview: Score;
  readonly mode: TransposeLabMode;
  readonly direction: TransposeDirection;
  readonly audition: AuditionState;
  readonly onAudition: (section: string, side: AuditionSide, score: Score) => void;
  readonly onStop: () => void;
}

const PreviewSection: React.FC<PreviewSectionProps> = ({ id, label, original, preview, mode, direction, audition, onAudition, onStop }) => {
  const semitones = getTransposeDistances(original.metadata.key, preview.metadata.key)[direction];
  const current = audition.stage !== 'idle' && audition.target.section === id ? audition : null;
  const isActive = current?.stage === 'playing' || current?.stage === 'preparing';
  const currentLabel = current?.target.side === 'original' ? '原谱' : '转换后';
  const playing = current?.stage === 'playing' ? current : null;
  return (
    <section className="mt-6 min-w-0" aria-labelledby={id}>
      <h2 id={id} className="text-lg font-semibold [overflow-wrap:anywhere]">{label}</h2>
      <p className="my-2 text-sm" role="status">
        原调 1={formatKey(original.metadata.key)} · 目标 1={formatKey(preview.metadata.key)} · {
          mode === 'rewrite-key' ? '实际音高保持不变' : semitones === 0 ? '不移调（0 个半音）' : formatDirection(semitones)
        }
      </p>
      <div className="mb-2 flex flex-wrap gap-2" role="group" aria-label={`${label}试听`}>
        <button
          type="button"
          className={OPTION_CLASS}
          aria-pressed={isActive && current?.target.side === 'original'}
          onClick={() => onAudition(id, 'original', original)}
        >听原谱</button>
        <button
          type="button"
          className={OPTION_CLASS}
          aria-pressed={isActive && current?.target.side === 'converted'}
          onClick={() => onAudition(id, 'converted', getTransposeAuditionScore(original, preview, mode, 'converted'))}
        >听转换后</button>
        <button type="button" className={`${OPTION_CLASS} disabled:opacity-50`} disabled={!isActive} onClick={onStop}>停止</button>
      </div>
      {current?.stage === 'error'
        ? <p className="mb-2 text-sm text-red-700" role="alert">试听失败，请重试。</p>
        : <div aria-live="polite" className="mb-2 text-sm text-[#4c6b58]">
            {current?.stage === 'preparing' ? `正在准备${currentLabel}…` : current?.stage === 'playing' ? `正在播放${currentLabel}` : ''}
          </div>}
      <div className="rounded-lg border border-[#cdd6ca] bg-[#fffdf5]">
        <ScoreView
          score={isActive && current?.target.side === 'original' ? original : preview}
          currentNoteIndex={playing?.activeNotes[0] ?? -1}
          activeNoteIndices={playing?.activeNotes}
          isPlaying={playing !== null}
          measuresPerLine={2}
        />
      </div>
    </section>
  );
};

const TransposeLabPage: React.FC = () => {
  const [auditionState, setAuditionState] = useState<AuditionState>({ stage: 'idle' });
  // 首次试听时创建独立的钢琴播放器。
  const [audition] = useState(() => createTransposeAudition(
    () => new Player({ instruments: [PIANO], instrumentId: PIANO.id }),
    setAuditionState,
  ));
  const [mode, setMode] = useState<TransposeLabMode>('transpose');
  const [selectedKey, setSelectedKey] = useState<KeyName>(SOURCE_KEY);
  const [manualDirection, setManualDirection] = useState<TransposeDirection | null>(null);
  const [myScores, setMyScores] = useState(loadMyScores);
  const [selectedId, setSelectedId] = useState('');
  const [directoryError, setDirectoryError] = useState<string | null>(null);
  const localScores = useMemo(() => myScores.map(score => ({
    id: `local:${score.id}`, title: score.title || '未命名曲谱', source: score.source,
  })), [myScores]);
  const selected = localScores.find(score => score.id === selectedId)
    ?? LIBRARY_SCORES.find(score => score.id === selectedId);
  const selectedSource = selected?.source;
  const parsed = useMemo(() => selectedSource === undefined ? null : parseTransposeLabScore(selectedSource), [selectedSource]);
  const selectedScore = parsed?.score ?? null;
  const exampleDistances = getTransposeDistances(SOURCE_KEY, selectedKey);
  const chosenDistances = selectedScore ? getTransposeDistances(selectedScore.metadata.key, selectedKey) : null;
  const activeDistances = exampleDistances.up !== 0 ? exampleDistances : (chosenDistances ?? exampleDistances);
  const direction = manualDirection ?? activeDistances.preferred;
  const showDirection = mode === 'transpose' && activeDistances.up !== 0;
  const preview = useMemo(() => SAMPLE_SCORE
    ? createTransposeLabPreview(SAMPLE_SCORE, selectedKey, mode, direction)
    : null, [selectedKey, mode, direction]);
  const chosenPreview = useMemo(() => selectedScore
    ? createTransposeLabPreview(selectedScore, selectedKey, mode, direction)
    : null, [selectedScore, selectedKey, mode, direction]);

  useLayoutEffect(() => {
    audition.stop();
  }, [audition, selectedId, selectedSource, selectedKey, mode, direction]);

  useLayoutEffect(() => () => audition.dispose(), [audition]);

  const handleAudition = (section: string, side: AuditionSide, score: Score) => {
    void audition.play({ section, side }, score);
  };

  useEffect(() => {
    let current = 0;
    let mounted = true;
    const refresh = () => {
      const request = ++current;
      void loadMyScoresForPreview().then(({ scores, directoryError }) => {
        if (!mounted || current !== request) return;
        setMyScores(scores);
        setDirectoryError(directoryError);
      });
    };
    refresh();
    window.addEventListener('focus', refresh);
    window.addEventListener('storage', refresh);
    return () => {
      mounted = false;
      window.removeEventListener('focus', refresh);
      window.removeEventListener('storage', refresh);
    };
  }, []);

  const handleSelectKey = (key: KeyName) => {
    if (key === selectedKey) return;
    setSelectedKey(key);
    setManualDirection(null);
  };

  return (
    <main className="labs-page">
      <header className="labs-header">
        <Link to="/labs">← 返回实验室</Link>
        <span>HH JIANPU / LABS</span>
      </header>
      <section className="labs-content">
        <div className="labs-intro"><h1 className="[overflow-wrap:anywhere]">移调与调号转换</h1></div>
        <fieldset className="mb-5 min-w-0 p-0" aria-describedby="transpose-mode-hint">
          <legend className="mb-3">转换方式</legend>
          <div className="flex flex-wrap gap-2">
            {MODES.map(option => (
              <button
                key={option.key}
                type="button"
                className={OPTION_CLASS}
                aria-pressed={mode === option.key}
                onClick={() => setMode(option.key)}
              >
                {option.label}
              </button>
            ))}
          </div>
          <p id="transpose-mode-hint" className="mt-3 text-sm leading-relaxed text-[#4c6b58]">
            {mode === 'transpose'
              ? '让整段旋律一起升高或降低。适合把歌曲调到更好唱、更好弹的音域。'
              : '旋律听起来不变，只按新的「1」重算简谱数字、升降号和八度点。'}
          </p>
        </fieldset>
        <fieldset className="m-0 min-w-0 p-0">
          <legend className="mb-3">目标调号</legend>
          <div className="flex flex-wrap gap-2">
            {KEY_OPTIONS.map(key => (
              <button
                key={key}
                type="button"
                className={OPTION_CLASS}
                aria-pressed={selectedKey === key}
                onClick={() => handleSelectKey(key)}
              >
                {formatKey(key)}
              </button>
            ))}
          </div>
        </fieldset>
        {showDirection && (
          <fieldset className="mt-5 min-w-0 p-0">
            <legend className="mb-3">移调方向</legend>
            <div className="flex flex-wrap gap-2">
              {(['up', 'down'] as const).map(option => (
                <button
                  key={option}
                  type="button"
                  className={OPTION_CLASS}
                  aria-pressed={direction === option}
                  onClick={() => setManualDirection(option)}
                >
                  {chosenDistances ? (option === 'up' ? '升调' : '降调') : formatDirection(activeDistances[option])}
                </button>
              ))}
            </div>
          </fieldset>
        )}
        <div className="mt-5">
          <label htmlFor="transpose-score-select" className="mb-2 block">选择曲谱</label>
          <select
            id="transpose-score-select"
            value={selected?.id ?? ''}
            onChange={event => setSelectedId(event.target.value)}
            className="min-h-11 w-full max-w-md rounded-md border border-[#a6b4aa] bg-[#fffdf5] px-3 font-sans text-sm"
          >
            <option value="">仅查看内置示例</option>
            {localScores.length > 0 && (
              <optgroup label="我的谱子">
                {localScores.map(score => <option key={score.id} value={score.id}>{score.title}</option>)}
              </optgroup>
            )}
            {LIBRARY_GROUPS.map(group => (
              <optgroup key={group.id} label={group.name}>
                {group.scores.map(score => <option key={score.id} value={score.id}>{score.title}</option>)}
              </optgroup>
            ))}
          </select>
          {directoryError && <p className="mt-2 text-sm" role="status">{directoryError} <Link className="underline" to="/">我的谱子</Link></p>}
          {selectedId && !selected && <p className="mt-2 text-sm" role="status">所选曲谱已不可用，可以改选其他曲谱。</p>}
        </div>
        {SAMPLE_SCORE && preview && (
          <PreviewSection id="transpose-example" label="内置示例" original={SAMPLE_SCORE} preview={preview} mode={mode} direction={direction} audition={auditionState} onAudition={handleAudition} onStop={audition.stop} />
        )}
        {selected && selectedScore && chosenPreview && (
          <PreviewSection id="transpose-chosen" label={`所选曲谱：${selected.title}`} original={selectedScore} preview={chosenPreview} mode={mode} direction={direction} audition={auditionState} onAudition={handleAudition} onStop={audition.stop} />
        )}
        {selected && parsed?.error && <p className="mt-4 text-sm" role="alert">{selected.title}：{parsed.error}</p>}
        <p className="mt-3 text-sm text-[#4c6b58]">试听使用相同音色和速度，仅供对照，不修改已保存的曲谱。</p>
      </section>
    </main>
  );
};

export default TransposeLabPage;
