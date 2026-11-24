import React, { useEffect, useMemo, useState } from 'react';
import { BeatVisualizer, createBeatClock, resolveBeatFrame } from '@hh-jianpu/beat-visualizer';
import type { Meter } from '@hh-jianpu/beat-visualizer';
import { PillSelect } from './scene3d/PillSelect';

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
    <div className="grid gap-8 lg:grid-cols-[270px_1fr]">
      <aside className="space-y-6">
        <label className="block text-sm font-bold">
          拍号
          <PillSelect<BeatValue>
            label="拍号"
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
        <label className="block text-sm font-bold">
          速度 · {bpm} BPM
          <input
            className="mt-3 w-full accent-orange-800"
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
        <label className="block text-sm font-bold">
          显示模式
          <PillSelect<ModeValue>
            label="显示模式"
            value={mode}
            options={MODE_OPTIONS}
            onChange={setMode}
            placement="bottom"
            className="mt-2 w-full justify-between"
          />
        </label>
        <label className="block text-sm font-bold">
          运动曲线
          <PillSelect<MotionValue>
            label="运动曲线"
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
      </aside>

      <section>
        <div className="flex flex-wrap gap-2">
          {snapshot.status === 'playing' ? (
            <button onClick={() => clock.pause()} className="rounded bg-stone-800 px-5 py-2 text-white">
              暂停
            </button>
          ) : (
            <button onClick={() => clock.play()} className="rounded bg-stone-800 px-5 py-2 text-white">
              播放
            </button>
          )}
          <button onClick={() => clock.stop()} className="rounded border border-stone-500 px-4 py-2">
            停止
          </button>
          <button
            onClick={() => seek(Math.ceil(snapshot.positionBeats) - 1)}
            className="rounded border border-stone-500 px-4 py-2"
          >
            上一拍
          </button>
          <button
            onClick={() => seek(Math.floor(snapshot.positionBeats) + 1)}
            className="rounded border border-stone-500 px-4 py-2"
          >
            下一拍
          </button>
        </div>

        <div className="mt-6 grid gap-4 md:grid-cols-2">
          {(mode === 'both' || mode === 'bounce') && (
            <div>
              <p className="mb-2 text-sm font-bold">01 / 均拍弹跳</p>
              <BeatVisualizer {...common} mode="bounce" />
            </div>
          )}
          {(mode === 'both' || mode === 'conducting') && (
            <div>
              <p className="mb-2 text-sm font-bold">02 / 指挥图式</p>
              <BeatVisualizer {...common} mode="conducting" />
            </div>
          )}
        </div>

        <label className="mt-8 block text-sm font-bold">
          手动位置 · {snapshot.positionBeats.toFixed(2)} 拍
          <input
            type="range"
            min="0"
            max={beats * 2}
            step="0.01"
            value={Math.min(snapshot.positionBeats, beats * 2)}
            onChange={(event) => seek(Number(event.target.value))}
            className="mt-3 w-full accent-orange-800"
          />
        </label>
        <div className="mt-5 border-t border-stone-400 pt-4 font-mono text-sm text-stone-600">
          第 {frame.barIndex + 1} 小节 · 第 {frame.beatIndex + 1} 拍 · 相位 {frame.phase.toFixed(2)} · {snapshot.status}
        </div>
        <p className="mt-5 text-sm leading-6 text-stone-600">
          整数拍是小球的击拍点。拖动位置滑杆会暂停播放，方便观察拍间运动。「变速」还原弹跳与指挥折返的重音感，「匀速」让位移与时间线性对应；各图式相邻拍点等距，匀速下整小节速度一致。
        </p>
      </section>
    </div>
  );
};

export default BeatVisualizer2D;
