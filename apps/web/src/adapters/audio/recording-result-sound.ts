const NOTES = [
  { midi: 69, offset: 0, duration: 0.24, level: 0.085 },
  { midi: 74, offset: 0.11, duration: 0.22, level: 0.09 },
  { midi: 78, offset: 0.27, duration: 0.48, level: 0.09 },
  { midi: 62, offset: 0.27, duration: 0.48, level: 0.03 },
] as const;

const ENVELOPE_FLOOR = 0.00005;
const CLOSE_FADE_SECONDS = 0.025;

type SoundContext = Pick<BaseAudioContext, 'currentTime' | 'createGain' | 'createOscillator'>;

/** 编排「落音」。基音留得较久，高频泛音只在软槌敲击时出现。 */
export function scheduleRecordingResultSound(context: SoundContext, destination: AudioNode): () => void {
  const output = context.createGain();
  output.connect(destination);

  const start = context.currentTime + 0.01;
  const active = new Map<OscillatorNode, { onset: number; end: number }>();
  for (const { midi, offset, duration, level } of NOTES) {
    const onset = start + offset;
    const frequency = 440 * 2 ** ((midi - 69) / 12);
    const partials = [
      { frequency, duration, level },
      { frequency: frequency * 4, duration: 0.065, level: level * 0.14 },
    ];

    for (const partial of partials) {
      const oscillator = context.createOscillator();
      const envelope = context.createGain();
      const end = onset + partial.duration;
      oscillator.frequency.value = partial.frequency;
      envelope.gain.setValueAtTime(0, onset);
      envelope.gain.linearRampToValueAtTime(partial.level, onset + 0.006);
      envelope.gain.exponentialRampToValueAtTime(partial.level * 0.08, onset + partial.duration * 0.65);
      envelope.gain.exponentialRampToValueAtTime(ENVELOPE_FLOOR, end);
      oscillator.connect(envelope).connect(output);
      active.set(oscillator, { onset, end });
      oscillator.onended = () => {
        oscillator.disconnect();
        envelope.disconnect();
        active.delete(oscillator);
        if (active.size === 0) output.disconnect();
      };
      oscillator.start(onset);
      oscillator.stop(end);
    }
  }

  return () => {
    if (active.size === 0) return;
    const now = context.currentTime;
    output.gain.setValueAtTime(1, now);
    output.gain.linearRampToValueAtTime(0, now + CLOSE_FADE_SECONDS);
    // 之后尚未起音的音符直接取消，避免关闭过程中再听见新音头。
    for (const [oscillator, { onset, end }] of active) {
      if (end > now) oscillator.stop(onset >= now ? now : Math.min(end, now + CLOSE_FADE_SECONDS));
    }
  };
}

/** 借用练习已激活的音频上下文，结算音与曲谱的 Transport 分开调度。 */
export function playRecordingResultSound(): () => void {
  let canceled = false;
  let stop: (() => void) | undefined;

  void import('tone').then(({ getContext }) => {
    if (canceled) return;
    const context = getContext();
    if (context.state === 'running') {
      stop = scheduleRecordingResultSound(context, context.rawContext.destination);
    }
  }).catch(() => { /* 音频不可用时，仍显示结算。 */ });

  return () => {
    canceled = true;
    stop?.();
  };
}
