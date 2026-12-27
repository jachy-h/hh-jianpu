import React, { useEffect, useRef, useState } from 'react';
import type { OmrProgress, OmrStage } from '@hh-jianpu/omr';
import { estimateRecognitionMs, formatDuration, readTimingSamples, refineEstimate } from '../../services/ocr/timing';
import './RecognitionWaiting.css';

export type RecognitionPhase = 'loading' | 'recognize';

interface RecognitionWaitingProps {
  readonly active: boolean;
  readonly phase: RecognitionPhase;
  readonly progress: OmrProgress | null;
  /** 当前图片像素数，用于选择相近的历史耗时样本。 */
  readonly pixels: number;
  /** overlay 覆盖父容器（Labs）；inline 作为普通区块嵌入（编辑器导入面板）。 */
  readonly variant?: 'overlay' | 'inline' | 'compact';
}

const STEPS: readonly { readonly label: string; readonly stages: readonly OmrStage[] }[] = [
  { label: '读取', stages: ['decode'] },
  { label: '分析', stages: ['geometry', 'screening'] },
  { label: '识别', stages: ['recognize', 'verify'] },
  { label: '校对', stages: ['assemble'] },
];

const stepIndex = (stage?: OmrStage): number => {
  if (!stage) return 0;
  const index = STEPS.findIndex((step) => step.stages.includes(stage));
  return index < 0 ? 0 : index;
};

export const RecognitionWaiting: React.FC<RecognitionWaitingProps> = ({ active, phase, progress, pixels, variant = 'overlay' }) => {
  const [now, setNow] = useState(0);
  const [estimate, setEstimate] = useState(0);
  const [hasHistory, setHasHistory] = useState(false);
  const startRef = useRef(0);
  const estimateRef = useRef(0);
  const lastFractionRef = useRef(-1);
  const lastStageRef = useRef<OmrStage | null>(null);

  useEffect(() => {
    if (!active || phase !== 'recognize') return;
    const started = performance.now();
    const samples = readTimingSamples();
    const initial = estimateRecognitionMs(pixels, samples);
    startRef.current = started;
    estimateRef.current = initial;
    lastFractionRef.current = -1;
    lastStageRef.current = null;
    setEstimate(initial);
    setHasHistory(samples.length > 0);
    setNow(started);

    const timer = window.setInterval(() => {
      const current = performance.now();
      setNow(current);
      const elapsed = current - startRef.current;
      // 实际耗时明显超过预估时，只在还未接近完成时补一次，避免剩余时间长时间停在 0。
      if (elapsed > estimateRef.current + 900 && lastFractionRef.current < 0.9) {
        estimateRef.current = elapsed + 2500;
        setEstimate(estimateRef.current);
      }
    }, 500);
    return () => window.clearInterval(timer);
  }, [active, phase, pixels]);

  useEffect(() => {
    if (!active || phase !== 'recognize' || !progress) return;
    const advanced = progress.fraction - lastFractionRef.current >= 0.015
      || progress.stage !== lastStageRef.current;
    if (!advanced) return;
    lastFractionRef.current = progress.fraction;
    lastStageRef.current = progress.stage;
    const elapsed = performance.now() - startRef.current;
    const next = refineEstimate(estimateRef.current, elapsed, progress.fraction);
    estimateRef.current = next;
    setEstimate(next);
    setNow(performance.now());
  }, [active, phase, progress]);

  if (!active) return null;

  const elapsed = phase === 'recognize' && startRef.current ? Math.max(0, now - startRef.current) : 0;
  const remaining = Math.max(0, estimate - elapsed);
  const fraction = progress?.fraction ?? 0;
  const percent = Math.round(fraction * 100);
  const activeStep = stepIndex(progress?.stage);
  const label = phase === 'loading' ? '正在读取图片…' : progress?.label ?? '正在准备识别…';
  const estimatedText = estimate > 0 ? formatDuration(estimate) : '估算中';
  const remainingText = estimate <= 0 ? '估算中' : remaining <= 700 ? '即将完成' : formatDuration(remaining);
  const timeText = `预计 ${estimatedText}，剩余 ${remainingText}`;

  if (variant === 'compact') return (
    <div className="mb-4 rounded-lg bg-selection px-3 py-2.5">
      <div className="mb-2 flex flex-wrap items-center justify-between gap-1 text-xs leading-5">
        <span className="font-medium text-link" role="status">{label}</span>
        <span className="tabular-nums text-secondary">{progress && `${percent}% · `}{remainingText === '即将完成' ? remainingText : '剩余 ' + remainingText}</span>
      </div>
      <div role="progressbar" aria-label="识谱进度" aria-valuenow={progress ? percent : undefined}
        className="h-1 overflow-hidden rounded-full bg-paper">
        <div className="h-full rounded-full bg-brand transition-[width] motion-reduce:transition-none" style={{ width: percent + '%' }} />
      </div>
    </div>
  );

  return (
    <div className={`recognition-transcribing${variant === 'inline' ? ' recognition-transcribing-inline' : ''}`} aria-busy="true">
      <div className="recognition-transcribing-card" aria-hidden="true">
        <div className="recognition-transcribing-notes">
          <span>1</span><span>2</span><span>3</span><span>4</span>
          <i />
        </div>
        <div className="recognition-ledger">
          <div className="recognition-ledger-row"><i /><i /><i /><i /><i /></div>
          <div className="recognition-ledger-row"><i /><i /><i /><i /></div>
          <div className="recognition-ledger-row"><i /><i /><i /><i /><i /><i /></div>
          <span className="recognition-ledger-scan" />
        </div>
      </div>

      <div className="recognition-transcribing-copy">
        <p className="recognition-transcribing-label" role="status">{label}</p>
        {phase === 'recognize'
          ? <p className="recognition-transcribing-time">
              <span>预计 {estimatedText}</span>
              <span>剩余 {remainingText}</span>
            </p>
          : <p className="recognition-transcribing-time"><span>图片就绪后开始识别</span></p>}

        <div
          className={`recognition-transcribing-track${progress ? ' is-determined' : ''}`}
          role="progressbar"
          aria-label="识谱进度"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={progress ? percent : undefined}
          aria-valuetext={progress ? `${label}，${percent}%，${timeText}` : '进度未知'}
        >
          <i style={progress ? { width: `${percent}%` } : undefined} />
        </div>

        {phase === 'recognize' && !hasHistory && (
          <p className="recognition-transcribing-note">首次识别需要加载模型，可能稍久</p>
        )}

        {phase === 'recognize' && (
          <ol className="recognition-transcribing-steps" aria-hidden="true">
            {STEPS.map((step, index) => (
              <li key={step.label} data-state={index < activeStep ? 'done' : index === activeStep ? 'active' : 'todo'}>
                {step.label}
              </li>
            ))}
          </ol>
        )}
      </div>
    </div>
  );
};
