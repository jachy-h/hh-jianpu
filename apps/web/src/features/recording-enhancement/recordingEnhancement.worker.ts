import { renderRecording } from './recordingEnhancement';
import { analyzeTrack } from './track';

self.onmessage = ({ data }: MessageEvent<{ channels: Float32Array[]; rate: number }>) => {
  const { channels, rate } = data;
  const before = analyzeTrack(channels, rate);
  const wav = renderRecording(channels, rate);
  // 复用输入内存，按实际导出的 16 位 PCM 计算增强版指标。
  const pcm = new DataView(wav, 44);
  channels.forEach((channel, c) => {
    for (let i = 0; i < channel.length; i++) {
      channel[i] = pcm.getInt16((i * channels.length + c) * 2, true) / 32768;
    }
  });
  const after = analyzeTrack(channels, rate);
  self.postMessage({ wav, before, after }, { transfer: [wav] });
};
