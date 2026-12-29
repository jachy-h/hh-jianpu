import { EnhancementSwitch } from './EnhancementSwitch';
import { useRecordingOutput } from './RecordingOutput';
import { AnimatePresence } from 'motion/react';
import { CircleX } from 'lucide-react';
import { Button } from '../ui/shadcn';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import confetti from 'canvas-confetti';
import { readDesignColor } from '@hh-jianpu/score-view';
import { playRecordingResultSound } from '../../adapters/audio/recording-result-sound';
import { getPlaybackArea } from '../../services/playbackFocus';
import { getPracticeQuote } from '../../practiceQuotes';
import { isPartialRecording } from '../../services/recordingScore';
import { performanceCoverageLabel, RECORDING_COMPLETENESS_RULE, RECORDING_SCORE_RULE, recordingCompletenessLabel } from '../../services/recordingScoreConfig';
import Modal from '../ui/Modal';
import RecordingScoreTip from './RecordingScoreTip';

import { loadRecordingResultDefaults, saveRecordingResultDefaults } from './recordingResultDefaults';
import {
  resetRecordingResultLayout, RESULT_CONFIG_COPY, shouldShowResultArtworkPicker,
  type RecordingResultLayoutField,
} from './recordingResultConfig';
import { RecordingResultLayoutControl } from './RecordingResultLayoutControl';
import { getRecordingResultHistory } from './recordingResultHistory';
import type { RecordingClip, RecordingResultState } from './useRecording';
import type { ResultFormat, ResultInstrument, ResultStyle } from './recordingResultPreference';
import {
  createResultStyle, getResultInstrument, isPostcardResultStyle, loadResultStyle,
  POSTCARD_DOWNLOAD_HINT, POSTCARD_SECTION_UNAVAILABLE, POSTCARD_UNAVAILABLE,
  RESULT_FORMAT_OPTIONS, RESULT_INSTRUMENT_OPTIONS, loadResultHiddenParts, saveResultHiddenParts,
  saveResultStyle, type ResultHiddenParts,
} from './recordingResultPreference';
import { ArtworkPicker } from '../ArtworkPicker';
import { recordingResultTemplates, resolveResultArtwork, type ResultArtworkPresentation } from './result-templates';
import { formatResultDate } from './result-templates/resultChart';
import { ResultPostcard } from './result-templates/ResultPostcard';
import { createPostcardScore, DEFAULT_POSTCARD_SCORE_OPTIONS, getPracticedMeasureIndex, POSTCARD_DESKTOP_QUERY } from './result-templates/postcardScore';
import { PostcardMeasureControl } from './result-templates/PostcardMeasureControl';
import { exportPostcardResult } from './result-templates/exportPostcardResult';
import { DEFAULT_POSTCARD_GEOMETRY, DEFAULT_POSTCARD_OPTIONS, POSTCARD_PREVIEW_MAX_WIDTH } from './result-templates/postcardGeometry';
import { useMediaQuery } from '../../hooks/useMediaQuery';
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

export const RecordingResult: React.FC<RecordingResultProps> = ({ result, clips, onClose }) =>
  <AnimatePresence>{result && <RecordingResultDialog key={result.clipId} result={result} clips={clips} onClose={onClose} />}</AnimatePresence>;

const RecordingResultDialog: React.FC<RecordingResultProps & { result: RecordingResultState }> = ({ result, clips, onClose }) => {
  const [defaults, setDefaults] = useState(loadRecordingResultDefaults);
  const [hidden, setHidden] = useState(loadResultHiddenParts);
  const [style, setStyle] = useState(() => loadResultStyle(defaults.instrument));
  const [selectedArtworks, setSelectedArtworks] = useState<Partial<Record<ResultInstrument, ResultArtworkPresentation>>>(() => ({
    xiao: recordingResultTemplates.xiao.pickArtwork(),
    harmonica: recordingResultTemplates.harmonica.pickArtwork(),
  }));
  const [postcardSelection, setPostcardSelection] = useState<{ clipId: string; start: number } | null>(null);
  const [adjustOpen, setAdjustOpen] = useState(false);
  const postcardRef = useRef<SVGSVGElement>(null);
  const withPostcard = isPostcardResultStyle(style);
  const instrument = getResultInstrument(style);
  const desktop = useMediaQuery(POSTCARD_DESKTOP_QUERY);
  const selectedMeasure = postcardSelection?.clipId === result.clipId ? postcardSelection.start : undefined;
  const postcard = useMemo(() => withPostcard
    ? createPostcardScore(result.scoreSnapshot, result.firstPracticedNote, desktop, selectedMeasure, {
      ...DEFAULT_POSTCARD_SCORE_OPTIONS,
      columns: defaults.columns,
      noteSize: defaults.noteSize,
      margin: defaults.margin,
      paper: DEFAULT_POSTCARD_GEOMETRY.paper,
    })
    : null, [result, withPostcard, desktop, selectedMeasure, defaults]);
  const [downloadState, setDownloadState] = useState<{ clipId: string; phase: 'pending' | 'failed' } | null>(null);
  const points = useMemo(
    () => hidden.chart ? [] : getRecordingResultHistory(result, clips),
    [hidden.chart, result, clips],
  );
  const recorded = clips.find(clip => clip.id === result.clipId);
  const output = useRecordingOutput(recorded);
  const resultClipId = result.clipId;

  useEffect(() => {
    fireConfetti();
  }, [result]);

  useEffect(() => {
    return playRecordingResultSound();
  }, [resultClipId]);

  const { score } = result;
  const title = result.scoreSnapshot.metadata.title?.trim() || '未命名曲谱';
  const template = recordingResultTemplates[instrument];
  const artwork = selectedArtworks[instrument] ?? template.defaultArtwork;
  const { View, exportImage, renderPoster } = template;
  const templateProps = {
    title,
    createdAt: result.createdAt,
    score,
    points,
    quote: getPracticeQuote(result.clipId),
    hidden,
  };
  const downloadPhase = downloadState?.clipId === result.clipId ? downloadState.phase : undefined;
  const clipId = result.clipId;
  const measureCount = result.scoreSnapshot.measures.length;
  const canSelectMeasure = withPostcard && measureCount > 1 && postcard?.count !== measureCount;
  const startMeasure = selectedMeasure ?? postcard?.start ?? getPracticedMeasureIndex(result.scoreSnapshot, result.firstPracticedNote);
  const partial = isPartialRecording(score);

  const applyStyle = (nextStyle: ResultStyle) => {
    setStyle(nextStyle);
    saveResultStyle(nextStyle);
    setDownloadState(null);
  };

  const saveDefaults = (nextDefaults: typeof defaults) => {
    setDefaults(nextDefaults);
    saveRecordingResultDefaults(nextDefaults);
    setDownloadState(null);
  };

  const handleInstrumentChange = (nextInstrument: ResultInstrument) => {
    applyStyle(createResultStyle(nextInstrument, withPostcard ? 'postcard' : 'poster'));
    saveDefaults({ ...defaults, instrument: nextInstrument });
  };

  const handleFormatChange = (nextFormat: ResultFormat) => {
    applyStyle(createResultStyle(instrument, nextFormat));
  };

  const handleLayoutChange = (patch: Partial<Record<RecordingResultLayoutField, number>>) => {
    saveDefaults({ ...defaults, ...patch });
  };

  const handleHiddenChange = (nextHidden: ResultHiddenParts) => {
    setHidden(nextHidden);
    saveResultHiddenParts(nextHidden);
    setDownloadState(null);
  };

  const handleResetLayout = () => {
    saveDefaults(resetRecordingResultLayout(defaults));
  };

  const handleMeasureChange = (start: number) => {
    setPostcardSelection({ clipId, start });
    setDownloadState(null);
  };

  const handleArtworkChange = (artworkId: string) => {
    const nextArtwork = resolveResultArtwork(template, artworkId);
    if (nextArtwork.id === artwork.id) return;
    setSelectedArtworks(previous => ({ ...previous, [instrument]: nextArtwork }));
    setDownloadState(null);
  };

  const handleDownload = async () => {
    if (downloadPhase === 'pending' || (withPostcard && !postcardRef.current)) return;
    setDownloadState({ clipId, phase: 'pending' });
    try {
      const blob = withPostcard && postcardRef.current
        ? await exportPostcardResult(postcardRef.current, () => renderPoster(templateProps, artwork), artwork.edgeColors)
        : await exportImage(templateProps, artwork);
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
      returnFocus={getPlaybackArea}
      className={`z-[70] bg-dark-base/95 ${postcard ? 'practice-result-postcard-overlay' : ''}`}
    >
      <Button type="button" variant="unstyled" size="icon" className="practice-result-close"
        aria-label="关闭练习结果" onClick={onClose}>
        <CircleX size={26} strokeWidth={1.6} aria-hidden />
      </Button>
      <div className={`practice-result${postcard ? ' practice-result-with-postcard' : ''}`}
        style={postcard ? {
          '--postcard-preview-width': `${POSTCARD_PREVIEW_MAX_WIDTH}px`,
          '--postcard-poster-share': `${DEFAULT_POSTCARD_OPTIONS.posterShare}%`,
        } as React.CSSProperties : undefined}>
        {postcard ? (
          <div className="practice-result-spread">
            <div className="practice-result-left" data-instrument={instrument}>
              <View {...templateProps} artwork={artwork} />
            </div>
            <ResultPostcard title={title} createdAt={result.createdAt} instrument={instrument}
              artwork={artwork.source} excerpt={postcard} svgRef={postcardRef} />
          </div>
        ) : <View {...templateProps} artwork={artwork} />}

        <div className="practice-result-actions" data-expanded={adjustOpen}>
          <div className="practice-result-config">
            <div className="practice-result-segment" role="group" aria-label={RESULT_CONFIG_COPY.instrumentLabel}>
              {RESULT_INSTRUMENT_OPTIONS.map(option => (
                <Button variant="unstyled" size={null} type="button" key={option.id} aria-pressed={instrument === option.id}
                  disabled={downloadPhase === 'pending'} onClick={() => handleInstrumentChange(option.id)}>
                  {option.label}
                </Button>
              ))}
            </div>
            <div className="practice-result-segment" role="group" aria-label={RESULT_CONFIG_COPY.formatLabel}>
              {RESULT_FORMAT_OPTIONS.map(option => (
                <Button variant="unstyled" size={null} type="button" key={option.id} aria-pressed={(withPostcard ? 'postcard' : 'poster') === option.id}
                  disabled={downloadPhase === 'pending'} onClick={() => handleFormatChange(option.id)}>
                  {option.label}
                </Button>
              ))}
            </div>
            <Button variant="unstyled" size={null} type="button" className="practice-result-adjust" aria-expanded={adjustOpen}
              aria-controls="practice-result-settings" onClick={() => setAdjustOpen(open => !open)}>
              {adjustOpen ? RESULT_CONFIG_COPY.collapse : RESULT_CONFIG_COPY.adjust}
            </Button>
          </div>
          {adjustOpen && (
            <RecordingResultLayoutControl defaults={defaults} hidden={hidden} disabled={downloadPhase === 'pending'}
              onChange={handleLayoutChange} onHiddenChange={handleHiddenChange} onReset={handleResetLayout}>
              {shouldShowResultArtworkPicker(template.artworks.length) && (
                <ArtworkPicker
                  artworks={template.artworks}
                  selectedId={artwork.id}
                  onSelect={handleArtworkChange}
                  title={RESULT_CONFIG_COPY.artworkTitle}
                  hint={RESULT_CONFIG_COPY.artworkHint}
                  ariaLabelPrefix={RESULT_CONFIG_COPY.artworkAriaLabelPrefix}
                  tone="dark"
                  disabled={downloadPhase === 'pending'}
                />
              )}
              {canSelectMeasure && (
                <PostcardMeasureControl key={clipId} start={startMeasure} total={measureCount}
                  excerpt={postcard} disabled={downloadPhase === 'pending'} onChange={handleMeasureChange} />
              )}
            </RecordingResultLayoutControl>
          )}
          <Button variant="unstyled" size={null} type="button" className="practice-result-continue" onClick={onClose}>
            <span>继续练习</span>
            <span className="practice-result-continue-keys" aria-hidden="true">回车 / 空格</span>
          </Button>
          {recorded && <div className="flex items-center justify-center gap-4 py-1"><EnhancementSwitch />{output.download}</div>}
          <div className="practice-result-links">
            <RecordingScoreTip key={clipId}>
              <p>{partial && score.grade === 'keep-going' ? '这一段已经留下记录，下次再试试。' : score.message}</p>
              <p>{partial ? '片段' : '全曲'} · {score.completeness === undefined
                ? `覆盖 ${score.practicedNoteCount}/${score.totalNoteCount} 个音`
                : recordingCompletenessLabel(score.completeness)}
                {score.performanceCoverage !== undefined && ` · ${performanceCoverageLabel(score.performanceCoverage)}`}</p>
              <p>{RECORDING_SCORE_RULE}</p>
              <p>{RECORDING_COMPLETENESS_RULE}</p>
              <p>{RESULT_CONFIG_COPY.chartHint}</p>
            </RecordingScoreTip>
            <Button variant="unstyled" size={null} type="button" className="practice-result-download" onClick={handleDownload} disabled={downloadPhase === 'pending' || (withPostcard && !postcard)}
              aria-describedby={postcard ? 'practice-result-download-hint' : undefined}>
              {downloadPhase === 'pending' ? '正在生成…' : '下载图片'}
            </Button>
          </div>
          {postcard && (
            <p className="practice-result-download-hint" id="practice-result-download-hint">
              <svg width="22" height="15" viewBox="0 0 22 15" fill="none" stroke="currentColor" aria-hidden="true">
                <rect x="1" y="1" width="20" height="13" rx="2" /><path d="M9 1V14" />
              </svg>
              {POSTCARD_DOWNLOAD_HINT}
            </p>
          )}
          {withPostcard && !postcard && <p className="practice-result-error" role="status">{canSelectMeasure ? POSTCARD_SECTION_UNAVAILABLE : POSTCARD_UNAVAILABLE}</p>}
          {downloadPhase === 'failed' && <p className="practice-result-error" role="status">图片生成失败，请再试一次。</p>}
        </div>
      </div>
    </Modal>
  );
};

export default RecordingResult;
