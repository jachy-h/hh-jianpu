import { renderRecording } from './recordingEnhancement';

self.onmessage = ({ data }: MessageEvent<{ channels: Float32Array[]; rate: number }>) => {
  const wav = renderRecording(data.channels, data.rate);
  self.postMessage(wav, { transfer: [wav] });
};
