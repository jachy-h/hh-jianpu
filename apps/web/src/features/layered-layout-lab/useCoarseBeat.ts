import { useEffect, useRef, useState } from 'react';
import type { LayeredClock } from './clock';
import { getTotalBeats, resolveBeatPosition } from './model';
import type { BeatPosition, LayeredScore } from './types';

const END_EPSILON = 1e-4;

/**
 * 全局谱面的粗粒度读取器。
 * 它和 Zoom Strip 读取同一个 clock.readBeat()，但只在当前小节或事件变化时更新状态；
 * 密集三十二分音符不会按帧触发整张全局谱面重绘。
 */
export function useCoarseBeatPosition(
  score: LayeredScore,
  clock: LayeredClock,
  playing: boolean,
  revision: number,
  onEnd: () => void,
  onMeasureChange?: (measureId: string) => void,
): BeatPosition {
  const fallback = resolveBeatPosition(score, clock.readBeat()) as BeatPosition;
  const [position, setPosition] = useState<BeatPosition>(fallback);
  const keyRef = useRef('');
  const onEndRef = useRef(onEnd);
  onEndRef.current = onEnd;
  const onMeasureChangeRef = useRef(onMeasureChange);
  onMeasureChangeRef.current = onMeasureChange;

  useEffect(() => {
    let raf = 0;
    const totalBeats = getTotalBeats(score);
    const update = () => {
      const beat = clock.readBeat();
      if (playing && beat >= totalBeats - END_EPSILON) {
        onEndRef.current();
        return;
      }
      const next = resolveBeatPosition(score, beat);
      if (next) {
        const key = `${next.measure.id}:${next.event.id}`;
        if (key !== keyRef.current) {
          keyRef.current = key;
          setPosition(next);
          if (playing) onMeasureChangeRef.current?.(next.measure.id);
        }
      }
      if (playing) raf = requestAnimationFrame(update);
    };
    update();
    return () => cancelAnimationFrame(raf);
  }, [clock, playing, revision, score]);

  return position;
}
