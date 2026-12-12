import React, { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { KEY_SEMITONE_OFFSET, parse, type KeyName } from '@hh-jianpu/core';
import ScoreView from '../components/ScoreView/ScoreView';
import { createTransposeLabPreview, getTransposeDistances, type TransposeDirection, type TransposeLabMode } from '../utils/transposeLab';
import './labs.css';

const SAMPLE = `标题：移调与调号转换示例
调号：C
拍号：4/4
Q 1 2 3 5 | 6 5 3 - |
Q 4 3 2 5 | 1 - - - ||`;

const SAMPLE_SCORE = parse(SAMPLE).score;
const SOURCE_KEY = SAMPLE_SCORE?.metadata.key ?? 'C';
const KEY_OPTIONS = Object.keys(KEY_SEMITONE_OFFSET) as KeyName[];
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

const TransposeLabPage: React.FC = () => {
  const [mode, setMode] = useState<TransposeLabMode>('transpose');
  const [selectedKey, setSelectedKey] = useState<KeyName>(SOURCE_KEY);
  const [direction, setDirection] = useState<TransposeDirection>('up');
  const distances = getTransposeDistances(SOURCE_KEY, selectedKey);
  const semitones = distances[direction];
  const showDirection = mode === 'transpose' && distances.up !== 0;
  const preview = useMemo(() => SAMPLE_SCORE
    ? createTransposeLabPreview(SAMPLE_SCORE, selectedKey, mode, direction)
    : null, [selectedKey, mode, direction]);

  const handleSelectKey = (key: KeyName) => {
    if (key === selectedKey) return;
    setSelectedKey(key);
    setDirection(getTransposeDistances(SOURCE_KEY, key).preferred);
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
                  onClick={() => setDirection(option)}
                >
                  {formatDirection(distances[option])}
                </button>
              ))}
            </div>
          </fieldset>
        )}
        <p className="my-4 text-sm" role="status">
          原调 1={formatKey(SOURCE_KEY)} · 目标 1={formatKey(selectedKey)} · {
            mode === 'rewrite-key' ? '实际音高保持不变' : semitones === 0 ? '不移调（0 个半音）' : formatDirection(semitones)
          }
        </p>
        {preview && (
          <div className="rounded-lg border border-[#cdd6ca] bg-[#fffdf5]">
            <ScoreView score={preview} currentNoteIndex={-1} measuresPerLine={2} />
          </div>
        )}
        <p className="mt-3 text-sm text-[#4c6b58]">仅预览内置示例，不修改已保存的曲谱。</p>
      </section>
    </main>
  );
};

export default TransposeLabPage;
