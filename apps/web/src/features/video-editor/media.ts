import {
  Input,
  BlobSource,
  ALL_FORMATS,
  canEncodeVideo,
  canEncodeAudio,
} from 'mediabunny';
import type { Project } from '@hh-jianpu/video-core';
export const openInput = (file: Blob) =>
  new Input({ source: new BlobSource(file), formats: ALL_FORMATS });
export async function inspect(file: File): Promise<Project['assets'][number]> {
  const common = {
    id: crypto.randomUUID(),
    name: file.name,
    rotation: 0,
    audio: false,
    duration: 0,
  };
  if (file.type.startsWith('image/')) {
    if (!['image/jpeg', 'image/png'].includes(file.type))
      throw Error('请选择 PNG 或 JPEG 图片');
    const img = await createImageBitmap(file);
    const { width, height } = img;
    img.close();
    return { ...common, kind: 'image', width, height };
  }
  const input = openInput(file);
  try {
    const v = await input.getPrimaryVideoTrack(),
      a = await input.getPrimaryAudioTrack();
    if (!v || !(await v.canDecode()) || (a && !(await a.canDecode())))
      throw Error('无法解码 ' + file.name + '，请使用 H.264 / AAC MP4');
    const duration = Math.round(
      ((await input.computeDuration()) - (await input.getFirstTimestamp())) *
        1e6,
    );
    if (!Number.isSafeInteger(duration) || duration <= 0)
      throw Error('无法读取时长');
    return {
      ...common,
      kind: 'video',
      duration,
      width: await v.getDisplayWidth(),
      height: await v.getDisplayHeight(),
      audio: !!a,
      rotation: await v.getRotation(),
    };
  } finally {
    input.dispose();
  }
}
export async function supported(width: number, height: number) {
  try {
    return (
      typeof OffscreenCanvas !== 'undefined' &&
      (await canEncodeVideo('avc', { width, height, bitrate: 6000000 })) &&
      (await canEncodeAudio('aac', {
        numberOfChannels: 2,
        sampleRate: 48000,
        bitrate: 160000,
      }))
    );
  } catch {
    return false;
  }
}
