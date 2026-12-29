import { AnimatePresence } from 'motion/react';
import { LabHeader } from '../components/Labs/LabHeader';
import { Button, Textarea } from '../components/ui/shadcn';
import { useEffect, useMemo, useRef, useState } from 'react';
import { parse } from '@hh-jianpu/core';
import { loadRecordingResultDefaults, saveRecordingResultDefaults } from '../components/Player/recordingResultDefaults';
import { HARMONICA_ARTWORK } from '../components/Player/result-templates';
import type { ResultArtworkPresentation } from '../components/Player/result-templates/artwork';
import { XIAO_ARTWORKS, getXiaoArtworkById, presentationForXiaoArtwork } from '../components/Player/result-templates/xiaoArtworks';
import { renderMoonlitResult, resultCanvasToBlob } from '../components/Player/result-templates/exportMoonlitResult';
import { exportPostcardResult } from '../components/Player/result-templates/exportPostcardResult';
import { ResultPostcard } from '../components/Player/result-templates/ResultPostcard';
import { PostcardMeasureControl } from '../components/Player/result-templates/PostcardMeasureControl';
import { createPostcardScore } from '../components/Player/result-templates/postcardScore';
import { getPostcardGeometry, POSTCARD_EXPORT_SCALE, POSTCARD_PREVIEW_MAX_WIDTH } from '../components/Player/result-templates/postcardGeometry';
import { ResultLabControls } from '../features/recording-result-lab/Controls';
import { ARTWORK_LABELS, DEFAULT_RESULT_LAB_CONFIG, EXAMPLE_RESULT, LAB_COPY, RESULT_LAB_TITLE, serializeResultLabConfig, type ArtworkKey, type LocalArtwork, type ResultLabConfig } from '../features/recording-result-lab/config';
import { Eye } from 'lucide-react';
import { RecordingResult } from '../components/Player/RecordingResult';
import './recording-result-lab.css';

type Mode = 'draft' | 'baseline' | 'saved';
type FileTarget = 'poster' | 'stamp';

function readArtwork(file: File): Promise<LocalArtwork> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error(LAB_COPY.fileError));
    reader.onload = () => {
      const source = reader.result;
      if (typeof source !== 'string') return reject(new Error(LAB_COPY.fileError));
      const image = new Image();
      image.src = source;
      void image.decode().then(() => resolve({ name: file.name, source }), reject);
    };
    reader.readAsDataURL(file);
  });
}

const FIRST_XIAO_ARTWORK = presentationForXiaoArtwork(XIAO_ARTWORKS[0]);

function selectArtwork(key: ArtworkKey, file: LocalArtwork | undefined, instrument: ResultLabConfig['instrument']): ResultArtworkPresentation {
  if (key === 'custom') {
    const base = instrument === 'xiao' ? FIRST_XIAO_ARTWORK : HARMONICA_ARTWORK;
    return { ...base, id: 'custom', label: file?.name ?? '本地图片', source: file?.source ?? base.source };
  }
  if (key === 'harmonica') return HARMONICA_ARTWORK;
  if (key === 'instrument') return instrument === 'xiao' ? FIRST_XIAO_ARTWORK : HARMONICA_ARTWORK;
  const xiao = getXiaoArtworkById(key);
  return xiao ? presentationForXiaoArtwork(xiao) : FIRST_XIAO_ARTWORK;
}

export default function RecordingResultLabPage() {
  const [previewOpen, setPreviewOpen] = useState(false);
  const [baseline, setBaseline] = useState(() => ({ ...DEFAULT_RESULT_LAB_CONFIG, ...loadRecordingResultDefaults() }));
  const [draft, setDraft] = useState(baseline);
  const [saved, setSaved] = useState<ResultLabConfig | null>(null);
  const [mode, setMode] = useState<Mode>('draft');
  const [message, setMessage] = useState('');
  const [copyFallback, setCopyFallback] = useState<string | null>(null);
  const [preview, setPreview] = useState<{ config: ResultLabConfig; url?: string; failed?: boolean } | null>(null);
  const fileRequests = useRef({ poster: 0, stamp: 0 });
  const svgRef = useRef<SVGSVGElement>(null);
  const config = mode === 'baseline' ? baseline : mode === 'saved' ? saved ?? draft : draft;

  const geometry = useMemo(() => getPostcardGeometry(config), [config]);
  const parsed = useMemo(() => parse(config.source), [config.source]);
  const score = parsed.score;
  const title = score?.metadata.title?.trim() || RESULT_LAB_TITLE;
  const poster = selectArtwork(config.posterArtwork, config.posterFile, config.instrument);
  const stamp = selectArtwork(config.stampArtwork, config.stampFile, config.instrument);
  const stampLabel = config.stampArtwork === 'instrument' || getXiaoArtworkById(config.stampArtwork)
    ? undefined
    : ARTWORK_LABELS[config.stampArtwork];
  const paper = geometry.paper;
  const excerpt = useMemo(() => score && paper ? createPostcardScore(score, undefined, true, config.firstMeasure, {
    paper, margin: config.margin, noteSize: config.noteSize, columns: config.columns, showLyrics: config.showLyrics,
  }) : null, [score, paper, config]);
  const canRender = !paper || Boolean(excerpt);

  useEffect(() => {
    if (!canRender) return;
    let active = true;
    let url: string | undefined;
    const timer = window.setTimeout(() => {
      const renderPoster = () => renderMoonlitResult({ ...EXAMPLE_RESULT, title }, config.instrument, poster.source, {
        fit: config.artFit,
        theme: poster.theme,
        scrim: poster.scrim,
        layout: poster.layout,
      });
      const source = svgRef.current;
      if (paper && !source) {
        setPreview({ config, failed: true });
        return;
      }
      const rendering = source && paper
        ? exportPostcardResult(source, renderPoster, poster.edgeColors, {
          geometry, posterArtwork: poster.source, extendArtwork: config.posterArtwork !== 'custom',
        })
        : renderPoster().then(resultCanvasToBlob);
      void rendering.then(blob => {
        if (!active) return;
        url = URL.createObjectURL(blob);
        setPreview({ config, url });
      }, () => {
        if (active) setPreview({ config, failed: true });
      });
    }, 100);
    return () => {
      active = false;
      window.clearTimeout(timer);
      if (url) URL.revokeObjectURL(url);
    };
  }, [canRender, config, geometry, paper, poster.edgeColors, poster.layout, poster.scrim, poster.source, poster.theme, stamp.source, title]);

  const current = preview?.config === config ? preview : null;
  const copyConfig = async () => {
    const data = serializeResultLabConfig(config);
    try {
      await navigator.clipboard.writeText(data);
      setMessage(LAB_COPY.copied);
      setCopyFallback(null);
    } catch {
      setCopyFallback(data);
      setMessage(LAB_COPY.copyFailed);
    }
  };

  const updateDraft = (patch: Partial<ResultLabConfig>) => {
    setCopyFallback(null);
    setMessage('');
    setDraft(previous => ({ ...previous, ...patch }));
  };

  const uploadFile = async (target: FileTarget, file: File) => {
    const request = ++fileRequests.current[target];
    try {
      const artwork = await readArtwork(file);
      if (fileRequests.current[target] === request) {
        updateDraft(target === 'poster' ? { posterFile: artwork } : { stampFile: artwork });
      }
    } catch {
      if (fileRequests.current[target] === request) setMessage(LAB_COPY.fileError);
    }
  };

  const saveDefaults = () => {
    const { instrument, columns, noteSize, margin } = config;
    const defaults = { instrument, columns, noteSize, margin };
    if (!saveRecordingResultDefaults(defaults)) {
      setMessage(LAB_COPY.defaultsSaveFailed);
      return;
    }
    setBaseline({ ...DEFAULT_RESULT_LAB_CONFIG, ...defaults });
    setMessage(LAB_COPY.defaultsSaved);
  };

  const resetDraft = () => {
    fileRequests.current.poster++;
    fileRequests.current.stamp++;
    setDraft({ ...baseline });
    setMode('draft');
    setMessage('');
    setCopyFallback(null);
  };

  const previewWidth = Math.min(POSTCARD_PREVIEW_MAX_WIDTH, geometry.width);
  const pngSize = `${geometry.width * POSTCARD_EXPORT_SCALE} × ${geometry.height * POSTCARD_EXPORT_SCALE}`;
  const status = !canRender ? score ? LAB_COPY.empty : LAB_COPY.invalid : current?.failed ? LAB_COPY.renderError : LAB_COPY.pending;

  return (
    <main className="lab-shell result-lab">
      <AnimatePresence>
        {previewOpen && score && (
          <RecordingResult clips={[]} onClose={() => setPreviewOpen(false)}
            result={{ clipId: 'lab-preview', scoreId: 'lab-preview', scoreSnapshot: score,
              createdAt: EXAMPLE_RESULT.createdAt, score: EXAMPLE_RESULT.score }} />
        )}
      </AnimatePresence>
      <LabHeader title={RESULT_LAB_TITLE} description="调整练习成绩与谱面的构图，预览并导出明信片。" />
      <div className="result-lab-workspace">
        <section className="result-lab-stage" aria-label={LAB_COPY.preview}>
          <div className="result-lab-stage-header">
            <h2>明信片预览</h2>
            <div className="result-lab-toolbar">
              <Button variant="ghost" disabled={!score} onClick={() => setPreviewOpen(true)}>
                <Eye size={16} aria-hidden />练习结束预览
              </Button>
              {current?.url && canRender
                ? <Button asChild><a download={`${title}-结算实验.png`} href={current.url}>{LAB_COPY.download}</a></Button>
                : <Button disabled>{LAB_COPY.download}</Button>}
            </div>
          </div>
          <div className="result-lab-toolbar result-lab-modes" role="group" aria-label="对比配置">
            {(['draft', 'baseline', 'saved'] as const).map(value => (
              <Button variant={mode === value ? 'default' : 'ghost'} key={value} aria-pressed={mode === value} disabled={value === 'saved' && !saved}
                onClick={() => { setMode(value); setMessage(''); setCopyFallback(null); }}>{LAB_COPY[value]}</Button>
            ))}
          </div>
          <div className="result-lab-image" style={{
            maxWidth: `min(${previewWidth}px, calc(74dvh * ${geometry.width / geometry.height}))`,
            aspectRatio: `${geometry.width} / ${geometry.height}`,
          }}>
            {current?.url && canRender
              ? <img src={current.url} alt={`${title} · ${LAB_COPY.preview}`} />
              : <p role="status">{status}</p>}
          </div>
          {excerpt && <div className="result-lab-render-source" aria-hidden="true">
            <ResultPostcard title={title} createdAt={EXAMPLE_RESULT.createdAt}
              instrument={config.instrument} artwork={stamp.source} artworkFit={config.artFit} stampLabel={stampLabel}
              excerpt={excerpt} svgRef={svgRef} />
          </div>}
          <div className="result-lab-dimensions">
            <span>PNG {pngSize}</span>
            {paper && <span>设计画布 · 成绩 {geometry.poster.width} × {geometry.poster.height} · 谱面 {paper.width} × {paper.height}</span>}
          </div>
          {paper && score && score.measures.length > 1 && (
            <div className="result-lab-excerpt">
              <PostcardMeasureControl key={config.sample} disabled={mode !== 'draft'} start={config.firstMeasure ?? excerpt?.start ?? 0}
                total={score.measures.length} excerpt={excerpt} onChange={firstMeasure => updateDraft({ firstMeasure })} />
            </div>
          )}
          <div className="result-lab-toolbar result-lab-actions">
            <Button variant="outline" onClick={() => { setSaved(draft); setMessage('已暂存实验配置'); }} disabled={mode !== 'draft'}>{LAB_COPY.save}</Button>
            <Button variant="outline" onClick={() => { void copyConfig(); }}>{LAB_COPY.copy}</Button>
            {mode === 'saved' && saved && (
              <Button variant="outline" onClick={() => { setDraft(saved); setMode('draft'); setMessage(''); }}>以这版继续调整</Button>
            )}
            <Button variant="outline" onClick={resetDraft}>{LAB_COPY.reset}</Button>
            <Button variant="outline" onClick={saveDefaults} disabled={mode === 'baseline'} aria-describedby="result-lab-save-defaults-hint">
              {LAB_COPY.saveDefaults}
            </Button>
          </div>
          <p id="result-lab-save-defaults-hint" className="result-lab-help">{LAB_COPY.saveDefaultsHint}</p>
          {message && <p className="result-lab-help" role="status">{message}</p>}
          {copyFallback && <Textarea className="result-lab-copy" readOnly rows={6} aria-label={LAB_COPY.copy} value={copyFallback} />}
          {paper && config.sample === 'custom' && parsed.errors.length > 0 && (
            <ul className="result-lab-errors" aria-label="简谱解析提示">
              {parsed.errors.slice(0, 4).map(({ position, message: diagnostic }, index) => (
                <li key={index}>第 {position.line} 行 · {diagnostic}</li>
              ))}
            </ul>
          )}
        </section>
        <ResultLabControls config={config} disabled={mode !== 'draft'} onChange={updateDraft}
          onFile={(target, file) => { void uploadFile(target, file); }} />
      </div>
    </main>
  );
}
