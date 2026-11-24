# @hh-jianpu/beat-visualizer

独立节拍可视化组件。支持 2/4、3/4、4/4，BPM 以四分音符为单位。

```tsx
import { BeatVisualizer, createBeatClock } from '@hh-jianpu/beat-visualizer';
const clock = createBeatClock({ bpm: 120, now: () => performance.now() });
clock.play();
<BeatVisualizer meter={{ beatsPerBar: 4, beatUnit: 4 }} source={clock} mode="conducting" />;
```

外部时钟可实现 `BeatSource`，`read` 返回连续拍位置，`subscribe` 在状态和跳转变化时通知。`/core` 入口只包含纯计算与时钟，不依赖 React。

## 运动曲线

`motion` 控制小球在一个拍内的位移速度，默认 `'eased'`（变速）：

- `'eased'` — 弹跳为抛物线，最高点速度为 0；指挥图式为三次贝塞尔，拍点处最快、折返处放缓。
- `'uniform'` — 拍内位移与时间线性对应，速度恒定；指挥图式退化为拍点间的直线连线。三种图式的相邻拍点等距（2/4 88、3/4 97.59、4/4 83.23），所以匀速模式下整小节速度一致。

两种模式都在整数拍精确落在击拍点上，区别只在拍内运动。
