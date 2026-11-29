import React from 'react';
import BeatVisualizer2D from '../features/beat-visualizer-lab/BeatVisualizer2D';

const BeatVisualizerLabPage: React.FC = () => (
  <main className="min-h-screen bg-[#eee9dc] text-stone-800">
    <div className="mx-auto max-w-6xl px-4 py-6 sm:px-10 sm:py-8">
      <a className="text-sm text-stone-600 underline" href="#/help">
        ← 返回帮助
      </a>

      <header className="mb-6 mt-6 border-b border-stone-400 pb-5 sm:mb-7 sm:mt-8 sm:pb-6">
        <div className="flex flex-wrap items-end justify-between gap-5 sm:gap-6">
          <div>
            <p className="font-mono text-xs tracking-[.25em] text-orange-800">RHYTHM LAB / 01</p>
            <h1 className="mt-2 font-serif text-3xl font-bold sm:mt-3 sm:text-5xl">节拍可视化实验室</h1>
            <p className="mt-2 max-w-xl text-sm text-stone-600 sm:mt-3 sm:text-base">
              用小球观察均拍与指挥手势，调整速度，逐拍探索。二维图形保留原有的 2/4、3/4、4/4 与变速曲线。
            </p>
          </div>
          <a
            className="group flex items-center gap-2 rounded-full border border-stone-400/70 bg-white/55 px-5 py-2.5 text-xs font-semibold text-stone-700 shadow-sm transition hover:bg-white/80"
            href="/labs/beat-visualizer-3d/"
            target="_blank"
            rel="noopener noreferrer"
          >
            <span>
              前往三维微缩世界
              <span className="mt-0.5 block text-[9px] font-normal tracking-[0.14em] text-stone-400">
                FLYING ISLAND METRONOME
              </span>
            </span>
            <span className="text-base text-stone-400 transition group-hover:text-stone-700" aria-hidden="true">
              ↗
            </span>
          </a>
        </div>
      </header>

      <BeatVisualizer2D />
    </div>
  </main>
);

export default BeatVisualizerLabPage;
