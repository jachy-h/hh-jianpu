import { useEffect, useRef, useCallback, useState } from 'react';
import { Headphones, Pause, Play, SkipBack, LockKeyhole, Check } from 'lucide-react';
import { Button } from '../../components/ui/shadcn';
import { useEnhancement } from './RecordingOutput';
import { QualityReport } from './QualityReport';
import { Readings } from './Readings';
import { coverage, type Progress, type Track } from './track';
import './quality.css';

interface Props {
  original: string;
  enhanced: string;
  report: { before: Track; after: Track };
  download: React.ReactNode;
}

const names = ['原声', '增强版'];
const empty: Progress = { fraction: 0, done: false, next: 0, ranges: [] };
const plain = { variant: 'unstyled', size: null, type: 'button' } as const;
function clock(t: number) {
  return Math.floor(t / 60) + ':' + String(Math.floor(t % 60)).padStart(2, '0');
}

export function Listening({ original, enhanced, report, download }: Props) {
  const { enabled, change } = useEnhancement();
  const [trial, setTrial] = useState<boolean>();
  const blind = trial !== undefined;
  const [verdict, setVerdict] = useState('');
  const [matched, setMatched] = useState(true);
  const [error, setError] = useState(false);
  const [times, setTimes] = useState([0, 0]);
  const [progress, setProgress] = useState([empty, empty]);
  const [playing, setPlaying] = useState(false);
  const players = useRef<HTMLAudioElement[]>([]);
  const graph = useRef<{ context: AudioContext; gains: GainNode[] }>();
  const active = Number(enabled);
  const tracks = [report.before, report.after];
  const both = progress.every(p => p.done);
  const order = trial ? [1, 0] : [0, 1];

  const mix = useCallback(() => {
    const nodes = graph.current;
    if (!nodes) return;
    const levels = [report.before.rms, report.after.rms];
    nodes.gains.forEach((gain, i) => {
      gain.gain.value = matched || blind ? 10 ** ((Math.min(...levels) - levels[i]) / 20) : 1;
    });
  }, [matched, blind, report]);
  useEffect(mix, [mix]);
  useEffect(() => () => { void graph.current?.context.close(); }, []);

  function update(i: number) {
    const el = players.current[i];
    const t = el.currentTime;
    const duration = Number.isFinite(el.duration) ? el.duration : tracks[i].duration;
    const heard = coverage(el.played, duration);
    setTimes(old => old.map((value, j) => j === i ? t : value));
    setProgress(old => old.map((value, j) => j === i && !value.done ? heard : value));
  }

  function pause() {
    players.current.forEach(player => player.pause());
    update(active);
    setPlaying(false);
  }

  function seek(i: number, t: number) {
    players.current[i].currentTime = t;
    update(i);
  }

  async function play(i: number) {
    const player = players.current[i];
    setError(false);
    try {
      if (!graph.current) {
        const context = new AudioContext();
        const gains = players.current.map(el => {
          const gain = context.createGain();
          context.createMediaElementSource(el).connect(gain).connect(context.destination);
          return gain;
        });
        graph.current = { context, gains };
      }
      mix();
      if (player.ended || player.currentTime >= tracks[i].duration) seek(i, progress[i].done ? 0 : progress[i].next);
      await Promise.all([graph.current.context.resume(), player.play()]);
    } catch (e) {
      if (e instanceof DOMException && e.name === 'AbortError') return;
      player.pause();
      setError(true);
    }
  }

  function select(i: number, position?: number) {
    const previous = players.current[active];
    const resume = !previous.paused;
    const t = previous.currentTime;
    if (active === i) {
      if (position !== undefined) seek(i, position);
      return;
    }
    pause();
    change(Boolean(i));
    if (position !== undefined || resume) seek(i, position ?? t);
    if (resume) void play(i);
  }

  function finish(choice?: string) {
    pause();
    if (choice) setVerdict(`你的选择是「${choice}」。A 是${names[order[0]]}，B 是${names[order[1]]}。`);
    setTrial(undefined);
  }

  return <>
    {[original, enhanced].map((src, i) => <audio key={src} src={src} preload="auto"
      ref={el => { if (el) players.current[i] = el; }}
      onTimeUpdate={() => update(i)} onPlay={() => setPlaying(true)}
      onPause={() => { update(i); if (i === active) setPlaying(false); }}
      onEnded={() => update(i)} onError={() => setError(true)} />)}
    <div className="sound-studio">
      <div className="sound-deck">
        <div className="sound-row">
          <h2>{blind ? '盲听模式' : '双轨试听'}</h2>
          {blind ? <Button {...plain} onClick={() => finish()}>退出盲听</Button> :
            <Button {...plain} onClick={() => {
              pause();
              const swap = Math.random() < 0.5;
              setTrial(swap);
              setVerdict('');
              change(swap);
              seek(0, 0);
              seek(1, 0);
            }}><Headphones size={16} /> A/B 盲听</Button>}
        </div>
        {order.map((i, row) => {
          const track = tracks[i];
          const p = progress[i];
          const label = blind ? ['A', 'B'][row] : names[i];
          return <div key={i} className="sound-track" data-row={row} data-active={active === i}>
            <div className="sound-row">
              <Button {...plain} aria-pressed={active === i} onClick={() => select(i)}>
                <i />{label} {active === i && <small>{playing ? '播放中' : '已选中'}</small>}
              </Button>
              {!blind && (p.done ? <strong><Check size={15} />{track.total === null ? '有效声音不足' : track.total.toFixed(1) + ' 分'}</strong>
                : <span>已听 {Math.floor(p.fraction * 100)}%</span>)}
            </div>
            <div className="sound-wave">
              <svg viewBox="0 0 960 100" preserveAspectRatio="none" aria-hidden="true">
                {track.peaks.map((v, k) => {
                  const h = Math.max(2, Math.sqrt(v) * 98);
                  return <rect key={k} x={k * 4} y={50 - h / 2} width="2.7" height={h} rx="1.35" />;
                })}
              </svg>
              {!blind && p.ranges.map(([a, b]) => <span key={a} style={{ left: a / track.duration * 100 + '%', width: (b - a) / track.duration * 100 + '%' }} />)}
              <b style={{ left: Math.min(100, times[i] / track.duration * 100) + '%' }} />
              <input aria-label={label + '试听进度'} type="range" min={0} max={track.duration} step={0.01}
                value={times[i]} onChange={e => select(i, Number(e.target.value))} />
            </div>
          </div>;
        })}
        <div className="sound-controls">
          <Button {...plain} aria-label="从头播放" onClick={() => { seek(active, 0); void play(active); }}><SkipBack size={18} /></Button>
          <Button {...plain} className="sound-play" aria-label={playing ? '暂停' : '播放'}
            onClick={() => playing ? pause() : void play(active)}>{playing ? <Pause /> : <Play />}</Button>
          <span>{clock(times[active])} / {clock(tracks[active].duration)}</span>
          {!blind && <label><input type="checkbox" checked={matched} onChange={e => setMatched(e.target.checked)} />匹配音量</label>}
        </div>
        {error && <p role="alert">播放失败，请更换音频文件重试。</p>}
        {!blind && <div className="sound-row">
          {!progress[active].done ? <Button {...plain} onClick={() => {
            seek(active, progress[active].next);
            void play(active);
          }}>从未听处播放</Button> : <span>已完整试听</span>}
          {download}
        </div>}
        {verdict && <p role="status">{verdict}</p>}
      </div>
      {blind ? <section className="sound-readings">
        <h2>更喜欢哪一版？</h2>
        <p>已随机分配版本，按全段 RMS 匹配音量。播放时点击 A 或 B 可在同一位置切换。投票后揭晓。</p>
        {['A', 'B', '听不出区别'].map(choice => <Button {...plain} key={choice} onClick={() => finish(choice)}>{choice}</Button>)}
      </section> : <Readings track={tracks[active]} name={names[active]} time={times[active]} done={progress[active].done} />}
    </div>
    {!blind && (both ? <QualityReport {...report} /> :
      <div className="sound-lock"><LockKeyhole size={18} />
        <span>{progress.some(p => p.done) ? '再听完' + names[progress[0].done ? 1 : 0] + '，即可查看对比报告。' : '每版听完单独出分，两版都听完后显示对比报告。'}</span>
        {progress[active].done && <Button {...plain} onClick={() => {
          const next = 1 - active;
          select(next, progress[next].next);
          void play(next);
        }}>试听{names[1 - active]}</Button>}
      </div>)}
  </>;
}
