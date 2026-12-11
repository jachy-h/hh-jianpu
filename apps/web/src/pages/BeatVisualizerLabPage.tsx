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
        </div>
      </header>

      <BeatVisualizer2D />
    </div>
  </main>
);

export default BeatVisualizerLabPage;
