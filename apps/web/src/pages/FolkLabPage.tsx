import { useEffect, useMemo, useRef, useState } from 'react';
import { parse } from '@hh-jianpu/core';
import { NoteView } from '@hh-jianpu/score-view';
import { FolkPanel } from '../components/Editor/FolkPanel';
import { LabHeader } from '../components/Labs/LabHeader';
import { Button } from '../components/ui/shadcn';
import { presets } from '../services/labTimbres';
import { createTimbrePlayer } from '../services/timbrePlayer';
import { Link } from 'react-router-dom';
import { Copy, Play, RotateCcw, Square } from 'lucide-react';
import './labs.css';
import './folk-lab.css';

const example = '1{推弓}{一指} 2{拉弓} 5{轻奏} 5{重音} |';

export default function FolkLabPage() {
  const [source, setSource] = useState(example);
  const [index, select] = useState(0);
  const [active, highlight] = useState(-1);
  const [preset, setPreset] = useState(presets[40].voice.id);
  const [playing, setPlaying] = useState(false);
  const [message, report] = useState('');
  const player = useRef<ReturnType<typeof createTimbrePlayer> | null>(null);
  const score = useMemo(() => parse(source).score!, [source]);
  const notes = score.measures[0].notes;

  useEffect(() => () => {
    const previous = player.current;
    player.current = null;
    previous?.dispose();
  }, []);

  function stop() {
    player.current?.stop();
    setPlaying(false);
    highlight(-1);
  }

  async function preview() {
    if (playing) return stop();
    report('');
    const audio = player.current ??= createTimbrePlayer();
    setPlaying(true);
    try {
      audio.setMetronomeEnabled(false);
      audio.setInstrument(preset);
      audio.loadScore(score);
      audio.setNoteHighlightCallback(i => highlight(i));
      audio.setStatusChangeCallback(status => {
        if (status === 'idle' && audio === player.current) {
          setPlaying(false);
          highlight(-1);
        }
      });
      await audio.play();
    } catch {
      if (audio === player.current) {
        stop();
        report('音源加载失败，请重试。');
      }
    }
  }

  return <main className="lab-shell labs-page">
    <LabHeader actions={<nav className="flex gap-5 text-sm">
      <Link to="/labs/music-symbol">音符符号 ↗</Link><Link to="/labs/timbres">音色库 ↗</Link>
    </nav>} title="民乐符号" description="点选音符添加标记，试听最后两个同音的力度差别。" />
    <section className="labs-content lab-body folk-studio">
      <div className="folk-toolbar">
        <label className="text-sm">JPW 音色
          <select className="ml-2 rounded border border-divider bg-transparent p-2" value={preset}
            onChange={event => { stop(); setPreset(event.target.value); }}>
            {presets.map(p => <option key={p.voice.id} value={p.voice.id}>{p.number} {p.label}</option>)}
          </select>
        </label>
        <Button onClick={preview}>{playing ? <Square size={14} fill="currentColor" /> : <Play size={14} fill="currentColor" />}{playing ? '停止' : '试听'}</Button>
        <Button variant="ghost" onClick={() => { stop(); select(0); setSource(example); report(''); }}><RotateCcw size={15} />重置示例</Button>
      </div>
      <div className="folk-paper">
        <div className="folk-key">{'1 = C\u30004/4'}</div>
        <div className="folk-notes">
        {notes.map((note, i) => <Button key={i} variant="unstyled" size={null} aria-label={'第 ' + (i + 1) + ' 个音符'}
          aria-pressed={index === i} className="min-w-0 rounded-lg hover:bg-selection aria-pressed:bg-selection"
          onClick={() => select(i)}>
          <svg className="w-full overflow-visible" viewBox="0 0 108 166" style={{ maxHeight: 178 }}>
            <NoteView note={note} index={i} x={54} y={132} noteFontSize={22} isActive={active === i} isPlayed={false} />
          </svg>
        </Button>)}
        </div>
        <div className="folk-beat">♩ = 120</div>
      </div>
      <div className="folk-controls">
        <FolkPanel value={source} cursor={notes[index].sourceRange!.from} apply={(from, to, insert) => {
          stop();
          report('');
          setSource(source.slice(0, from) + insert + source.slice(to));
        }} />
      </div>
      <div className="folk-source">
        <strong>简谱源码</strong>
        <code className="break-all text-sm">{source}</code>
        <Button variant="ghost" onClick={async () => {
          try { await navigator.clipboard.writeText(source); report('已复制，可粘贴到简谱编辑器。'); }
          catch { report('请选中源码手动复制。'); }
        }}><Copy size={15} />复制源码</Button>
        <span role="status" className="text-xs text-secondary">{message}</span>
      </div>
    </section>
  </main>;
}
