import React, { useState } from 'react';
import BeatVisualizer2D from '../features/beat-visualizer-lab/BeatVisualizer2D';
import { Metronome3D } from '../features/beat-visualizer-lab/scene3d/Metronome3D';

type LabTab = '3d' | '2d';

const TABS: readonly { id: LabTab; label: string; hint: string }[] = [
  { id: '3d', label: '三维微缩世界', hint: 'Low Poly Metronome' },
  { id: '2d', label: '二维图形', hint: 'Bounce & Conducting' },
];

const BeatVisualizerLabPage: React.FC = () => {
  const [tab, setTab] = useState<LabTab>('3d');

  return (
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
                {tab === '3d'
                  ? '一颗低多边形小球在无限延伸的石头路径上跳跃，每次落地就是一次节拍。用速度、拍号和音效，观察一座微缩世界如何回应节奏。'
                  : '用小球观察均拍与指挥手势，调整速度，逐拍探索。二维图形保留原有的 2/4、3/4、4/4 与变速曲线。'}
              </p>
            </div>
            <div role="tablist" aria-label="节拍可视化模式" className="flex rounded-full border border-stone-400/70 bg-white/55 p-1 shadow-sm">
              {TABS.map((item) => {
                const active = tab === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    onClick={() => setTab(item.id)}
                    className={`rounded-full px-4 py-2 text-left text-xs font-semibold transition sm:px-5 ${
                      active ? 'bg-stone-800 text-[#f8f4e9] shadow-sm' : 'text-stone-600 hover:bg-white/70'
                    }`}
                  >
                    <span className="block">{item.label}</span>
                    <span className={`mt-0.5 block text-[9px] font-normal tracking-[0.14em] ${active ? 'text-[#f8f4e9]/60' : 'text-stone-400'}`}>
                      {item.hint}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        </header>

        <div role="tabpanel" aria-label={tab === '3d' ? '三维微缩世界' : '二维图形'}>
          {tab === '3d' ? (
            <>
              <Metronome3D />
              <div className="mt-5 flex flex-wrap items-center gap-x-5 gap-y-2 text-xs text-stone-500">
                <span className="flex items-center gap-1.5">
                  <span className="h-1.5 w-1.5 rounded-full bg-[#e2785c]" /> 落地即一拍
                </span>
                <span className="flex items-center gap-1.5">
                  <span className="h-1.5 w-1.5 rounded-full bg-[#3f6f62]" /> 平台循环复用
                </span>
                <span className="flex items-center gap-1.5">
                  <span className="h-1.5 w-1.5 rounded-full bg-[#c9a25e]" /> 音画共用 AudioContext 时钟
                </span>
              </div>
              <p className="mt-4 max-w-3xl text-sm leading-6 text-stone-600">
                点击播放后，小球会随每一拍起跳。BPM 越高，平台间距越近、跳跃越矮、越紧凑；拍号中的重拍会有更明显的落地下沉和粒子反馈。拖动「路径形态」与「起伏预设」可以组合出直线、弯曲、山脊、湍流等不同波形；远处平台会先淡出并隐入云雾。
              </p>
            </>
          ) : (
            <BeatVisualizer2D />
          )}
        </div>
      </div>
    </main>
  );
};

export default BeatVisualizerLabPage;
