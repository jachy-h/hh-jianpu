import { measure, type Quality } from './quality';

export interface Track extends Quality {
  peaks: number[];
  frames: Quality['values'][];
  duration: number;
}

/** 每半秒测量一次，读数随播放头更新。波形以各声道的绝对峰值绘制。 */
export function analyzeTrack(channels: Float32Array[], rate: number): Track {
  const length = channels[0].length;
  const peaks = Array<number>(240).fill(0);
  const frames: Quality['values'][] = [];
  const window = Math.round(rate / 2);
  for (const channel of channels) {
    for (let i = 0; i < length; i++) {
      const k = Math.floor(i * peaks.length / length);
      peaks[k] = Math.max(peaks[k], Math.abs(channel[i]));
    }
  }
  for (let i = 0; i < length; i += window) {
    const samples = channels.map(channel => channel.subarray(i, i + window));
    frames.push(measure(samples, rate).values);
  }
  return { ...measure(channels, rate), duration: length / rate, peaks, frames };
}

export interface Progress {
  fraction: number;
  next: number;
  done: boolean;
  ranges: [number, number][];
}

/** 只累计媒体元素实际播放过的区间，跳转、重播均不增加覆盖率。 */
export function coverage(played: TimeRanges, duration: number): Progress {
  let heard = 0;
  let next = 0;
  const ranges: [number, number][] = [];
  for (let i = 0; i < played.length; i++) {
    const start = Math.max(0, played.start(i));
    const end = Math.min(duration, played.end(i));
    if (end <= start) continue;
    ranges.push([start, end]);
    heard += end - start;
    if (start <= next + 0.015) next = end;
  }
  const done = duration > 0 && next >= duration - 0.001 && heard >= duration * 0.99;
  return { fraction: done ? 1 : Math.min(0.999, heard / duration || 0), next, done, ranges };
}
