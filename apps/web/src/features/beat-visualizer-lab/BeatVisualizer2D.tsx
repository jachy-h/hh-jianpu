import { Button, Card } from '../../components/ui/shadcn';
import React, { useEffect, useMemo, useState } from 'react';
import { BeatVisualizer, createBeatClock, resolveBeatFrame } from '@hh-jianpu/beat-visualizer';
import type { Meter } from '@hh-jianpu/beat-visualizer';
import Select from '../../components/ui/Select';

type BeatValue = '2' | '3' | '4';
type ModeValue = 'both' | 'bounce' | 'conducting';
type MotionValue = 'eased' | 'uniform';

const BEAT_OPTIONS = [
  { value: '2', label: '2/4' },
  { value: '3', label: '3/4' },
  { value: '4', label: '4/4' },
] as const;

const MODE_OPTIONS = [
  { value: 'both', label: '并排对比' },
  { value: 'bounce', label: '均拍弹跳' },
  { value: 'conducting', label: '指挥图式' },
] as const;

const MOTION_OPTIONS = [
  { value: 'eased', label: '变速 · 自然' },
  { value: 'uniform', label: '匀速 · 线性' },
] as const;

const BeatVisualizer2D: React.FC = () => {
  const clock = useMemo(() => createBeatClock({ bpm: 120, now: () => performance.now() }), []);
  const [beats, setBeats] = useState<2 | 3 | 4>(4);
  const [bpm, setBpm] = useState(120);
  const [mode, setMode] = useState<'bounce' | 'conducting' | 'both'>('both');
  const [motion, setMotion] = useState<'eased' | 'uniform'>('eased');
  const [mirror, setMirror] = useState(false);
  const [guide, setGuide] = useState(true);
  const [numbers, setNumbers] = useState(true);
  const [scrolling, setScrolling] = useState(true);
  const [reduce, setReduce] = useState(false);
  const [snapshot, setSnapshot] = useState(clock.read());

  const meter = useMemo<Meter>(() => ({ beatsPerBar: beats, beatUnit: 4 }), [beats]);

  useEffect(() => {
    const timer = window.setInterval(() => setSnapshot(clock.read()), 100);
    const unsubscribe = clock.subscribe(() => setSnapshot(clock.read()));
    return () => {
      window.clearInterval(timer);
      unsubscribe();
    };
  }, [clock]);

  const frame = resolveBeatFrame(snapshot.positionBeats, meter);
  const seek = (q: number): void => {
    clock.pause();
    clock.seek(Math.max(0, q));
  };
  const common = {
    meter,
    source: clock,
    motion,
    mirrored: mirror,
    showGuide: guide,
    showBeatNumbers: numbers,
    scrolling,
    reducedMotion: reduce ? ('always' as const) : ('system' as const),
  };

  return (
    <div className="grid items-start gap-4 lg:grid-cols-[minmax(13rem,15rem)_minmax(0,1fr)]">
      <Card asChild><aside className="min-w-0 space-y-4 p-4"><div className="border-b border-divider pb-3"><h2 className="flex min-h-9 items-center text-base font-semibold">节拍设置</h2></div>
        <label className="block text-sm font-medium">
          拍号
          <Select<BeatValue>
            ariaLabel="拍号"
            value={String(beats) as BeatValue}
            options={BEAT_OPTIONS}
            onChange={(value) => {
              clock.stop();
              setBeats(Number(value) as 2 | 3 | 4);
            }}
            placement="bottom"
            className="mt-2 w-full justify-between"
          />
        </label>
        <label className="block text-sm font-medium">
          速度 · {bpm} BPM
          <input
            className="mt-3 w-full accent-brand"
            type="range"
            min="30"
            max="240"
            value={bpm}
            onChange={(event) => {
              const value = Number(event.target.value);
              setBpm(value);
              clock.setTempo(value);
            }}
          />
        </label>
        <label className="block text-sm font-medium">
          显示模式
          <Select<ModeValue>
            ariaLabel="显示模式"
            value={mode}
            options={MODE_OPTIONS}
            onChange={setMode}
            placement="bottom"
            className="mt-2 w-full justify-between"
          />
        </label>
        <label className="block text-sm font-medium">
          运动曲线
          <Select<MotionValue>
            ariaLabel="运动曲线"
            value={motion}
            options={MOTION_OPTIONS}
            onChange={setMotion}
            placement="bottom"
            className="mt-2 w-full justify-between"
          />
        </label>
        <div className="space-y-2 text-sm">
          {(
            [
              [mirror, setMirror, '镜像'],
              [guide, setGuide, '显示轨迹'],
              [numbers, setNumbers, '显示拍序'],
              [scrolling, setScrolling, '滚动跑道'],
              [reduce, setReduce, '减少动态效果'],
            ] as const
          ).map(([value, setter, title]) => (
            <label key={title} className="flex items-center gap-2">
              <input type="checkbox" checked={value} onChange={(event) => setter(event.target.checked)} />
              {title}
            </label>
          ))}
        </div>
      </aside></Card>

      <Card asChild><section className="min-w-0 p-4">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-divider pb-3">
          <h2 className="text-base font-semibold">节拍演示</h2>
        <div className="flex flex-wrap gap-2">
          {snapshot.status === 'playing' ? (
            <Button variant="default" type="button" onClick={() => { clock.pause(); setSnapshot(clock.read()); }}>
              暂停
            </Button>
          ) : (
            <Button variant="default" type="button" onClick={() => { clock.play(); setSnapshot(clock.read()); }}>
              播放
            </Button>
          )}
          <Button variant="outline" type="button" onClick={() => { clock.stop(); setSnapshot(clock.read()); }}>
            停止
          </Button>
          <Button variant="outline"
            onClick={() => seek(Math.ceil(snapshot.positionBeats) - 1)}
          >
            上一拍
          </Button>
          <Button variant="outline"
            onClick={() => seek(Math.floor(snapshot.positionBeats) + 1)}
          >
            下一拍
          </Button>
        </div>

        </div>
        <div className={mode === 'both' ? "mt-4 grid gap-4 md:grid-cols-2" : "mt-4 grid gap-4"}>
          {(mode === 'both' || mode === 'bounce') && (
            <div>
              <p className="mb-2 text-sm font-medium">均拍弹跳</p>
              <BeatVisualizer {...common} mode="bounce" />
            </div>
          )}
          {(mode === 'both' || mode === 'conducting') && (
            <div>
              <p className="mb-2 text-sm font-medium">指挥图式</p>
              <BeatVisualizer {...common} mode="conducting" />
            </div>
          )}
        </div>

        <label className="mt-8 block text-sm font-medium">
          手动位置 · {snapshot.positionBeats.toFixed(2)} 拍
          <input
            type="range"
            min="0"
            max={beats * 2}
            step="0.01"
            value={Math.min(snapshot.positionBeats, beats * 2)}
            onChange={(event) => seek(Number(event.target.value))}
            className="mt-3 w-full accent-brand"
          />
        </label>
        <div className="mt-5 border-t border-divider pt-4 font-mono text-sm text-secondary">
          第 {frame.barIndex + 1} 小节 · 第 {frame.beatIndex + 1} 拍 · 相位 {frame.phase.toFixed(2)} · {snapshot.status === 'playing' ? '播放中' : snapshot.status === 'paused' ? '已暂停' : '已停止'}
        </div>
        <p className="mt-5 text-sm leading-6 text-secondary">
          整数拍是小球的击拍点。拖动位置滑杆会暂停播放，方便观察拍间运动。「变速」还原弹跳与指挥折返的重音感，「匀速」让位移与时间线性对应；各图式相邻拍点等距，匀速下整小节速度一致。
        </p>
      </section></Card>
    </div>
  );
};

export default BeatVisualizer2D;
