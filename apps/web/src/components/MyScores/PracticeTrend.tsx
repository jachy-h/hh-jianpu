import React from 'react';
import type { RecordingGrade } from '../../services/recordingScore';
import {
  TREND_BAR_PX,
  TREND_SLOT_PX,
  trendBarHeight,
  visibleTrendBars,
  type PracticeTrendPoint,
} from '../../services/practiceTrend';

interface PracticeTrendProps {
  readonly points: readonly PracticeTrendPoint[];
  /** 列表宽度能放下的格子数；由页面共享的 ResizeObserver 换算。 */
  readonly slotCount: number;
}

/** 与「我的录音」的评级点同色，靠透明度压成背景板。 */
const GRADE_FILL_CLASS: Record<RecordingGrade, string> = {
  perfect: 'fill-success-mark/15',
  great: 'fill-highlight/15',
  good: 'fill-countdown-mark/15',
  'keep-going': 'fill-divider/25',
};

const GRADES: readonly RecordingGrade[] = ['perfect', 'great', 'good', 'keep-going'];

function round(value: number): number {
  return Math.round(value * 100) / 100;
}

/**
 * 曲谱列表的背景练习趋势。
 *
 * 绝对定位，不占文档流、不改变行高与间距；横轴每格固定像素，
 * 纵轴是录音评分，柱高最多到行高的一半，其余留给标题和时间。
 */
const PracticeTrend: React.FC<PracticeTrendProps> = ({ points, slotCount }) => {
  const bars = visibleTrendBars(points, slotCount);
  if (bars.length === 0) return null;

  const paths: Record<RecordingGrade, string[]> = {
    perfect: [],
    great: [],
    good: [],
    'keep-going': [],
  };

  bars.forEach((bar, index) => {
    if (!bar) return;
    const height = trendBarHeight(bar.total);
    if (height <= 0) return;
    const x = round(index * TREND_SLOT_PX + (TREND_SLOT_PX - TREND_BAR_PX) / 2);
    const y = round(100 - height);
    paths[bar.grade].push(`M${x} ${y}h${TREND_BAR_PX}v${round(height)}h-${TREND_BAR_PX}z`);
  });

  return (
    <div
      aria-hidden="true"
      className="pointer-events-none absolute inset-0 overflow-hidden"
    >
      <svg
        className="h-full w-full"
        viewBox={`0 0 ${slotCount * TREND_SLOT_PX} 100`}
        preserveAspectRatio="none"
        focusable="false"
        role="presentation"
      >
        {GRADES.map(grade => (
          paths[grade].length > 0 ? (
            <path key={grade} className={GRADE_FILL_CLASS[grade]} d={paths[grade].join('')} />
          ) : null
        ))}
      </svg>
    </div>
  );
};

export default PracticeTrend;
