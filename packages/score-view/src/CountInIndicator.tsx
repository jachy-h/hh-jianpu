import React from 'react';

interface CountInIndicatorProps {
  readonly x: number;
  readonly y: number;
  readonly radius: number;
  readonly remaining: number;
  readonly total: number;
}

/**
 * 预备拍提示：显示在第一个音符左侧，按真实拍点更新剩余拍数并触发一次脉冲动画。
 * 由调用方在拍数变化时重新挂载，以重启动画。
 */
export const CountInIndicator: React.FC<CountInIndicatorProps> = ({ x, y, radius, remaining, total }) => (
  <g
    className="score-count-in"
    data-count-in={remaining}
    role="img"
    aria-label={`预备拍，还剩 ${remaining} 拍`}
    transform={`translate(${x} ${y})`}
    pointerEvents="none"
  >
    <title>{`预备拍：共 ${Math.max(total, remaining)} 拍，还剩 ${remaining} 拍`}</title>
    <circle className="score-count-in__pulse" r={radius + 1} />
    <g className="score-count-in__beat">
      <circle className="score-count-in__disc" r={radius} />
      <text className="score-count-in__number" y={radius * 0.06} fontSize={radius * 1.3} textAnchor="middle" dominantBaseline="central">
        {remaining}
      </text>
    </g>
  </g>
);
