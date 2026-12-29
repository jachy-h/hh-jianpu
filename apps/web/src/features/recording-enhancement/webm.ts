/** 文件选择器可能将同一份 WebM 录音标记为视频，甚至不给 MIME。 */
export function isWebM(blob: Blob) {
  return /^(audio|video)\/webm(?:;|$)/i.test(blob.type)
    || ('name' in blob && typeof blob.name === 'string' && /\.webm$/i.test(blob.name));
}

/** 只转换主音轨，避免播放器依赖 WebM 的视频编码及不完整的时长元数据。 */
export async function extractWebMAudio(blob: Blob) {
  const { BlobSource, BufferTarget, Conversion, Input, Output, WavOutputFormat, WEBM } = await import('mediabunny');
  const input = new Input({ source: new BlobSource(blob), formats: [WEBM] });
  try {
    const target = new BufferTarget();
    const conversion = await Conversion.init({
      input,
      output: new Output({ format: new WavOutputFormat(), target }),
      tracks: 'primary',
      video: { discard: true },
      audio: { codec: 'pcm-s16', sampleRate: 48000 },
    });
    if (!conversion.isValid) throw new Error('WebM 无可解码音轨');
    await conversion.execute();
    if (!target.buffer) throw new Error('WebM 音轨为空');
    return new Blob([target.buffer], { type: 'audio/wav' });
  } finally {
    input.dispose();
  }
}
