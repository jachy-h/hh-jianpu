import { Button } from '../../components/ui/shadcn';
import { useEffect, useRef, useState } from 'react';
import { RotateCcw, Volume2 } from 'lucide-react';
import '../../components/MusicSymbol/MusicSymbol.css';
import '../../pages/reading.css';

import { names, offsets, readingNote } from './readingNote';

function Staff({ treble, position }: { treble: boolean; position: number }) {
  const y = 136 - position * 9;
  const down = position >= 4;
  const stem = down ? 189 : 211;
  return <svg viewBox="0 0 360 200" role="img" aria-label={treble ? '高音谱表练习题' : '低音谱表练习题'} >
    <g stroke="currentColor" strokeWidth="1.2">
      {[0, 2, 4, 6, 8].map(i => <path key={i} d={`M12 ${136-i*9}h336`} />)}
      {[-2, 10, 12].filter(i => i < 0 ? position <= i : position >= i)
        .map(i => <path key={i} d={`M182 ${136-i*9}h36`} />)}
    </g>
    <text x="36" y={treble ? 118 : 82} fontFamily="Bravura" fontSize="72" fill="currentColor">
      {treble ? '\uE050' : '\uE062'}
    </text>
    <ellipse cx="200" cy={y} rx="12.5" ry="8.5" transform={`rotate(-22 200 ${y})`} fill="currentColor" />
    <path d={`M${stem} ${y+(down ? 4 : -4)}v${down ? 59 : -59}`} stroke="currentColor" strokeWidth="1.8" />
  </svg>;
}

export function ReadingPractice() {
  const [treble, setTreble] = useState(false);
  const [index, setIndex] = useState(() => Math.floor(Math.random()*13));
  const [score, setScore] = useState({ right: 0, wrong: 0, streak: 0 });
  const [picked, setPicked] = useState<number | null>(null);
  const [audioError, setAudioError] = useState(false);
  const timer = useRef<number>();
  const audio = useRef<AudioContext>();
  const note = readingNote(treble, index);

  useEffect(() => () => {
    window.clearTimeout(timer.current);
    void audio.current?.close();
    audio.current = undefined;
  }, []);

  async function play(midi: number) {
    try {
      const ctx = audio.current ??= new AudioContext();
      await ctx.resume();
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.frequency.value = 440 * 2 ** ((midi - 69) / 12);
      osc.type = 'triangle';
      const t = ctx.currentTime;
      gain.gain.setValueAtTime(0, t);
      gain.gain.linearRampToValueAtTime(0.22, t + 0.012);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.85);
      osc.connect(gain).connect(ctx.destination);
      osc.start(t);
      osc.stop(t + 0.9);
      setAudioError(false);
    } catch {
      setAudioError(true);
    }
  }

  function next() {
    timer.current = undefined;
    setPicked(null);
    setIndex((index + 1 + Math.floor(Math.random()*12)) % 13);
  }

  function reset(high: boolean) {
    window.clearTimeout(timer.current);
    setTreble(high);
    setScore({ right: 0, wrong: 0, streak: 0 });
    next();
  }

  function answer(key: number) {
    if (timer.current !== undefined) return;
    const correct = key === note.key;
    void play(note.midi + offsets[key] - offsets[note.key]);
    setPicked(key);
    setScore(correct
      ? { ...score, right: score.right + 1, streak: score.streak + 1 }
      : { ...score, wrong: score.wrong + 1, streak: 0 });
    timer.current = window.setTimeout(next, correct ? 750 : 1800);
  }

  return <>
    <div className="reading-controls">
      <span>{treble ? '高音谱表 · C4–A5' : '低音谱表 · G2–E4'}</span>
      <div className="reading-tools">
        {[false, true].map(high => <Button variant="unstyled" key={String(high)} aria-pressed={treble === high}
          onClick={() => high !== treble && reset(high)}>{high ? '高音' : '低音'}</Button>)}
        <Button variant="unstyled" onClick={() => void play(note.midi)}><Volume2 size={17} />试听</Button>
        <Button variant="unstyled" aria-label="重新开始" onClick={() => reset(treble)}><RotateCcw size={17} /></Button>
      </div>
    </div>
    <section className="reading-session" aria-label="视谱答题">
      <div className="reading-score">
        <span>连对 <b>{score.streak}</b></span>
        <span>答对 <b>{score.right}</b></span>
        <span>答错 <b>{score.wrong}</b></span>
      </div>
      <Staff treble={treble} position={note.position} />
      <p role="status">{picked === null ? '看音符的位置，点击对应的白键'
        : picked === note.key ? `答对了！这是 ${note.label}` : `你选了 ${names[picked]}，正确答案是 ${note.label}`}</p>
      {audioError && <p role="alert">声音暂不可用，仍可看谱答题</p>}
      <div className="reading-keys">
        {[...names].map((name, key) => <Button variant="unstyled" key={name} aria-disabled={picked !== null}
          className={picked === null ? '' : key === note.key ? 'right' : picked === key ? 'wrong' : ''}
          onClick={() => answer(key)}>{name}</Button>)}
        {[1, 2, 4, 5, 6].map(i => <i aria-hidden key={i} style={{ left: `${i*100/7}%` }} />)}
      </div>
    </section>
  </>;
}
