import {
  AudioSample,
  AudioSampleSink,
  AudioSampleSource,
  CanvasSink,
  CanvasSource,
  Output,
  Mp4OutputFormat,
  StreamTarget,
  type InputAudioTrack,
} from 'mediabunny';
import {
  geometry,
  pages,
  current,
  timeline,
  type Project,
} from '@hh-jianpu/video-core';
import { openInput, supported } from './media';

const rate = 48000;
// Keep only a decoded packet and one second of stereo PCM in memory.
// Use absolute sample positions to avoid accumulating rounding errors across cuts.
async function sound(
  track: InputAudioTrack | null,
  out: AudioSampleSource,
  origin: number,
  start: number,
  end: number,
) {
  const packets = track
    ? new AudioSampleSink(track).samples(
        Math.max(0, origin - 0.25),
        origin + (end - start) / 1e6,
      )
    : null;
  let packet: AudioSample | undefined,
    pcm = new Float32Array(0);
  const first = Math.round((start * rate) / 1e6),
    last = Math.round((end * rate) / 1e6);
  try {
    for (let pos = first; pos < last; pos += rate) {
      const count = Math.min(rate, last - pos),
        data = new Float32Array(count * 2);
      if (packets)
        for (let i = 0; i < count; i++) {
          const t = origin + (pos + i - first) / rate;
          while (!packet || packet.timestamp + packet.duration <= t) {
            packet?.close();
            const next = await packets.next();
            if (next.done) {
              packet = undefined;
              break;
            }
            packet = next.value;
            pcm = new Float32Array(
              packet.numberOfChannels * packet.numberOfFrames,
            );
            packet.copyTo(pcm, { format: 'f32', planeIndex: 0 });
          }
          if (!packet) break;
          if (t < packet.timestamp) continue;
          const channels = packet.numberOfChannels;
          const at =
            Math.min(
              packet.numberOfFrames - 1,
              Math.floor((t - packet.timestamp) * packet.sampleRate),
            ) * channels;
          data[i * 2] = pcm[at];
          data[i * 2 + 1] = pcm[at + (channels > 1 ? 1 : 0)];
        }
      const sample = new AudioSample({
        data,
        format: 'f32',
        numberOfChannels: 2,
        sampleRate: rate,
        timestamp: pos / rate,
      });
      try {
        await out.add(sample);
      } finally {
        sample.close();
      }
    }
  } finally {
    packet?.close();
    await packets?.return();
  }
}
type Task = {
  p: Project;
  files: Map<string, Blob>;
  handle: FileSystemFileHandle;
};
async function encode({ p, files, handle }: Task) {
  const { width, height } = geometry(p);
  if (!(await supported(width, height)))
    throw Error(
      '设备不支持 H.264 / AAC 编码，请备份项目并换用桌面 Chrome 或 Edge',
    );
  const canvas = new OffscreenCanvas(width, height),
    ctx = canvas.getContext('2d', { alpha: false })!;
  const stream = await handle.createWritable();
  const target = new StreamTarget(
    new WritableStream({ write: (chunk) => stream.write(chunk) }),
    { chunked: true, chunkSize: 4 * 1024 * 1024 },
  );
  const output = new Output({
    format: new Mp4OutputFormat({ fastStart: false }),
    target,
  });
  const video = new CanvasSource(canvas, { codec: 'avc', bitrate: 6000000 }),
    audio = new AudioSampleSource({ codec: 'aac', bitrate: 160000 });
  output.addVideoTrack(video, { frameRate: 30 });
  output.addAudioTrack(audio);
  const list = timeline(p),
    total = list[list.length - 1].end;
  let bitmap: ImageBitmap | undefined,
    key = '';
  try {
    await output.start();
    for (const { clip: c, start, end } of list) {
      const input = openInput(files.get(c.asset)!);
      try {
        const track = await input.getPrimaryVideoTrack();
        if (!track) throw Error('视频轨道缺失');
        const origin = (await input.getFirstTimestamp()) + c.start / 1e6;
        const g = geometry(p, c);
        const first = Math.ceil((start * 30) / 1e6),
          last = Math.ceil((end * 30) / 1e6);
        async function picture() {
          const sink = new CanvasSink(track!, { poolSize: 2 });
          function* times() {
            for (let f = first; f < last; f++)
              yield Math.max(0, origin + f / 30 - start / 1e6);
          }
          let f = first;
          for await (const frame of sink.canvasesAtTimestamps(times())) {
            const at = Math.max(
              c.start,
              Math.min(c.end - 1, c.start + Math.round((f * 1e6) / 30) - start),
            );
            const page = pages(p, c)[current(p, c, at) - 1];
            if (key !== page.asset) {
              bitmap?.close();
              bitmap = await createImageBitmap(files.get(page.asset)!);
              key = page.asset;
            }
            const img = bitmap!;
            ctx.fillStyle = 'white';
            ctx.fillRect(0, 0, width, height);
            ctx.save();
            ctx.beginPath();
            ctx.rect(g.videoX, g.videoY, g.videoW, g.videoH);
            ctx.clip();
            if (frame)
              ctx.drawImage(
                frame.canvas,
                g.videoX + g.dx,
                g.videoY + g.dy,
                g.dw,
                g.dh,
              );
            ctx.restore();
            if (g.gradient) {
              const fade = ctx.createLinearGradient(0, g.y, 0, g.y + g.h);
              fade.addColorStop(0.8, 'white');
              fade.addColorStop(1, 'rgba(255,255,255,0)');
              ctx.fillStyle = fade;
            }
            ctx.fillRect(g.x, g.y, g.w, g.h);
            const sh = img.height * (page.to - page.from),
              ph = g.h * (g.gradient ? 0.8 : 1),
              s = Math.min(g.w / img.width, ph / sh);
            ctx.drawImage(
              img,
              0,
              img.height * page.from,
              img.width,
              sh,
              g.x + (g.w - img.width * s) / 2,
              g.y + (ph - sh * s) / 2,
              img.width * s,
              sh * s,
            );
            await video.add(f / 30, 1 / 30);
            if (f % 10 === 0)
              self.postMessage({
                progress: Math.floor((f * 1e8) / 30 / total),
              });
            f++;
          }
        }
        await Promise.all([
          picture(),
          sound(await input.getPrimaryAudioTrack(), audio, origin, start, end),
        ]);
      } finally {
        input.dispose();
      }
    }
    video.close();
    audio.close();
    await output.finalize();
    await stream.close();
    self.postMessage({ done: true });
  } catch (e) {
    await stream.abort().catch(() => {});
    throw e;
  } finally {
    bitmap?.close();
  }
}
self.onmessage = (event: MessageEvent<Task>) => {
  encode(event.data).catch((e) => self.postMessage({ error: String(e) }));
};
