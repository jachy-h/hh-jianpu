import React, { useEffect, useMemo, useState } from 'react';
import confetti from 'canvas-confetti';
import { readDesignColor } from '@hh-jianpu/score-view';
import { playRecordingResultSound } from '../../adapters/audio/recording-result-sound';
import { getPracticeQuote } from '../../practiceQuotes';
import Modal from '../ui/Modal';
import Select from '../ui/Select';
import RecordingScoreTip from './RecordingScoreTip';

import { getRecordingResultHistory } from './recordingResultHistory';
import type { RecordingClip, RecordingResultState } from './useRecording';
import type { ResultInstrument } from './recordingResultPreference';
import { loadResultInstrument, RESULT_INSTRUMENT_OPTIONS, saveResultInstrument } from './recordingResultPreference';
import { recordingResultTemplates } from './result-templates';
import { formatResultDate } from './result-templates/resultChart';
import './RecordingResult.css';

interface RecordingResultProps {
  readonly result: RecordingResultState | null;
  readonly clips: readonly RecordingClip[];
  readonly onClose: () => void;
}

function fireConfetti() {
  const colors = getComputedStyle(document.documentElement);
  void confetti({
    colors: ['primary', 'accent', 'accent-warm'].map(name => {
      const color = readDesignColor(name, colors);
      // canvas-confetti 通过十六进制读取粒子颜色。
      return '#' + color.slice(4, -1).split(',').map(channel => Number(channel).toString(16).padStart(2, '0')).join('');
    }),
    particleCount: 30,
    ticks: 115,
    startVelocity: 23,
    spread: 58,
    origin: { x: 0.5, y: 0.42 },
    disableForReducedMotion: true,
    zIndex: 80,
  });
}

export const RecordingResult: React.FC<RecordingResultProps> = ({ result, clips, onClose }) => {
  const [instrument, setInstrument] = useState(loadResultInstrument);
  const [downloadState, setDownloadState] = useState<{ clipId: string; phase: 'pending' | 'failed' } | null>(null);
  const points = useMemo(() => result ? getRecordingResultHistory(result, clips) : [], [result, clips]);
  const resultClipId = result?.clipId;

  useEffect(() => {
    if (!result) return;
    fireConfetti();
  }, [result]);

  useEffect(() => {
    if (!resultClipId) return;
    return playRecordingResultSound();
  }, [resultClipId]);

  if (!result) return null;
  const { score } = result;
  const title = result.scoreSnapshot.metadata.title?.trim() || '未命名曲谱';
  const { View, exportImage } = recordingResultTemplates[instrument];
  const templateProps = {
    title,
    createdAt: result.createdAt,
    score,
    points,
    quote: getPracticeQuote(result.clipId),
  };
  const downloadPhase = downloadState?.clipId === result.clipId ? downloadState.phase : undefined;
  const clipId = result.clipId;
  const partial = score.practicedNoteCount < score.totalNoteCount;

  const handleInstrumentChange = (nextInstrument: ResultInstrument) => {
    setInstrument(nextInstrument);
    saveResultInstrument(nextInstrument);
    setDownloadState(null);
  };

  const handleDownload = async () => {
    if (downloadPhase === 'pending') return;
    setDownloadState({ clipId, phase: 'pending' });
    try {
      const blob = await exportImage(templateProps);
      const url = URL.createObjectURL(blob);
      try {
        const fileTitle = title.replace(/[<>:"/\\|?*]/g, '_').trim().slice(0, 80) || '练习海报';
        const link = document.createElement('a');
        link.href = url;
        link.download = `${fileTitle}-${formatResultDate(new Date(templateProps.createdAt))}.png`;
        document.body.append(link);
        try {
          link.click();
        } finally {
          link.remove();
        }
      } finally {
        window.setTimeout(() => URL.revokeObjectURL(url), 30_000);
      }
      setDownloadState(state => state?.clipId === clipId ? null : state);
    } catch {
      setDownloadState(state => state?.clipId === clipId ? { clipId, phase: 'failed' } : state);
    }
  };

  return (
    <Modal
      open
      variant="overlay"
      onClose={onClose}
      onConfirm={onClose}
      labelledBy="recording-result-title"
      closeOnBackdrop={false}
      className="z-[70] bg-dark-base/95"
    >
      <div className="practice-result">
        <View {...templateProps} />

        <div className="practice-result-actions">
          <div className="practice-result-instrument">
            <span>海报乐器</span>
            <Select
              ariaLabel="海报乐器"
              tone="dark"
              size="md"
              placement="top"
              align="right"
              value={instrument}
              options={RESULT_INSTRUMENT_OPTIONS.map(option => ({ value: option.id, label: option.label }))}
              onChange={handleInstrumentChange}
              disabled={downloadPhase === 'pending'}
              className="min-w-[6.5rem]"
            />
          </div>
          <button type="button" className="practice-result-continue" onClick={onClose}>
            <span>继续练习</span>
            <span className="practice-result-continue-keys" aria-hidden="true">回车 / 空格</span>
          </button>
          <div className="practice-result-links">
            <RecordingScoreTip key={clipId}>
              <p>{partial && score.grade === 'keep-going' ? '这一段已经留下记录，下次再试试。' : score.message}</p>
              <p>{partial
                ? `片段 · ${score.practicedNoteCount} / ${score.totalNoteCount} 音`
                : `全曲 · ${score.totalNoteCount} 音`}</p>
              <p>偏差半个音以内计为优秀，半个音到 1.5 个半音计为良好，超过 1.5 个半音计为偏差。总分按优秀 100 分、良好 70 分、偏差 40 分加权。</p>
              <p>折线包含本曲最近 10 次有效成绩。历史录音按本次曲谱重新评分，改谱会影响分数，删除的录音会从折线移除。</p>
            </RecordingScoreTip>
            <button type="button" className="practice-result-download" onClick={handleDownload} disabled={downloadPhase === 'pending'}>
              {downloadPhase === 'pending' ? '正在生成…' : '下载图片'}
            </button>
          </div>
          {downloadPhase === 'failed' && <p className="practice-result-error" role="status">图片生成失败，请再试一次。</p>}
        </div>
      </div>
    </Modal>
  );
};

export default RecordingResult;
