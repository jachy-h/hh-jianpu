import React, { useEffect } from 'react';
import confetti from 'canvas-confetti';
import type { RecordingGrade, RecordingScore } from '../../services/recordingScore';
import Modal from '../ui/Modal';

interface RecordingResultProps {
  readonly result: RecordingScore | null;
  readonly onClose: () => void;
}

const GRADE_STYLES: Record<RecordingGrade, string> = {
  perfect: 'text-amber-400 drop-shadow-[0_0_32px_rgba(251,191,36,0.55)]',
  great: 'text-blue-500 drop-shadow-[0_0_28px_rgba(37,99,235,0.45)]',
  good: 'text-emerald-500 drop-shadow-[0_0_24px_rgba(16,185,129,0.4)]',
  'keep-going': 'text-violet-500 drop-shadow-[0_0_24px_rgba(139,92,246,0.4)]',
};

const CONFETTI_COLORS = ['#2563EB', '#16A34A', '#F59E0B', '#EC4899', '#8B5CF6', '#06B6D4', '#EF4444'];

/** 录音评语语音（MiniMax Speech-2.8-HD 合成），失败时回退到浏览器 TTS。 */
const FEEDBACK_AUDIO: Record<RecordingGrade, string> = {
  perfect: 'perfect.mp3',
  great: 'great.mp3',
  good: 'good.mp3',
  'keep-going': 'keep-going.mp3',
};

const FEEDBACK_AUDIO_BASE = `${import.meta.env.BASE_URL}audio/feedback/upbeat-woman/`;

const randomBetween = (min: number, max: number) => min + Math.random() * (max - min);

function fireConfetti() {
  const colors = [...CONFETTI_COLORS].sort(() => Math.random() - 0.5).slice(0, 4 + Math.floor(Math.random() * 3));
  const common = { colors, disableForReducedMotion: true, zIndex: 80 };
  const burst = (originX: number, angle: number, spread: number, count: number, scalar: number) => {
    confetti({
      ...common,
      particleCount: count,
      angle,
      spread,
      startVelocity: randomBetween(32, 52),
      decay: randomBetween(0.88, 0.94),
      scalar,
      drift: randomBetween(-0.45, 0.45),
      origin: { x: originX + randomBetween(-0.04, 0.04), y: 0.58 },
    });
  };
  burst(0, 62, randomBetween(48, 68), 70 + Math.floor(Math.random() * 50), randomBetween(0.8, 1.15));
  burst(1, 118, randomBetween(48, 68), 70 + Math.floor(Math.random() * 50), randomBetween(0.8, 1.15));
  const timer = window.setTimeout(() => {
    burst(0.5, 90, randomBetween(95, 140), 80 + Math.floor(Math.random() * 70), randomBetween(0.9, 1.25));
  }, 220);
  return () => window.clearTimeout(timer);
}

function speak(text: string) {
  if (typeof window === 'undefined' || !('speechSynthesis' in window) || typeof SpeechSynthesisUtterance === 'undefined') return;
  const synth = window.speechSynthesis;
  synth.cancel();
  const utterance = new SpeechSynthesisUtterance(text);
  utterance.lang = 'en-US';
  utterance.rate = 0.92;
  utterance.pitch = 1.08;
  utterance.volume = 1;
  const voice = synth.getVoices().find(item => item.lang.toLowerCase().startsWith('en-us'))
    ?? synth.getVoices().find(item => item.lang.toLowerCase().startsWith('en'));
  if (voice) utterance.voice = voice;
  synth.speak(utterance);
}

/** 播放对应评级的合成语音；文件缺失或播放被拦截时回退到浏览器 TTS。 */
function playFeedback(grade: RecordingGrade, spoken: string): () => void {
  if (typeof window === 'undefined' || typeof Audio === 'undefined') {
    speak(spoken);
    return () => {};
  }
  const audio = new Audio(`${FEEDBACK_AUDIO_BASE}${FEEDBACK_AUDIO[grade]}`);
  let fellBack = false;
  const fallback = () => {
    if (fellBack) return;
    fellBack = true;
    speak(spoken);
  };
  audio.addEventListener('error', fallback);
  void audio.play().catch(fallback);
  return () => {
    audio.removeEventListener('error', fallback);
    audio.pause();
    audio.removeAttribute('src');
    audio.load();
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) window.speechSynthesis.cancel();
  };
}

/** 录音结束后的音游式评分动效：大评分、彩带与语音播报。 */
export const RecordingResult: React.FC<RecordingResultProps> = ({ result, onClose }) => {
  useEffect(() => {
    if (!result) return;
    const clearConfetti = fireConfetti();
    return clearConfetti;
  }, [result]);

  useEffect(() => {
    if (!result) return;
    return playFeedback(result.grade, result.spoken);
  }, [result]);

  if (!result) return null;

  return (
    <Modal
      open
      variant="overlay"
      onClose={onClose}
      onConfirm={onClose}
      labelledBy="recording-result-title"
      className="z-[70] bg-stone-950/55 backdrop-blur-sm"
    >
      <div className="recording-result-card relative w-full max-w-md overflow-hidden rounded-[2rem] border border-white/60 bg-paper px-6 py-8 text-center shadow-2xl">
        <div aria-hidden="true" className="pointer-events-none absolute inset-x-8 top-0 h-44 rounded-full bg-gradient-to-b from-amber-200/70 via-amber-100/30 to-transparent blur-2xl" />
        <p className="relative text-[11px] font-semibold uppercase tracking-[0.35em] text-played">录音评分</p>
        <h2 id="recording-result-title" className={`recording-result-grade relative mt-4 text-6xl font-black tracking-tight sm:text-7xl ${GRADE_STYLES[result.grade]}`}>
          {result.headline}
        </h2>
        <p className="relative mt-2 text-lg font-semibold text-ink">{result.gradeLabel}</p>

        <div className="relative mt-6 flex items-end justify-center gap-1">
          <span className="recording-result-score text-7xl font-black tabular-nums text-highlight">{result.total}</span>
          <span className="pb-3 text-base font-semibold text-played">分</span>
        </div>

        <div className="relative mt-6 grid grid-cols-2 gap-3 text-sm">
          <div className="rounded-2xl bg-emerald-50 px-3 py-3">
            <p className="text-xs font-medium text-emerald-700">优秀</p>
            <p className="mt-1 text-2xl font-bold tabular-nums text-emerald-600">{result.excellentPercent}%</p>
          </div>
          <div className="rounded-2xl bg-amber-50 px-3 py-3">
            <p className="text-xs font-medium text-amber-700">有点偏</p>
            <p className="mt-1 text-2xl font-bold tabular-nums text-amber-600">{result.offPercent}%</p>
          </div>
        </div>

        <p className="relative mt-4 text-sm leading-6 text-played">{result.message}</p>
        <p className="relative mt-1 text-[11px] leading-5 text-played/80">
          {result.practicedNoteCount < result.totalNoteCount
            ? `本次按已练习的 ${result.practicedNoteCount} 个音评分（全曲 ${result.totalNoteCount} 个音）`
            : `本次按全曲 ${result.totalNoteCount} 个音评分`}
        </p>
        <p className="relative mt-0.5 text-[11px] leading-5 text-played/80">偏差半个音以内计为优秀；总分按优秀 100 分、有点偏 60 分加权。</p>
        <button
          type="button"
          onClick={onClose}
          className="relative mt-6 w-full rounded-xl bg-highlight px-4 py-3 text-sm font-semibold text-white transition-colors hover:bg-blue-700 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-highlight"
        >
          继续练习
        </button>
      </div>
    </Modal>
  );
};

export default RecordingResult;
