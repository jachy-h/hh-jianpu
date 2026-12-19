import { LabHeader } from '../components/Labs/LabHeader';
import React from 'react';
import BeatVisualizer2D from '../features/beat-visualizer-lab/BeatVisualizer2D';

const BeatVisualizerLabPage: React.FC = () => (
  <main className="lab-shell min-h-screen bg-canvas text-ink">
    <div className="mx-auto max-w-[70rem]">
      <LabHeader title="节拍可视化" description="调整速度，用小球观察均拍与指挥手势。" />

      <BeatVisualizer2D />
    </div>
  </main>
);

export default BeatVisualizerLabPage;
