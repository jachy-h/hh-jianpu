import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useRecording, type RecordingClip } from './useRecording';
import RecordingResult from './RecordingResult';
import ButtonTip from '../ui/ButtonTip';
import Modal from '../ui/Modal';
import { formatRecordingDuration } from '../../services/recording';
import { scoreRecording } from '../../services/recordingScore';
import { useStore } from '../../store/useStore';
import type { Score } from '@hh-jianpu/core';

const MicrophoneIcon: React.FC = () => (
  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
    <rect x="9" y="3" width="6" height="11" rx="3" />
    <path d="M5 11a7 7 0 0 0 14 0" />
    <path d="M12 18v3" />
  </svg>
);

const StopIcon: React.FC = () => (
  <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
    <rect x="6" y="6" width="12" height="12" rx="2" />
  </svg>
);

const PlayIcon: React.FC = () => (
  <svg width="12" height="12" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
    <polygon points="8,5 20,12 8,19" />
  </svg>
);

const PauseIcon: React.FC = () => (
  <svg width="12" height="12" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
    <rect x="6" y="5" width="4" height="14" rx="1" />
    <rect x="14" y="5" width="4" height="14" rx="1" />
  </svg>
);

interface RecordingClipItemProps {
  readonly clip: RecordingClip;
  readonly score: Score | null;
  readonly onDelete: (id: string) => void;
  readonly onPlaybackState: (clip: RecordingClip, playing: boolean, currentTime: number) => void;
}

const RecordingClipItem: React.FC<RecordingClipItemProps> = ({ clip, score, onDelete, onPlaybackState }) => {
  const audioRef = useRef<HTMLAudioElement>(null);
  const [playing, setPlaying] = useState(false);
  const [progress, setProgress] = useState(0);
  const lastReportedTimeRef = useRef(-1);
  const rating = useMemo(() => scoreRecording(score, clip.pitchTrack), [score, clip.pitchTrack]);

  useEffect(() => () => { audioRef.current?.pause(); }, []);

  // MediaRecorder 的 webm 在部分浏览器里 duration 为 Infinity，
  // 不能等 timeupdate 里的 duration 校验通过才上报进度，否则蓝线不会前进。
  useEffect(() => {
    if (!playing) return;
    let frame = 0;
    const tick = () => {
      const audio = audioRef.current;
      if (audio && !audio.paused) {
        const current = audio.currentTime;
        if (current - lastReportedTimeRef.current >= 0.04 || current < lastReportedTimeRef.current) {
          lastReportedTimeRef.current = current;
          onPlaybackState(clip, true, current);
          if (Number.isFinite(audio.duration) && audio.duration > 0) {
            setProgress(Math.min(1, current / audio.duration));
          }
        }
      }
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [playing, clip, onPlaybackState]);

  const handleToggle = () => {
    const audio = audioRef.current;
    if (!audio) return;
    if (audio.paused) {
      if (Number.isFinite(audio.duration) && audio.currentTime >= audio.duration - 0.05) audio.currentTime = 0;
      void audio.play().catch(() => setPlaying(false));
    } else {
      audio.pause();
    }
  };

  const handleDelete = () => {
    audioRef.current?.pause();
    onDelete(clip.id);
  };

  return (
    <div
      className="flex w-full items-center gap-2 rounded-xl border border-barline bg-white/95 px-2 py-1.5 shadow-md"
      title={rating ? `总分 ${rating.total} 分 · 优秀 ${rating.excellentPercent}% · 有点偏 ${rating.offPercent}% · 覆盖 ${rating.practicedNoteCount}/${rating.totalNoteCount} 个音` : undefined}
    >
      <audio
        ref={audioRef}
        src={clip.url}
        preload="metadata"
        onPlay={() => {
          setPlaying(true);
          onPlaybackState(clip, true, audioRef.current?.currentTime ?? 0);
        }}
        onPause={() => {
          setPlaying(false);
          onPlaybackState(clip, false, audioRef.current?.currentTime ?? 0);
        }}
        onEnded={() => {
          setPlaying(false);
          setProgress(0);
          onPlaybackState(clip, false, 0);
        }}
        onTimeUpdate={() => {
          const audio = audioRef.current;
          if (!audio) return;
          if (Number.isFinite(audio.duration) && audio.duration > 0) {
            setProgress(Math.min(1, audio.currentTime / audio.duration));
          }
          if (!audio.paused) onPlaybackState(clip, true, audio.currentTime);
        }}
      />
      <button
        type="button"
        onClick={handleToggle}
        aria-label={playing ? '暂停试听录音' : `试听录音 ${formatRecordingDuration(clip.durationSec)}`}
        title={playing ? '暂停试听' : '试听录音'}
        className="grid h-7 w-7 shrink-0 place-items-center rounded-full bg-highlight text-white transition-colors hover:bg-blue-700"
      >
        {playing ? <PauseIcon /> : <PlayIcon />}
      </button>
      <div className="min-w-0 flex-1">
        <div className="flex items-center justify-between gap-2 text-[11px] leading-none text-ink">
          <span className="truncate">录音{rating ? ` · ${rating.gradeLabel}` : ''}</span>
          <span className="tabular-nums text-played">{formatRecordingDuration(clip.durationSec)}</span>
        </div>
        {rating && (
          <div className="mt-1 flex items-center justify-between gap-2 text-[10px] leading-none">
            <span className="font-semibold text-highlight">{rating.total} 分</span>
            <span className="truncate text-played">优秀 {rating.excellentPercent}% · 有点偏 {rating.offPercent}%</span>
          </div>
        )}
        <div className="mt-1 h-0.5 w-full overflow-hidden rounded-full bg-stone-200">
          <div className="h-full rounded-full bg-highlight transition-[width] duration-150" style={{ width: `${progress * 100}%` }} />
        </div>
      </div>
      <button
        type="button"
        onClick={handleDelete}
        aria-label="删除录音"
        title="删除录音"
        className="grid h-6 w-6 shrink-0 place-items-center rounded-full text-played transition-colors hover:bg-red-50 hover:text-error"
      >
        ✕
      </button>
    </div>
  );
};

interface RecordingControlProps {
  readonly layoutMode: 'natural' | 'aligned' | 'time';
  readonly onLayoutModeChange: (mode: 'natural' | 'aligned' | 'time') => void;
}

/** 播放栏里的录音按钮：静音播放曲谱动画，同时录制麦克风；完成的片段在按钮上方试听/删除。 */
const RecordingControl: React.FC<RecordingControlProps> = ({ layoutMode, onLayoutModeChange }) => {
  const {
    phase,
    clips,
    elapsedSec,
    lastResult,
    error,
    storagePromptOpen,
    needsDirectoryPermission,
    toggleRecording,
    selectStorageDirectory,
    authorizeDirectory,
    dismissStoragePrompt,
    showClipPitch,
    deleteClip,
    dismissError,
    dismissResult,
  } = useRecording();
  const score = useStore(state => state.score);
  const stackRef = useRef<HTMLDivElement>(null);
  const isRecording = phase !== 'idle';
  const [layoutPromptOpen, setLayoutPromptOpen] = useState(false);

  const handleRecordClick = () => {
    // 时值排版的横轴严格按拍长，更适合对照录音音高。
    if (phase === 'idle' && layoutMode !== 'time') {
      setLayoutPromptOpen(true);
      return;
    }
    toggleRecording();
  };

  const confirmLayoutSwitch = () => {
    onLayoutModeChange('time');
    setLayoutPromptOpen(false);
    toggleRecording();
  };

  const keepLayoutAndRecord = () => {
    setLayoutPromptOpen(false);
    toggleRecording();
  };

  // 开始新录音时暂停之前的试听，避免麦克风录入扬声器声音。
  useEffect(() => {
    if (!isRecording) return;
    stackRef.current?.querySelectorAll('audio').forEach(audio => audio.pause());
  }, [isRecording]);

  const statusText = phase === 'arming' ? '准备录音…' : phase === 'paused' ? '已暂停' : '录音中';

  return (
    <div className="relative">
      <div
        ref={stackRef}
        className="absolute bottom-full left-0 mb-2 flex max-h-[55vh] w-60 max-w-[calc(100vw-2rem)] flex-col-reverse gap-1.5 overflow-y-auto"
      >
        {isRecording && (
          <div
            role="status"
            className="flex items-center gap-2 self-start rounded-full border border-red-200 bg-red-50 px-3 py-1 text-xs font-medium text-error shadow-md"
          >
            <span className={`h-2 w-2 rounded-full bg-error ${phase === 'recording' ? 'animate-pulse' : ''}`} />
            <span>{statusText}</span>
            <span className="tabular-nums">{formatRecordingDuration(elapsedSec)}</span>
          </div>
        )}
        {needsDirectoryPermission && !isRecording && (
          <button
            type="button"
            onClick={() => void authorizeDirectory()}
            className="self-start rounded-full border border-amber-200 bg-amber-50 px-3 py-1 text-xs font-medium text-amber-700 shadow-md hover:bg-amber-100"
          >
            本地录音目录未授权 · 点击授权
          </button>
        )}
        {clips.map(clip => (
          <RecordingClipItem key={clip.id} clip={clip} score={score} onDelete={deleteClip} onPlaybackState={showClipPitch} />
        ))}
        {error && (
          <div role="alert" className="flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 px-3 py-1.5 text-xs text-error shadow-md">
            <span className="flex-1">{error}</span>
            <button type="button" onClick={dismissError} aria-label="关闭提示" className="rounded px-1 hover:bg-red-100">✕</button>
          </div>
        )}
      </div>

      <ButtonTip
        type="button"
        onClick={handleRecordClick}
        aria-pressed={isRecording}
        aria-label={isRecording ? '结束录音' : '录音'}
        tipContent={isRecording ? '结束录音' : '请确认乐器音调和谱的音调，不符合可改谱'}
        position="top"
        variant="nude"
        size="sm"
        className={`grid h-10 w-10 shrink-0 place-items-center rounded-lg !p-0 transition-colors ${
          isRecording ? 'bg-red-50 text-error hover:bg-red-100' : 'text-ink hover:bg-gray-100'
        }`}
      >
        {isRecording ? <StopIcon /> : <MicrophoneIcon />}
      </ButtonTip>

      <RecordingResult result={lastResult?.score ?? null} onClose={dismissResult} />

      <Modal
        open={storagePromptOpen}
        onClose={dismissStoragePrompt}
        onConfirm={() => void selectStorageDirectory()}
        labelledBy="recording-storage-title"
        className="max-w-sm"
      >
        <div className="overflow-y-auto p-5">
          <h2 id="recording-storage-title" className="text-base font-semibold">选择录音存储位置</h2>
          <p className="mt-2 text-sm leading-relaxed text-played">
            录音会保存到所选文件夹的「录音」目录，曲谱会保存到同一文件夹的「曲谱」目录。
            旧版目录中直接放在根目录的曲谱仍可正常读取。
          </p>
          <div className="mt-5 flex justify-end gap-2">
            <button
              type="button"
              onClick={dismissStoragePrompt}
              className="rounded-lg px-3 py-2 text-sm text-played hover:bg-stone-100"
            >
              取消
            </button>
            <button
              type="button"
              data-modal-autofocus
              onClick={() => void selectStorageDirectory()}
              className="rounded-lg bg-highlight px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700"
            >
              选择文件夹
            </button>
          </div>
        </div>
      </Modal>

      <Modal
        open={layoutPromptOpen}
        onClose={() => setLayoutPromptOpen(false)}
        onConfirm={confirmLayoutSwitch}
        labelledBy="recording-layout-title"
        className="max-w-sm"
      >
        <div className="overflow-y-auto p-5">
          <h2 id="recording-layout-title" className="text-base font-semibold">建议使用「时值排版」录音</h2>
          <p className="mt-2 text-sm leading-relaxed text-played">
            时值排版的横向间距与实际时值成比例，录制结束后的音高线会更容易和节奏对齐。
            是否立即切换？
          </p>
          <div className="mt-5 flex justify-end gap-2">
            <button
              type="button"
              onClick={keepLayoutAndRecord}
              className="rounded-lg px-3 py-2 text-sm text-played hover:bg-stone-100"
            >
              保持当前排版
            </button>
            <button
              type="button"
              data-modal-autofocus
              onClick={confirmLayoutSwitch}
              className="rounded-lg bg-highlight px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700"
            >
              切换并录音
            </button>
          </div>
        </div>
      </Modal>
    </div>
  );
};

export default RecordingControl;
