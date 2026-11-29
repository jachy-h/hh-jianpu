import React from 'react';
import packageInfo from '../../package.json';
import { Metronome3D } from '../../src/features/beat-visualizer-lab/scene3d/Metronome3D';
import {
  ForcedLandscapeContext,
  useForcedLandscapeMedia,
} from '../../src/features/beat-visualizer-lab/scene3d/ForcedLandscapeContext';

/**
 * 三维微缩世界的最终部署页。
 *
 * 只渲染三维场景本身，不包含实验室的标题、说明和页脚；
 * 场景填满整个视口，内部的播放、拍号和音效控件仍然保留。
 */
const StandaloneBeatVisualizer3D: React.FC = () => {
  const forcedLandscape = useForcedLandscapeMedia();

  return (
    <ForcedLandscapeContext.Provider value={forcedLandscape}>
      <main className="lab3d-stage" aria-label="三维微缩世界">
        <Metronome3D fill />
        <span className="lab3d-version" aria-label={`版本 ${packageInfo.version}`}>
          v{packageInfo.version}
        </span>
      </main>
    </ForcedLandscapeContext.Provider>
  );
};

export default StandaloneBeatVisualizer3D;
