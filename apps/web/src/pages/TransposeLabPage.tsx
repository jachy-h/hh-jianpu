import React, { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { KEY_SEMITONE_OFFSET, midiToNote, noteToMidi, parse, type KeyName } from '@hh-jianpu/core';
import ScoreView from '../components/ScoreView/ScoreView';
import './labs.css';

const SAMPLE = `标题：转调示例
调号：C
拍号：4/4
Q 1 2 3 5 | 6 5 3 - |
Q 4 3 2 5 | 1 - - - ||`;

const SAMPLE_SCORE = parse(SAMPLE).score;
const KEY_OPTIONS = Object.keys(KEY_SEMITONE_OFFSET) as KeyName[];

function rewriteSampleKey(key: KeyName) {
  if (!SAMPLE_SCORE) return null;

  const shift = KEY_SEMITONE_OFFSET[SAMPLE_SCORE.metadata.key] - KEY_SEMITONE_OFFSET[key];
  return {
    ...SAMPLE_SCORE,
    metadata: { ...SAMPLE_SCORE.metadata, key },
    measures: SAMPLE_SCORE.measures.map(measure => ({
      ...measure,
      notes: measure.notes.map(note => {
        if (note.type !== 'note' || shift === 0) return note;

        const accidentalOffset = note.accidental === 'sharp' ? 1 : note.accidental === 'flat' ? -1 : 0;
        const relativeMidi = noteToMidi(note.pitch, note.octave) + accidentalOffset + shift;
        const { pitch, octave, accidental } = midiToNote(relativeMidi);
        return { ...note, pitch, octave, accidental };
      }),
    })),
  };
}

const TransposeLabPage: React.FC = () => {
  const [selectedKey, setSelectedKey] = useState<KeyName>('C');
  const preview = useMemo(() => rewriteSampleKey(selectedKey), [selectedKey]);

  return (
    <main className="labs-page">
      <header className="labs-header">
        <Link to="/labs">← 返回实验室</Link>
        <span>HH JIANPU / LABS</span>
      </header>
      <section className="labs-content">
        <div className="labs-intro"><h1>转调</h1></div>
        <fieldset className="m-0 min-w-0 p-0" aria-describedby="transpose-key-hint">
          <legend className="mb-3">目标调号</legend>
          <p id="transpose-key-hint" className="mb-3 text-sm leading-relaxed text-[#4c6b58]">
            简谱数字表示相对于「1」的音级。切换调号时，系统保留每个音的实际音高，按新的「1」重新计算音级、升降号和高低八度点。
            例如，1=C 时的「2」是 D 音，改用 1=D 记谱后写成「1」，听起来还是同一个 D 音。
          </p>
          <div className="flex flex-wrap gap-2">
            {KEY_OPTIONS.map(key => (
              <button
                key={key}
                type="button"
                className="min-h-11 min-w-11 rounded-md border border-[#a6b4aa] px-2.5 font-sans text-sm hover:bg-[#e8ede3] aria-pressed:bg-[#355745] aria-pressed:text-white"
                aria-pressed={selectedKey === key}
                onClick={() => setSelectedKey(key)}
              >
                {key.replace('#', '♯').replace('b', '♭')}
              </button>
            ))}
          </div>
        </fieldset>
        <p className="my-4 text-sm" role="status">
          原调 1=C · 当前 1={selectedKey.replace('#', '♯').replace('b', '♭')} · 实际音高保持不变
        </p>
        {preview && (
          <div className="rounded-lg border border-[#cdd6ca] bg-[#fffdf5]">
            <ScoreView score={preview} currentNoteIndex={-1} measuresPerLine={2} />
          </div>
        )}
      </section>
    </main>
  );
};

export default TransposeLabPage;
