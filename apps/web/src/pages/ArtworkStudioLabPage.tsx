import { ArrowUpRight, Plus } from 'lucide-react';
import Select from '../components/ui/Select';
import { LabHeader } from '../components/Labs/LabHeader';
import { Button, Input, Textarea, Badge, Card } from '../components/ui/shadcn';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ARTWORK_INSTRUMENT_OPTIONS, ARTWORK_STUDIO_COPY as COPY, ARTWORK_STUDIO_TITLE, BATCH_ID_PATTERN, DEFAULT_EDGE_COLORS,
  HEX_COLOR_PATTERN, MAX_ARTWORK_PROMPT_LENGTH, MAX_STYLES, MAX_UPLOAD_BYTES, MIN_UPLOAD_LONG_EDGE, SAMPLE_STYLES, SLUG_PATTERN,
  STUDIO_STEP_LABELS, TARGET_MASTER_SIZE, defaultBasePromptFor, defaultBatchIdFor, getArtworkInstrumentLabel, getArtworkInstrumentOption,
  isArtworkIdForInstrument, nextNumberForStatus, suggestArtworkId, type ArtworkStyleInput,
} from '../features/artwork-studio/config';
import type { ArtworkInstrument } from '../components/Player/result-templates/artwork';
import { ARTWORK_POOLS } from '../components/Player/result-templates/artworkPools';
import {
  confirmStudioSelection, enhanceStudioArtworks, fetchLatestStudioBatch, fetchStudioHistory, fetchStudioStatus, generateStudioPreviews,
  ideateStudioStyles, importStudioArtworks, sampleArtworkEdgeColors, studioFileUrl, uploadStudioArtwork,
  type StudioBatch, type StudioIdea, type StudioItem, type StudioResult, type StudioStatus,
} from '../features/artwork-studio/api';
import './artwork-studio-lab.css';

interface ImportDraft {
  readonly artworkId: string;
  readonly label: string;
  readonly edgeColors: readonly [string, string];
}

type BusyKind = null | 'confirm' | 'preview' | 'enhance' | 'import' | 'ideate' | 'upload';
type StudioView = 'studio' | 'upload' | 'history';

interface UploadFileInfo {
  readonly filename: string;
  readonly dataUrl: string;
  readonly width: number;
  readonly height: number;
}

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('read failed'));
    reader.onload = () => {
      if (typeof reader.result === 'string') resolve(reader.result);
      else reject(new Error('read failed'));
    };
    reader.readAsDataURL(file);
  });
}

function readImageDimensions(source: string): Promise<{ readonly width: number; readonly height: number }> {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve({ width: image.naturalWidth, height: image.naturalHeight });
    image.onerror = () => reject(new Error('decode failed'));
    image.src = source;
  });
}

function errorMessage(error: unknown, fallback = COPY.fallbackError): string {
  return error instanceof Error && error.message ? error.message : fallback;
}

function isDefaultEdgeColors(colors: readonly [string, string]): boolean {
  return colors[0].toLowerCase() === DEFAULT_EDGE_COLORS[0] && colors[1].toLowerCase() === DEFAULT_EDGE_COLORS[1];
}

function artworkNumber(id: string): number {
  const match = /^(?:xiao|harmonica|piano)-(\d+)-/.exec(id);
  return match ? Number.parseInt(match[1], 10) : 0;
}

function suggestedBatchId(instrument: ArtworkInstrument, latestBatchId: string | null | undefined): string {
  const base = defaultBatchIdFor(instrument);
  if (!latestBatchId || !latestBatchId.startsWith(base)) return base;
  if (latestBatchId === base) return `${base}-2`;
  const suffix = Number.parseInt(latestBatchId.slice(base.length + 1), 10);
  if (Number.isSafeInteger(suffix) && suffix > 0) return `${base}-${suffix + 1}`;
  return `${base}-2`;
}

type HistoryInstrumentFilter = 'all' | ArtworkInstrument;
const HISTORY_FILTERS: readonly HistoryInstrumentFilter[] = ['all', 'xiao', 'harmonica', 'piano'];

function buildImportDrafts(
  batch: StudioBatch,
  nextNumber: number,
  previous: Readonly<Record<string, ImportDraft>> = {},
  instrument: ArtworkInstrument = batch.instrument ?? 'xiao',
): Record<string, ImportDraft> {
  const drafts: Record<string, ImportDraft> = {};
  const usedNumbers = new Set<number>();
  for (const item of batch.items) {
    if (item.imported) usedNumbers.add(artworkNumber(item.imported.artworkId));
  }
  const remaining: StudioItem[] = [];
  for (const item of batch.items) {
    if (!item.master || item.imported) continue;
    const existing = previous[item.slug];
    if (existing) {
      drafts[item.slug] = existing;
      usedNumbers.add(artworkNumber(existing.artworkId));
    } else {
      remaining.push(item);
    }
  }
  let candidate = Math.max(1, nextNumber);
  for (const item of remaining) {
    while (usedNumbers.has(candidate)) candidate += 1;
    usedNumbers.add(candidate);
    drafts[item.slug] = {
      artworkId: suggestArtworkId(candidate, item.slug, instrument),
      label: item.name,
      edgeColors: [...DEFAULT_EDGE_COLORS],
    };
    candidate += 1;
  }
  return drafts;
}

function applySampledColors(
  drafts: Readonly<Record<string, ImportDraft>>,
  slug: string,
  colors: readonly [string, string],
): Record<string, ImportDraft> {
  const current = drafts[slug];
  if (!current || !isDefaultEdgeColors(current.edgeColors)) return { ...drafts };
  return { ...drafts, [slug]: { ...current, edgeColors: [colors[0], colors[1]] } };
}

function validateStyleForm(batchId: string, basePrompt: string, styles: readonly ArtworkStyleInput[]): string | null {
  if (!BATCH_ID_PATTERN.test(batchId.trim())) return COPY.validationErrors.batchId;
  if (!basePrompt.trim()) return COPY.validationErrors.basePrompt;
  if (styles.length === 0) return COPY.validationErrors.noStyles;
  if (styles.length > MAX_STYLES) return COPY.validationErrors.tooManyStyles;
  const slugs = new Set<string>();
  for (const style of styles) {
    const name = style.name.trim();
    const slug = style.slug.trim();
    if (!slug || !SLUG_PATTERN.test(slug)) return COPY.validationErrors.styleSlug;
    if (slugs.has(slug)) return COPY.validationErrors.duplicateSlug;
    slugs.add(slug);
    if (!name || name.length > 40) return COPY.validationErrors.styleName;
    if (!style.prompt.trim()) return COPY.validationErrors.stylePrompt;
  }
  return null;
}

function validateImportDrafts(
  items: readonly StudioItem[],
  drafts: Readonly<Record<string, ImportDraft>>,
  instrument: ArtworkInstrument,
): string | null {
  const ids = new Set<string>();
  const instrumentLabel = getArtworkInstrumentLabel(instrument);
  for (const item of items) {
    if (!item.master || item.imported) continue;
    const draft = drafts[item.slug];
    if (!draft) return COPY.validationErrors.artworkIdRequiredFor(instrumentLabel);
    const artworkId = draft.artworkId.trim();
    if (!artworkId) return COPY.validationErrors.artworkIdRequiredFor(instrumentLabel);
    if (!isArtworkIdForInstrument(artworkId, instrument)) {
      return COPY.validationErrors.artworkIdInvalidFor(artworkId, instrumentLabel);
    }
    if (ids.has(artworkId)) return COPY.validationErrors.duplicateArtworkId;
    ids.add(artworkId);
    if (!draft.label.trim() || draft.label.trim().length > 40) return COPY.validationErrors.label;
    if (!HEX_COLOR_PATTERN.test(draft.edgeColors[0]) || !HEX_COLOR_PATTERN.test(draft.edgeColors[1])) {
      return COPY.validationErrors.edgeColorsInvalid;
    }
  }
  return null;
}

function formatHistoryTime(value: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  const pad = (part: number) => String(part).padStart(2, '0');
  return `${date.getFullYear()}.${pad(date.getMonth() + 1)}.${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

function fullPromptForBatch(batch: StudioBatch, item: StudioItem): string {
  return batch.basePrompt.trim() ? `${item.prompt.trim()}\n${batch.basePrompt.trim()}` : item.prompt.trim();
}

interface ArtworkStudioLabPageProps {
  readonly initialView?: StudioView;
  readonly initialStep?: number;
  readonly initialHistoryInstrument?: HistoryInstrumentFilter;
}

const ArtworkStudioLabPage: React.FC<ArtworkStudioLabPageProps> = ({
  initialView = 'studio',
  initialStep = 0,
  initialHistoryInstrument = 'all',
}) => {
  const [status, setStatus] = useState<StudioStatus | null>(null);
  const [statusLoading, setStatusLoading] = useState(true);
  const [serviceError, setServiceError] = useState('');
  const [view, setView] = useState<StudioView>(initialView);
  const [activeStep, setActiveStep] = useState(() => Math.min(STUDIO_STEP_LABELS.length - 1, Math.max(0, Math.trunc(initialStep))));
  const [selectedInstrument, setSelectedInstrument] = useState<ArtworkInstrument>('xiao');
  const [batchId, setBatchId] = useState(() => defaultBatchIdFor('xiao'));
  const [basePrompt, setBasePrompt] = useState(() => defaultBasePromptFor('xiao'));
  const [styles, setStyles] = useState<ArtworkStyleInput[]>([]);
  const [batch, setBatch] = useState<StudioBatch | null>(null);
  const [importDrafts, setImportDrafts] = useState<Record<string, ImportDraft>>({});
  const [ideationBrief, setIdeationBrief] = useState('');
  const [ideationCount, setIdeationCount] = useState(6);
  const [ideas, setIdeas] = useState<readonly StudioIdea[]>([]);
  const [uploadInstrument, setUploadInstrument] = useState<ArtworkInstrument>('xiao');
  const [uploadFile, setUploadFile] = useState<UploadFileInfo | null>(null);
  const [uploadArtworkId, setUploadArtworkId] = useState('');
  const [uploadLabel, setUploadLabel] = useState('');
  const [uploadPrompt, setUploadPrompt] = useState('');
  const [uploadEdgeColors, setUploadEdgeColors] = useState<readonly [string, string]>(DEFAULT_EDGE_COLORS);
  const [uploadSampling, setUploadSampling] = useState(false);
  const [uploadedArtworkId, setUploadedArtworkId] = useState('');
  const [historyInstrument, setHistoryInstrument] = useState<HistoryInstrumentFilter>(initialHistoryInstrument);
  const [historyBatches, setHistoryBatches] = useState<readonly StudioBatch[]>([]);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [historyError, setHistoryError] = useState('');
  const [historyReloadKey, setHistoryReloadKey] = useState(0);
  const [busy, setBusy] = useState<BusyKind>(null);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const mounted = useRef(true);

  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; };
  }, []);

  useEffect(() => {
    let cancelled = false;
    const load = async () => {
      setStatusLoading(true);
      setServiceError('');
      try {
        const nextStatus = await fetchStudioStatus();
        if (cancelled) return;
        setStatus(nextStatus);
        if (!nextStatus.latestBatchId) return;
        const latest = await fetchLatestStudioBatch();
        if (cancelled || !latest.batch) return;
        const loaded = latest.batch;
        const loadedInstrument: ArtworkInstrument = loaded.instrument ?? 'xiao';
        setSelectedInstrument(loadedInstrument);
        setBatch(loaded);
        setBatchId(loaded.batchId);
        setBasePrompt(loaded.basePrompt);
        setStyles(loaded.items.map(item => ({ slug: item.slug, name: item.name, prompt: item.prompt })));
        setImportDrafts(buildImportDrafts(loaded, nextNumberForStatus(nextStatus, loadedInstrument), {}, loadedInstrument));
        if (loaded.items.some(item => item.imported)) setActiveStep(3);
        else if (loaded.items.some(item => item.master)) setActiveStep(2);
        else if (loaded.items.some(item => item.confirmed)) setActiveStep(1);
        else setActiveStep(0);
        setNotice(COPY.batchLoaded(loaded.batchId));
        for (const item of loaded.items) {
          if (!item.master || item.imported) continue;
          const source = studioFileUrl(loaded.batchId, 'masters', item.slug, item.master.generatedAt);
          void sampleArtworkEdgeColors(source)
            .then(colors => {
              if (!cancelled) setImportDrafts(previous => applySampledColors(previous, item.slug, colors));
            })
            .catch(() => undefined);
        }
      } catch (failure) {
        if (!cancelled) setServiceError(errorMessage(failure));
      } finally {
        if (!cancelled) setStatusLoading(false);
      }
    };
    void load();
    return () => { cancelled = true; };
  }, []);

  useEffect(() => {
    if (view !== 'history') return;
    let cancelled = false;
    setHistoryLoading(true);
    setHistoryError('');
    void fetchStudioHistory()
      .then(result => {
        if (!cancelled) setHistoryBatches(result.batches);
      })
      .catch(failure => {
        if (!cancelled) setHistoryError(errorMessage(failure));
      })
      .finally(() => {
        if (!cancelled) setHistoryLoading(false);
      });
    return () => { cancelled = true; };
  }, [view, historyReloadKey]);

  const gatewayReady = Boolean(status?.gateway.available);
  const piReady = Boolean(status?.pi?.available) && !serviceError;
  const locked = busy !== null;
  const activeBatchId = batch?.batchId ?? batchId;
  const batchInstrument: ArtworkInstrument = batch?.instrument ?? 'xiao';
  const confirmedItems = useMemo(() => batch?.items.filter(item => item.confirmed) ?? [], [batch]);
  const readyToEnhance = useMemo(
    () => confirmedItems.filter(item => Boolean(item.preview) && !item.master),
    [confirmedItems],
  );
  const masterItems = useMemo(() => batch?.items.filter(item => Boolean(item.master)) ?? [], [batch]);
  const importableItems = useMemo(() => masterItems.filter(item => !item.imported), [masterItems]);
  const importedCount = batch?.items.filter(item => Boolean(item.imported)).length ?? 0;
  const effectiveImportDrafts = useMemo(
    () => (batch ? buildImportDrafts(batch, nextNumberForStatus(status, batchInstrument), importDrafts, batchInstrument) : importDrafts),
    [batch, batchInstrument, importDrafts, status],
  );

  useEffect(() => {
    if (!batch) return;
    setImportDrafts(previous => {
      const missing = batch.items.some(item => item.master && !item.imported && !previous[item.slug]);
      if (!missing) return previous;
      return buildImportDrafts(batch, nextNumberForStatus(status, batchInstrument), previous, batchInstrument);
    });
  }, [batch, batchInstrument, status]);

  const clearFeedback = () => {
    setError('');
    setNotice('');
  };

  const handleRetryStatus = async () => {
    setStatusLoading(true);
    setServiceError('');
    try {
      setStatus(await fetchStudioStatus());
    } catch (failure) {
      setServiceError(errorMessage(failure));
    } finally {
      setStatusLoading(false);
    }
  };

  const handleNewBatch = () => {
    setView('studio');
    setActiveStep(0);
    setBatch(null);
    setBatchId(suggestedBatchId(selectedInstrument, status?.latestBatchId ?? null));
    setBasePrompt(defaultBasePromptFor(selectedInstrument));
    setStyles([]);
    setImportDrafts({});
    setIdeationBrief('');
    setIdeationCount(6);
    setIdeas([]);
    clearFeedback();
    setNotice(COPY.batchReset);
  };

  const handleInstrumentChange = (nextInstrument: ArtworkInstrument) => {
    if (locked || nextInstrument === selectedInstrument) return;
    const previousDefault = defaultBasePromptFor(selectedInstrument).trim();
    if (!basePrompt.trim() || basePrompt.trim() === previousDefault) {
      setBasePrompt(defaultBasePromptFor(nextInstrument));
    }
    const suggestedForPrevious = suggestedBatchId(selectedInstrument, status?.latestBatchId ?? null);
    const shouldRefreshBatchId = Boolean(batch)
      || batchId === defaultBatchIdFor(selectedInstrument)
      || batchId === suggestedForPrevious;
    setSelectedInstrument(nextInstrument);
    if (batch) {
      setBatch(null);
      setImportDrafts({});
      setActiveStep(0);
      setIdeas([]);
    }
    if (shouldRefreshBatchId) setBatchId(suggestedBatchId(nextInstrument, status?.latestBatchId ?? null));
    setError('');
    setNotice(COPY.instrumentChanged(getArtworkInstrumentLabel(nextInstrument)));
  };

  const handleUploadInstrumentChange = (nextInstrument: ArtworkInstrument) => {
    if (locked || nextInstrument === uploadInstrument) return;
    setUploadInstrument(nextInstrument);
    const currentId = uploadArtworkId.trim();
    const previousSuggested = suggestArtworkId(nextNumberForStatus(status, uploadInstrument), 'upload', uploadInstrument);
    if (!currentId || currentId === previousSuggested) {
      setUploadArtworkId(uploadFile ? suggestArtworkId(nextNumberForStatus(status, nextInstrument), 'upload', nextInstrument) : '');
    }
    setUploadedArtworkId('');
  };

  const handleSwitchView = (nextView: StudioView) => {
    setView(nextView);
    clearFeedback();
  };

  const handleStepChange = (nextStep: number) => {
    if (locked) return;
    setActiveStep(nextStep);
    clearFeedback();
  };

  const handleBatchIdChange = (value: string) => {
    setBatchId(value);
    if (batch && value.trim() !== batch.batchId) {
      setBatch(null);
      setImportDrafts({});
    }
  };

  const updateStyle = (index: number, patch: Partial<ArtworkStyleInput>) => {
    setStyles(previous => previous.map((style, itemIndex) => itemIndex === index ? { ...style, ...patch } : style));
  };

  const handleAddStyle = () => {
    if (styles.length >= MAX_STYLES) {
      setError(COPY.validationErrors.tooManyStyles);
      return;
    }
    const existing = new Set(styles.map(style => style.slug));
    let index = styles.length + 1;
    let slug = `style-${index}`;
    while (existing.has(slug)) {
      index += 1;
      slug = `style-${index}`;
    }
    setStyles(previous => [...previous, { slug, name: '', prompt: '' }]);
    setNotice('');
  };

  const handleFillSamples = () => {
    setStyles(SAMPLE_STYLES.map(style => ({ ...style })));
    setNotice('');
  };

  const handleIdeate = async () => {
    if (locked) return;
    setBusy('ideate');
    clearFeedback();
    setNotice(COPY.ideating);
    try {
      const response = await ideateStudioStyles({
        brief: ideationBrief.trim(),
        count: ideationCount,
        instrument: selectedInstrument,
      });
      setIdeas(response.ideas);
      setNotice(COPY.ideasReady(response.ideas.length));
    } catch (failure) {
      setNotice('');
      setError(errorMessage(failure));
    } finally {
      setBusy(null);
    }
  };

  const handleAdoptIdeas = (selectedIdeas: readonly StudioIdea[]) => {
    const base = styles.filter(style => style.name.trim() || style.prompt.trim());
    const existingSlugs = new Set(base.map(style => style.slug.trim()));
    const additions = selectedIdeas
      .filter(idea => !existingSlugs.has(idea.slug))
      .map(idea => ({ slug: idea.slug, name: idea.name, prompt: idea.prompt }));
    if (additions.length === 0) return;
    if (base.length + additions.length > MAX_STYLES) {
      setError(COPY.validationErrors.tooManyStyles);
      return;
    }
    setError('');
    setStyles([...base, ...additions]);
  };

  const handleCopyPrompt = async (text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setNotice(COPY.historyPromptCopied);
      setError('');
    } catch {
      setError(COPY.historyPromptCopyFailed);
    }
  };

  const handleUploadFileChange = async (file: File | undefined) => {
    if (!file) return;
    clearFeedback();
    setUploadedArtworkId('');
    if (!/^image\/(png|jpeg|webp)$/.test(file.type)) {
      setUploadFile(null);
      setError(COPY.uploadTypeError);
      return;
    }
    if (file.size > MAX_UPLOAD_BYTES) {
      setUploadFile(null);
      setError(COPY.uploadSizeError);
      return;
    }
    try {
      const dataUrl = await readFileAsDataUrl(file);
      const dimensions = await readImageDimensions(dataUrl);
      if (Math.abs(dimensions.width / dimensions.height - 3 / 4) > 0.005) {
        setUploadFile(null);
        setError(COPY.uploadRatioError);
        return;
      }
      if (Math.max(dimensions.width, dimensions.height) < MIN_UPLOAD_LONG_EDGE) {
        setUploadFile(null);
        setError(COPY.uploadDimensionError);
        return;
      }
      setUploadFile({ filename: file.name, dataUrl, ...dimensions });
      setUploadArtworkId(previous => previous || suggestArtworkId(
        nextNumberForStatus(status, uploadInstrument),
        'upload',
        uploadInstrument,
      ));
      setUploadLabel(previous => previous || file.name.replace(/\.[^.]+$/, '').trim().slice(0, 40));
      setUploadSampling(true);
      void sampleArtworkEdgeColors(dataUrl)
        .then(colors => {
          if (!mounted.current) return;
          setUploadEdgeColors([colors[0], colors[1]]);
          setUploadSampling(false);
        })
        .catch(() => {
          if (mounted.current) setUploadSampling(false);
        });
    } catch {
      setUploadFile(null);
      setError(COPY.uploadFileError);
    }
  };

  const handleResampleUploadColors = async () => {
    if (!uploadFile) return;
    setUploadSampling(true);
    try {
      const colors = await sampleArtworkEdgeColors(uploadFile.dataUrl);
      if (mounted.current) setUploadEdgeColors([colors[0], colors[1]]);
    } catch (failure) {
      setError(errorMessage(failure));
    } finally {
      if (mounted.current) setUploadSampling(false);
    }
  };

  const handleUploadSubmit = async () => {
    if (locked) return;
    if (!uploadFile) {
      setError(COPY.uploadNoFile);
      return;
    }
    const trimmedUploadId = uploadArtworkId.trim();
    const fallbackId = suggestArtworkId(nextNumberForStatus(status, uploadInstrument), 'upload', uploadInstrument);
    const artworkId = trimmedUploadId || fallbackId;
    const uploadInstrumentLabel = getArtworkInstrumentLabel(uploadInstrument);
    if (!isArtworkIdForInstrument(artworkId, uploadInstrument)) {
      setError(trimmedUploadId
        ? COPY.validationErrors.artworkIdInvalidFor(trimmedUploadId, uploadInstrumentLabel)
        : COPY.validationErrors.artworkIdRequiredFor(uploadInstrumentLabel));
      return;
    }
    const label = uploadLabel.trim();
    if (!label || label.length > 40) {
      setError(COPY.validationErrors.label);
      return;
    }
    const prompt = uploadPrompt.trim();
    if (!prompt || prompt.length > MAX_ARTWORK_PROMPT_LENGTH) {
      setError(COPY.validationErrors.prompt);
      return;
    }
    if (!HEX_COLOR_PATTERN.test(uploadEdgeColors[0]) || !HEX_COLOR_PATTERN.test(uploadEdgeColors[1])) {
      setError(COPY.validationErrors.edgeColorsInvalid);
      return;
    }
    setBusy('upload');
    clearFeedback();
    try {
      const response = await uploadStudioArtwork({
        filename: uploadFile.filename,
        dataUrl: uploadFile.dataUrl,
        artworkId,
        label,
        prompt,
        instrument: uploadInstrument,
        edgeColors: [uploadEdgeColors[0].toLowerCase(), uploadEdgeColors[1].toLowerCase()],
      });
      const uploadedInstrument = response.instrument ?? uploadInstrument;
      setStatus(previous => {
        if (!previous) return previous;
        const nextForUpload = Math.max(nextNumberForStatus(previous, uploadedInstrument), response.nextArtworkNumber);
        return {
          ...previous,
          nextArtworkNumber: uploadedInstrument === 'xiao'
            ? Math.max(previous.nextArtworkNumber, response.nextArtworkNumber)
            : previous.nextArtworkNumber,
          nextArtworkNumbers: { ...(previous.nextArtworkNumbers ?? {}), [uploadedInstrument]: nextForUpload },
        };
      });
      setUploadedArtworkId(response.imported.artworkId);
      setUploadFile(null);
      setUploadArtworkId('');
      setUploadLabel('');
      setUploadPrompt('');
      setUploadEdgeColors([DEFAULT_EDGE_COLORS[0], DEFAULT_EDGE_COLORS[1]]);
      setNotice(COPY.uploadSuccess(response.imported.artworkId));
    } catch (failure) {
      setError(errorMessage(failure));
    } finally {
      setBusy(null);
    }
  };

  const sampleColorsForItem = (targetBatchId: string, item: StudioItem) => {
    if (!item.master) return;
    const source = studioFileUrl(targetBatchId, 'masters', item.slug, item.master.generatedAt);
    void sampleArtworkEdgeColors(source)
      .then(colors => {
        if (mounted.current) setImportDrafts(previous => applySampledColors(previous, item.slug, colors));
      })
      .catch(() => undefined);
  };

  const summarizeResults = (results: readonly StudioResult[] | undefined): { summary: string; failures: string } => {
    const list = results ?? [];
    const succeeded = list.filter(result => result.ok).length;
    const failures = list
      .filter(result => !result.ok)
      .map(result => `${result.slug}：${result.error ?? COPY.fallbackError}`)
      .join('；');
    return { summary: COPY.resultsSummary(succeeded, list.length), failures };
  };

  const handleGenerate = async () => {
    if (locked) return;
    const validation = validateStyleForm(batchId, basePrompt, styles);
    if (validation) {
      setError(validation);
      setNotice('');
      return;
    }
    setBusy('preview');
    clearFeedback();
    setNotice(COPY.previewingHint);
    try {
      const response = await generateStudioPreviews({
        batchId: batchId.trim(),
        basePrompt: basePrompt.trim(),
        instrument: selectedInstrument,
        styles: styles.map(style => ({ slug: style.slug.trim(), name: style.name.trim(), prompt: style.prompt.trim() })),
      });
      const isNewBatch = batch?.batchId !== response.batch.batchId;
      const generatedInstrument: ArtworkInstrument = response.batch.instrument ?? selectedInstrument;
      setBatch(response.batch);
      setImportDrafts(previous => buildImportDrafts(
        response.batch,
        nextNumberForStatus(status, generatedInstrument),
        isNewBatch ? {} : previous,
        generatedInstrument,
      ));
      const { summary, failures } = summarizeResults(response.results);
      setNotice(summary);
      setError(failures);
      if ((response.results ?? []).some(result => result.ok)) setActiveStep(1);
    } catch (failure) {
      setNotice('');
      setError(errorMessage(failure));
    } finally {
      setBusy(null);
    }
  };

  const handleRetryPreview = async (item: StudioItem) => {
    if (locked || !batch) return;
    setBusy('preview');
    clearFeedback();
    try {
      const retryInstrument: ArtworkInstrument = batch.instrument ?? 'xiao';
      const response = await generateStudioPreviews({
        batchId: batch.batchId,
        basePrompt: batch.basePrompt,
        instrument: retryInstrument,
        styles: [{ slug: item.slug, name: item.name, prompt: item.prompt }],
      });
      setBatch(response.batch);
      setImportDrafts(previous => buildImportDrafts(
        response.batch,
        nextNumberForStatus(status, retryInstrument),
        previous,
        retryInstrument,
      ));
      const { summary, failures } = summarizeResults(response.results);
      setNotice(summary);
      setError(failures);
    } catch (failure) {
      setError(errorMessage(failure));
    } finally {
      setBusy(null);
    }
  };

  const handleToggleConfirm = async (item: StudioItem) => {
    if (locked || !batch) return;
    const confirmedSlugs = batch.items
      .filter(candidate => candidate.slug === item.slug ? !candidate.confirmed : candidate.confirmed)
      .map(candidate => candidate.slug);
    setBusy('confirm');
    clearFeedback();
    try {
      const response = await confirmStudioSelection(batch.batchId, confirmedSlugs);
      setBatch(response.batch);
    } catch (failure) {
      setError(errorMessage(failure));
    } finally {
      setBusy(null);
    }
  };

  const handleEnhance = async (slugs: readonly string[]) => {
    if (locked || !batch || slugs.length === 0) return;
    setBusy('enhance');
    clearFeedback();
    setActiveStep(2);
    try {
      const response = await enhanceStudioArtworks(batch.batchId, slugs);
      const nextNumber = nextNumberForStatus(status, batchInstrument);
      setBatch(response.batch);
      setImportDrafts(previous => buildImportDrafts(response.batch, nextNumber, previous, batchInstrument));
      const { summary, failures } = summarizeResults(response.results);
      setNotice(summary);
      setError(failures);
      for (const result of response.results ?? []) {
        if (!result.ok || !result.master) continue;
        const item = response.batch.items.find(candidate => candidate.slug === result.slug);
        if (item) sampleColorsForItem(response.batch.batchId, item);
      }
    } catch (failure) {
      setError(errorMessage(failure));
    } finally {
      setBusy(null);
    }
  };

  const updateDraft = (slug: string, patch: Partial<ImportDraft>) => {
    setImportDrafts(previous => {
      const current = previous[slug] ?? effectiveImportDrafts[slug];
      if (!current) return previous;
      return { ...previous, [slug]: { ...current, ...patch } };
    });
  };

  const handleResampleColors = async (item: StudioItem) => {
    if (!batch || !item.master) return;
    try {
      const source = studioFileUrl(batch.batchId, 'masters', item.slug, item.master.generatedAt);
      const colors = await sampleArtworkEdgeColors(source);
      updateDraft(item.slug, { edgeColors: [colors[0], colors[1]] });
    } catch (failure) {
      setError(errorMessage(failure));
    }
  };

  const handleImport = async () => {
    if (locked || !batch) return;
    if (importableItems.length === 0) return;
    const validation = validateImportDrafts(batch.items, effectiveImportDrafts, batchInstrument);
    if (validation) {
      setError(validation);
      return;
    }
    setImportDrafts(effectiveImportDrafts);
    setBusy('import');
    clearFeedback();
    try {
      const response = await importStudioArtworks(batch.batchId, importableItems.map(item => {
        const draft = effectiveImportDrafts[item.slug];
        return {
          slug: item.slug,
          artworkId: draft.artworkId.trim(),
          label: draft.label.trim(),
          edgeColors: [draft.edgeColors[0].toLowerCase(), draft.edgeColors[1].toLowerCase()] as const,
        };
      }));
      setBatch(response.batch);
      const importedInstrument: ArtworkInstrument = response.batch.instrument ?? batchInstrument;
      const nextNumber = nextNumberForStatus(status, importedInstrument);
      setImportDrafts(previous => buildImportDrafts(response.batch, nextNumber, previous, importedInstrument));
      const importedIds = response.batch.items.map(item => item.imported?.artworkId).filter((value): value is string => Boolean(value));
      if (importedIds.length) {
        const maxNumber = importedIds.reduce((max, id) => Math.max(max, artworkNumber(id)), 0);
        setStatus(previous => {
          if (!previous) return previous;
          const nextForInstrument = Math.max(nextNumberForStatus(previous, importedInstrument), maxNumber + 1);
          return {
            ...previous,
            nextArtworkNumber: importedInstrument === 'xiao'
              ? Math.max(previous.nextArtworkNumber, maxNumber + 1)
              : previous.nextArtworkNumber,
            nextArtworkNumbers: { ...(previous.nextArtworkNumbers ?? {}), [importedInstrument]: nextForInstrument },
          };
        });
      }
      const { summary, failures } = summarizeResults(response.results);
      const succeeded = (response.results ?? []).filter(result => result.ok).length;
      const orderedFailures = failures ? `${summary}；${failures}` : '';
      setNotice(succeeded > 0 ? COPY.importedNotice(succeeded) : summary);
      setError(orderedFailures);
    } catch (failure) {
      setError(errorMessage(failure));
    } finally {
      setBusy(null);
    }
  };

  const gatewayText = statusLoading
    ? COPY.serviceChecking
    : serviceError
      ? COPY.serviceUnavailable
      : status
        ? status.gateway.available
          ? COPY.gatewayConnected(status.gateway.planName ?? '', status.gateway.credits ?? 0)
          : COPY.gatewayDisconnected(status.gateway.error ?? COPY.fallbackError)
        : COPY.serviceChecking;
  const piText = statusLoading
    ? COPY.piChecking
    : serviceError
      ? COPY.serviceUnavailable
      : status?.pi?.available
        ? COPY.piReady(status.pi.version ?? '')
        : COPY.piUnavailable(status?.pi?.error ?? COPY.fallbackError);
  const stepDone = [
    Boolean(batch?.items.some(item => item.preview)),
    confirmedItems.length > 0,
    confirmedItems.length > 0 && confirmedItems.every(item => Boolean(item.master)),
    importedCount > 0,
  ];
  const viewLabels: Readonly<Record<StudioView, string>> = {
    studio: COPY.viewStudio,
    upload: COPY.viewUpload,
    history: COPY.viewHistory,
  };
  const pooledArtworks = useMemo(() => {
    if (historyInstrument === 'all') {
      return ARTWORK_INSTRUMENT_OPTIONS.flatMap(option =>
        ARTWORK_POOLS[option.id].map(artwork => ({ artwork, instrument: option.id })));
    }
    return ARTWORK_POOLS[historyInstrument].map(artwork => ({ artwork, instrument: historyInstrument }));
  }, [historyInstrument]);
  const filteredHistoryBatches = useMemo(
    () => historyBatches.filter(historyBatch => historyInstrument === 'all' || (historyBatch.instrument ?? 'xiao') === historyInstrument),
    [historyBatches, historyInstrument],
  );
  const historyFilterLabel = historyInstrument === 'all' ? COPY.historyInstrumentAll : getArtworkInstrumentLabel(historyInstrument);

  return (
    <main className="lab-shell artwork-studio">
      <LabHeader title={ARTWORK_STUDIO_TITLE} description={COPY.subtitle} actions={<>
          <Button type="button" onClick={handleNewBatch} disabled={locked}><Plus size={16} aria-hidden />{COPY.newBatch}</Button>
          <Button asChild variant="outline"><Link className="artwork-result-link" to="/labs/recording-result">{COPY.openResultLab}<ArrowUpRight size={16} aria-hidden /></Link></Button>
        </>} />

      <nav className="artwork-studio-tabs" role="tablist" aria-label={ARTWORK_STUDIO_TITLE}>
        {(['studio', 'upload', 'history'] as const).map(tab => (
          <Button variant="unstyled" size={null} key={tab} type="button" role="tab" aria-selected={view === tab}
            className={view === tab ? 'is-active' : undefined}
            onClick={() => handleSwitchView(tab)}>
            {viewLabels[tab]}
          </Button>
        ))}
      </nav>

      <section className="artwork-studio-status" aria-label="本机服务状态">
        <span className="artwork-studio-status-group">
          <span className={`artwork-studio-status-dot${gatewayReady && !serviceError ? ' is-ready' : ''}`} aria-hidden="true" />
          <span role="status">{gatewayText}</span>
        </span>
        <span className="artwork-studio-status-group">
          <span className={`artwork-studio-status-dot${piReady ? ' is-ready' : ''}`} aria-hidden="true" />
          <span>{piText}</span>
        </span>
        {status?.gateway.available && <span className="artwork-studio-status-meta">{COPY.previewModelHint}</span>}
        {!statusLoading && (!gatewayReady || !piReady || serviceError) && (
          <Button variant="unstyled" size={null} type="button" className="artwork-studio-link-button" onClick={() => void handleRetryStatus()}>{COPY.retryStatus}</Button>
        )}
      </section>

      {notice && <p className="artwork-studio-notice" role="status">{notice}</p>}
      {error && <p className="artwork-studio-error" role="alert">{error}</p>}

      {view === 'studio' ? (
        <>
          <ol className="artwork-studio-stepper" aria-label={COPY.stepsAriaLabel}>
            {STUDIO_STEP_LABELS.map((label, index) => {
              const done = stepDone[index];
              const current = activeStep === index;
              return (
                <li key={label} className={`artwork-studio-step${current ? ' is-current' : ''}${done && !current ? ' is-done' : ''}`}>
                  <Button variant="unstyled" size={null} type="button" aria-current={current ? 'step' : undefined} disabled={locked}
                    onClick={() => handleStepChange(index)}>
                    <span className="artwork-studio-step-number" aria-hidden="true">{done && !current ? '✓' : String(index + 1)}</span>
                    <span className="artwork-studio-step-label">{label}</span>
                  </Button>
                </li>
              );
            })}
          </ol>
          <div className="artwork-studio-steps">
            {activeStep === 0 && (
        <section className="artwork-studio-panel" aria-labelledby="artwork-step-1-title">
          <div className="artwork-studio-panel-head">
            <div>
              <h2 id="artwork-step-1-title">{COPY.step1Title}</h2>
              <p>{COPY.step1Description}</p>
            </div>
            {locked && <span className="artwork-studio-busy" role="status">{COPY.busyLocked}</span>}
          </div>
          <div className="artwork-studio-instrument-row">
            <span className="artwork-studio-field-label">{COPY.instrumentLabel}</span>
            <div className="artwork-studio-instrument-picker" role="group" aria-label={COPY.instrumentLabel}>
              {ARTWORK_INSTRUMENT_OPTIONS.map(option => (
                <Button variant="unstyled" size={null} key={option.id} type="button" aria-pressed={selectedInstrument === option.id} disabled={locked}
                  onClick={() => handleInstrumentChange(option.id)}>
                  {option.label}
                </Button>
              ))}
            </div>
          </div>
          <div className="artwork-studio-prompt-fields">
            <label className="artwork-studio-field artwork-studio-batch-field">
              <span>{COPY.batchIdLabel}</span>
              <Input value={batchId} placeholder={COPY.batchIdPlaceholder} disabled={locked}
                onChange={event => handleBatchIdChange(event.target.value)} aria-describedby="artwork-batch-location" />
              <span className="artwork-studio-help" id="artwork-batch-location">{COPY.batchRootHint(status?.batchRoot ?? 'docs/宣传/result-artwork')}</span>
            </label>
            <label className="artwork-studio-field">
              <span>{COPY.basePromptLabel}</span>
              <Textarea rows={3} value={basePrompt} disabled={locked} onChange={event => setBasePrompt(event.target.value)} />
            </label>
          </div>

          <Card className="artwork-studio-ideation">
            <div className="artwork-studio-panel-head">
              <div>
                <h3>{COPY.ideationTitle}</h3>
                <p>{COPY.ideationDescription}</p>
              </div>
              <Badge className={`artwork-studio-badge${piReady ? ' is-ready' : ''}`}>
                {piReady ? COPY.piReady(status?.pi?.version ?? '') : COPY.piUnavailable(status?.pi?.error ?? COPY.fallbackError)}
              </Badge>
            </div>
            <div className="artwork-studio-ideation-controls">
              <label className="artwork-studio-field">
                <span>{COPY.ideationBriefLabel}</span>
                <Textarea rows={3} value={ideationBrief} placeholder={COPY.ideationBriefPlaceholder} disabled={locked}
                  onChange={event => setIdeationBrief(event.target.value)} />
              </label>
              <div className="artwork-studio-ideation-actions">
                <div className="artwork-studio-field">
                  <label htmlFor="artwork-ideation-count">{COPY.ideationCountLabel}</label>
                  <Select id="artwork-ideation-count" value={String(ideationCount)} disabled={locked}
                    onChange={value => setIdeationCount(Number(value))}
                    options={Array.from({ length: MAX_STYLES }, (_, index) => ({
                      value: String(index + 1), label: COPY.ideationCountOption(index + 1),
                    }))} />
                </div>
                <Button variant="default" type="button" disabled={locked || !piReady}
                onClick={() => void handleIdeate()}>
                {busy === 'ideate' ? COPY.ideating : COPY.ideateButton}
                </Button>
              </div>
            </div>
            <p className="artwork-studio-help">{COPY.ideationMeta}</p>
            {ideas.length > 0 && (
              <div className="artwork-studio-ideas">
                <div className="artwork-studio-styles-head">
                  <h4>{COPY.ideasTitle(ideas.length)}</h4>
                  <Button variant="unstyled" size={null} type="button" className="artwork-studio-button"
                    disabled={locked || ideas.every(idea => styles.some(style => style.slug.trim() === idea.slug))}
                    onClick={() => handleAdoptIdeas(ideas)}>{COPY.adoptAllIdeas}</Button>
                </div>
                <div className="artwork-studio-idea-grid">
                  {ideas.map(idea => {
                    const adopted = styles.some(style => style.slug.trim() === idea.slug);
                    return (
                      <article key={idea.slug} className={`artwork-studio-idea${adopted ? ' is-adopted' : ''}`}>
                        <div className="artwork-studio-card-title">
                          <h5>{idea.name}</h5>
                          <code>{idea.slug}</code>
                        </div>
                        {idea.rationale && <p className="artwork-studio-idea-rationale">{idea.rationale}</p>}
                        <pre className="artwork-studio-prompt-block">{idea.prompt}</pre>
                        <Button variant="unstyled" size={null} type="button" className={`artwork-studio-toggle${adopted ? ' is-on' : ''}`}
                          disabled={locked || adopted} onClick={() => handleAdoptIdeas([idea])}>
                          {adopted ? COPY.adoptedIdea : COPY.adoptIdea}
                        </Button>
                      </article>
                    );
                  })}
                </div>
              </div>
            )}
          </Card>

          <div className="artwork-studio-styles-head">
            <h3>{COPY.stylesLegend}</h3>
            <div className="artwork-studio-inline-actions">
              <Button variant="unstyled" size={null} type="button" className="artwork-studio-button" onClick={handleFillSamples} disabled={locked}>{COPY.fillSamples}</Button>
              <Button variant="unstyled" size={null} type="button" className="artwork-studio-button" onClick={handleAddStyle} disabled={locked || styles.length >= MAX_STYLES}>{COPY.addStyle}</Button>
            </div>
          </div>
          <div className="artwork-studio-style-list">
            {styles.length === 0 && <p className="artwork-studio-empty">{COPY.noStylesYet}</p>}
            {styles.map((style, index) => (
              <div className="artwork-studio-style-row" key={index}>
                <div className="artwork-studio-style-index" aria-hidden="true">{String(index + 1).padStart(2, '0')}</div>
                <div className="artwork-studio-style-fields">
                  <div className="artwork-studio-grid-two">
                    <label className="artwork-studio-field">
                      <span>{COPY.styleNameLabel}</span>
                      <input value={style.name} disabled={locked} onChange={event => updateStyle(index, { name: event.target.value })} />
                    </label>
                    <label className="artwork-studio-field">
                      <span>{COPY.styleSlugLabel}</span>
                      <input value={style.slug} disabled={locked} onChange={event => updateStyle(index, { slug: event.target.value })} />
                    </label>
                  </div>
                  <label className="artwork-studio-field">
                    <span>{COPY.stylePromptLabel}</span>
                    <Textarea rows={3} value={style.prompt} disabled={locked} onChange={event => updateStyle(index, { prompt: event.target.value })} />
                  </label>
                </div>
                <Button variant="unstyled" size={null} type="button" className="artwork-studio-link-button" disabled={locked || styles.length <= 1}
                  onClick={() => setStyles(previous => previous.filter((_, itemIndex) => itemIndex !== index))}>
                  {COPY.removeStyle}
                </Button>
              </div>
            ))}
          </div>
          <div className="artwork-studio-panel-foot">
            <span className="artwork-studio-help">{COPY.previewModelHint} · {COPY.costPreview(styles.length)}</span>
            <Button variant="unstyled" size={null} type="button" className="artwork-studio-primary" disabled={locked || !gatewayReady || styles.length === 0}
              onClick={() => void handleGenerate()}>
              {busy === 'preview' ? COPY.generatingPreviews : COPY.generatePreviews}
            </Button>
          </div>
        </section>
            )}

            {activeStep === 1 && (
        <section className="artwork-studio-panel" aria-labelledby="artwork-step-2-title">
          <div className="artwork-studio-panel-head">
            <div>
              <h2 id="artwork-step-2-title">{COPY.step2Title}</h2>
              <p>{COPY.step2Description}</p>
            </div>
            {batch && <span className="artwork-studio-count">{confirmedItems.length} / {batch.items.length}</span>}
          </div>
          {!batch?.items.length ? (
            <p className="artwork-studio-empty">{COPY.noPreviews}</p>
          ) : (
            <div className="artwork-studio-card-grid">
              {batch.items.map(item => (
                <article key={item.slug} className={`artwork-studio-card${item.confirmed ? ' is-confirmed' : ''}`}>
                  <div className="artwork-studio-thumb">
                    {item.preview ? (
                      <a href={studioFileUrl(activeBatchId, 'preview', item.slug, item.preview.generatedAt)} target="_blank" rel="noreferrer" aria-label={`${item.name} ${COPY.viewOriginal}`}>
                        <img src={studioFileUrl(activeBatchId, 'preview', item.slug, item.preview.generatedAt)} alt={`${item.name} 预览`} width="864" height="1152" />
                      </a>
                    ) : (
                      <p>{COPY.previewFailed}</p>
                    )}
                  </div>
                  <div className="artwork-studio-card-body">
                    <div className="artwork-studio-card-title">
                      <h3>{item.name}</h3>
                      <code>{item.slug}</code>
                    </div>
                    <p className="artwork-studio-prompt">{item.prompt}</p>
                    {item.previewError && <p className="artwork-studio-error" role="alert">{item.previewError}</p>}
                    <div className="artwork-studio-card-actions">
                      {item.preview ? (
                        <>
                          <Button variant="unstyled" size={null} type="button" className={`artwork-studio-toggle${item.confirmed ? ' is-on' : ''}`}
                            disabled={locked || Boolean(item.imported)} aria-pressed={item.confirmed}
                            onClick={() => void handleToggleConfirm(item)}>
                            {item.confirmed ? COPY.adopted : COPY.adopt}
                          </Button>
                          <a href={studioFileUrl(activeBatchId, 'preview', item.slug, item.preview.generatedAt)} target="_blank" rel="noreferrer">{COPY.viewOriginal}</a>
                        </>
                      ) : (
                        <Button variant="unstyled" size={null} type="button" className="artwork-studio-toggle" disabled={locked}
                          onClick={() => void handleRetryPreview(item)}>{COPY.retryPreview}</Button>
                      )}
                    </div>
                  </div>
                </article>
              ))}
            </div>
          )}
          <div className="artwork-studio-panel-foot">
            <span className="artwork-studio-help">{COPY.costEnhance(readyToEnhance.length)}</span>
            <Button variant="unstyled" size={null} type="button" className="artwork-studio-primary"
              disabled={locked || !batch || readyToEnhance.length === 0}
              onClick={() => batch && void handleEnhance(readyToEnhance.map(item => item.slug))}>
              {busy === 'enhance' ? COPY.enhancing : COPY.enhanceSelected}
            </Button>
          </div>
        </section>
            )}

            {activeStep === 2 && (
        <section className="artwork-studio-panel" aria-labelledby="artwork-step-3-title">
          <div className="artwork-studio-panel-head">
            <div>
              <h2 id="artwork-step-3-title">{COPY.step3Title}</h2>
              <p>{COPY.step3Description}</p>
            </div>
            {locked
              ? <span className="artwork-studio-busy" role="status">{COPY.busyLocked}</span>
              : <span className="artwork-studio-count">{masterItems.length} / {confirmedItems.length}</span>}
          </div>
          {confirmedItems.length === 0 ? (
            <p className="artwork-studio-empty">{COPY.noConfirmed}</p>
          ) : (
            <div className="artwork-studio-card-grid">
              {confirmedItems.map(item => (
                <article key={item.slug} className={`artwork-studio-card${item.master ? ' is-confirmed' : ''}`}>
                  <div className="artwork-studio-thumb">
                    {item.master ? (
                      <a href={studioFileUrl(activeBatchId, 'masters', item.slug, item.master.generatedAt)} target="_blank" rel="noreferrer" aria-label={`${item.name} ${COPY.viewMaster}`}>
                        <img src={studioFileUrl(activeBatchId, 'preview', item.slug, item.preview?.generatedAt)} alt={`${item.name} 放大预览`} width="864" height="1152" />
                      </a>
                    ) : item.preview ? (
                      <img src={studioFileUrl(activeBatchId, 'preview', item.slug, item.preview.generatedAt)} alt={`${item.name} 预览`} width="864" height="1152" />
                    ) : <p>{COPY.previewFailed}</p>}
                  </div>
                  <div className="artwork-studio-card-body">
                    <div className="artwork-studio-card-title">
                      <h3>{item.name}</h3>
                      <code>{item.slug}</code>
                    </div>
                    <p className={`artwork-studio-badge${item.master ? ' is-ready' : ''}`}>
                      {item.master ? COPY.masterReady : COPY.notEnhanced}
                    </p>
                    {item.masterError && <p className="artwork-studio-error" role="alert">{item.masterError}</p>}
                    <div className="artwork-studio-card-actions">
                      {item.master ? (
                        <a href={studioFileUrl(activeBatchId, 'masters', item.slug, item.master.generatedAt)} target="_blank" rel="noreferrer">
                          {COPY.viewMaster}（{TARGET_MASTER_SIZE.width}×{TARGET_MASTER_SIZE.height}）
                        </a>
                      ) : (
                        <Button variant="unstyled" size={null} type="button" className="artwork-studio-toggle" disabled={locked}
                          onClick={() => void handleEnhance([item.slug])}>{COPY.retryEnhance}</Button>
                      )}
                    </div>
                  </div>
                </article>
              ))}
            </div>
          )}
          <div className="artwork-studio-panel-foot">
            <span className="artwork-studio-help">{COPY.step3NextHint}</span>
            <Button variant="unstyled" size={null} type="button" className="artwork-studio-primary" disabled={locked || masterItems.length === 0}
              onClick={() => handleStepChange(3)}>{COPY.stepNextImport}</Button>
          </div>
        </section>
            )}

            {activeStep === 3 && (
        <section className="artwork-studio-panel" aria-labelledby="artwork-step-4-title">
          <div className="artwork-studio-panel-head">
            <div>
              <h2 id="artwork-step-4-title">{COPY.step4Title}</h2>
              <p>{COPY.step4Description}</p>
            </div>
            <span className="artwork-studio-count">{importedCount} / {masterItems.length}</span>
          </div>
          {importableItems.length === 0 && importedCount === 0 ? (
            <p className="artwork-studio-empty">{COPY.noMasters}</p>
          ) : (
            <div className="artwork-studio-import-list">
              {masterItems.map(item => {
                const draft = effectiveImportDrafts[item.slug];
                if (item.imported) {
                  return (
                    <div className="artwork-studio-import-row is-imported" key={item.slug}>
                      <div className="artwork-studio-import-thumb">
                        <img src={studioFileUrl(activeBatchId, 'preview', item.slug, item.preview?.generatedAt)} alt={`${item.imported.label} 预览`} />
                      </div>
                      <div className="artwork-studio-import-fields">
                        <strong>{item.imported.label}</strong>
                        <code>{item.imported.artworkId}</code>
                        <span className="artwork-studio-badge is-ready">{COPY.imported}</span>
                      </div>
                      <div className="artwork-studio-import-colors" aria-label={COPY.imported}>
                        <span style={{ background: item.imported.edgeColors[0] }} title={item.imported.edgeColors[0]} />
                        <span style={{ background: item.imported.edgeColors[1] }} title={item.imported.edgeColors[1]} />
                      </div>
                    </div>
                  );
                }
                if (!draft) return null;
                return (
                  <div className="artwork-studio-import-row" key={item.slug}>
                    <div className="artwork-studio-import-thumb">
                      <img src={studioFileUrl(activeBatchId, 'preview', item.slug, item.preview?.generatedAt)} alt={`${item.name} 预览`} />
                    </div>
                    <div className="artwork-studio-import-fields">
                      <label className="artwork-studio-field">
                        <span>{COPY.artworkIdLabel}</span>
                        <input value={draft.artworkId} disabled={locked}
                          onChange={event => updateDraft(item.slug, { artworkId: event.target.value })} />
                      </label>
                      <label className="artwork-studio-field">
                        <span>{COPY.artworkLabel}</span>
                        <input value={draft.label} disabled={locked}
                          onChange={event => updateDraft(item.slug, { label: event.target.value })} />
                      </label>
                    </div>
                    <div className="artwork-studio-import-colors">
                      <label>
                        <span>{COPY.edgeTopLabel}</span>
                        <input type="color" value={draft.edgeColors[0]} disabled={locked}
                          onChange={event => updateDraft(item.slug, { edgeColors: [event.target.value, draft.edgeColors[1]] })} />
                      </label>
                      <label>
                        <span>{COPY.edgeBottomLabel}</span>
                        <input type="color" value={draft.edgeColors[1]} disabled={locked}
                          onChange={event => updateDraft(item.slug, { edgeColors: [draft.edgeColors[0], event.target.value] })} />
                      </label>
                      <Button variant="unstyled" size={null} type="button" className="artwork-studio-link-button" disabled={locked}
                        onClick={() => void handleResampleColors(item)}>{COPY.resampleColors}</Button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
          <div className="artwork-studio-panel-foot">
            <span className="artwork-studio-help">{COPY.importSnippetHint(getArtworkInstrumentOption(batchInstrument).manifestFile)}</span>
            <Button variant="unstyled" size={null} type="button" className="artwork-studio-primary"
              disabled={locked || !batch || importableItems.length === 0}
              onClick={() => void handleImport()}>
              {busy === 'import' ? COPY.importing : COPY.importButton}
            </Button>
          </div>
          {importedCount > 0 && (
            <p className="artwork-studio-success" role="status">
              <Link to="/labs/recording-result">{COPY.importedLink}</Link>
            </p>
          )}
        </section>
            )}
          </div>
        </>
      ) : view === 'upload' ? (
        <div className="artwork-studio-upload">
          <section className="artwork-studio-panel" aria-labelledby="artwork-upload-title">
            <div className="artwork-studio-panel-head">
              <div>
                <h2 id="artwork-upload-title">{COPY.uploadTitle}</h2>
                <p>{COPY.uploadDescription}</p>
              </div>
              {locked && <span className="artwork-studio-busy" role="status">{COPY.busyLocked}</span>}
            </div>
            <div className="artwork-studio-upload-layout">
              <div className="artwork-studio-upload-media">
                <div className="artwork-studio-upload-preview">
                  {uploadFile
                    ? <img src={uploadFile.dataUrl} alt={`${uploadFile.filename} 预览`} />
                    : <p>{COPY.uploadNoFile}</p>}
                </div>
                <label className="artwork-studio-button artwork-studio-upload-picker">
                  <span>{COPY.uploadFileLabel}</span>
                  <input type="file" accept="image/png,image/jpeg,image/webp" disabled={locked || !status}
                    onChange={event => {
                      const file = event.target.files?.[0];
                      event.target.value = '';
                      void handleUploadFileChange(file);
                    }} />
                </label>
                {uploadFile && (
                  <p className="artwork-studio-help">
                    {COPY.uploadFileSelected(uploadFile.filename, uploadFile.width, uploadFile.height)}
                  </p>
                )}
                <p className="artwork-studio-help">{COPY.uploadFileHint}</p>
              </div>
              <div className="artwork-studio-upload-fields">
                <div className="artwork-studio-instrument-row">
                  <span className="artwork-studio-field-label">{COPY.instrumentLabel}</span>
                  <div className="artwork-studio-instrument-picker" role="group" aria-label={COPY.instrumentLabel}>
                    {ARTWORK_INSTRUMENT_OPTIONS.map(option => (
                      <Button variant="unstyled" size={null} key={option.id} type="button" aria-pressed={uploadInstrument === option.id} disabled={locked}
                        onClick={() => handleUploadInstrumentChange(option.id)}>
                        {option.label}
                      </Button>
                    ))}
                  </div>
                </div>
                <div className="artwork-studio-grid-two">
                  <label className="artwork-studio-field">
                    <span>{COPY.artworkIdLabel}</span>
                    <input value={uploadArtworkId}
                      placeholder={suggestArtworkId(nextNumberForStatus(status, uploadInstrument), 'upload', uploadInstrument)}
                      disabled={locked || !status} onChange={event => setUploadArtworkId(event.target.value)} />
                  </label>
                  <label className="artwork-studio-field">
                    <span>{COPY.artworkLabel}</span>
                    <input value={uploadLabel} disabled={locked || !status} onChange={event => setUploadLabel(event.target.value)} />
                  </label>
                </div>
                <p className="artwork-studio-help">{COPY.uploadIdHint(getArtworkInstrumentLabel(uploadInstrument))}</p>
                <label className="artwork-studio-field">
                  <span>{COPY.uploadPromptLabel}</span>
                  <Textarea rows={5} value={uploadPrompt} placeholder={COPY.uploadPromptPlaceholder} disabled={locked || !status}
                    onChange={event => setUploadPrompt(event.target.value)} />
                </label>
                <p className="artwork-studio-help">{COPY.uploadPromptHint}</p>
                <div className="artwork-studio-import-colors">
                  <label>
                    <span>{COPY.edgeTopLabel}</span>
                    <input type="color" value={uploadEdgeColors[0]} disabled={locked || !uploadFile}
                      onChange={event => setUploadEdgeColors([event.target.value, uploadEdgeColors[1]])} />
                  </label>
                  <label>
                    <span>{COPY.edgeBottomLabel}</span>
                    <input type="color" value={uploadEdgeColors[1]} disabled={locked || !uploadFile}
                      onChange={event => setUploadEdgeColors([uploadEdgeColors[0], event.target.value])} />
                  </label>
                  <Button variant="unstyled" size={null} type="button" className="artwork-studio-link-button" disabled={locked || !uploadFile || uploadSampling}
                    onClick={() => void handleResampleUploadColors()}>
                    {uploadSampling ? COPY.uploadSampling : COPY.resampleColors}
                  </Button>
                </div>
                <div className="artwork-studio-panel-foot">
                  <span className="artwork-studio-help">{COPY.uploadImportHint}</span>
                  <Button variant="unstyled" size={null} type="button" className="artwork-studio-primary" disabled={locked || !status || !uploadFile}
                    onClick={() => void handleUploadSubmit()}>
                    {busy === 'upload' ? COPY.uploadSubmitting : COPY.uploadSubmit}
                  </Button>
                </div>
                {uploadedArtworkId && (
                  <p className="artwork-studio-success" role="status">
                    <Link to="/labs/recording-result">{COPY.importedLink}</Link>
                  </p>
                )}
              </div>
            </div>
          </section>
        </div>
      ) : (
        <div className="artwork-studio-history">
          <section className="artwork-studio-panel" aria-labelledby="artwork-history-title">
            <div className="artwork-studio-panel-head">
              <div>
                <h2 id="artwork-history-title">{COPY.historyTitle}</h2>
                <p>{COPY.historyDescription}</p>
              </div>
              <span className="artwork-studio-count">{COPY.historyPoolHint(pooledArtworks.length)}</span>
            </div>
            <div className="artwork-studio-filter" role="group" aria-label={COPY.instrumentLabel}>
              {HISTORY_FILTERS.map(filter => (
                <Button variant="unstyled" size={null} key={filter} type="button" aria-pressed={historyInstrument === filter}
                  onClick={() => setHistoryInstrument(filter)}>
                  {filter === 'all' ? COPY.historyInstrumentAll : getArtworkInstrumentLabel(filter)}
                </Button>
              ))}
            </div>
            <h3 className="artwork-studio-history-heading">{COPY.historyPoolTitle}</h3>
            {pooledArtworks.length === 0 ? (
              <p className="artwork-studio-empty">{COPY.historyPoolEmpty(historyFilterLabel)}</p>
            ) : (
              <div className="artwork-studio-history-grid">
                {pooledArtworks.map(({ artwork, instrument }) => (
                  <article className="artwork-studio-history-card" key={`${instrument}-${artwork.id}`}>
                    <div className="artwork-studio-thumb">
                      <img src={artwork.source} alt={`${artwork.label} 插画`} loading="lazy" />
                    </div>
                    <div className="artwork-studio-card-body">
                      <div className="artwork-studio-card-title">
                        <h4>{artwork.label}</h4>
                        <code>{artwork.id}</code>
                      </div>
                      <span className="artwork-studio-badge">{getArtworkInstrumentLabel(instrument)}</span>
                      {artwork.prompt ? (
                        <>
                          <p className="artwork-studio-prompt-label">{COPY.historyPromptLabel}</p>
                          <pre className="artwork-studio-prompt-block">{artwork.prompt}</pre>
                          <Button variant="unstyled" size={null} type="button" className="artwork-studio-link-button"
                            onClick={() => void handleCopyPrompt(artwork.prompt ?? '')}>
                            {COPY.historyCopyPrompt}
                          </Button>
                        </>
                      ) : (
                        <p className="artwork-studio-help">{COPY.historyOriginalNote}</p>
                      )}
                    </div>
                  </article>
                ))}
              </div>
            )}
          </section>

          <section className="artwork-studio-panel" aria-labelledby="artwork-history-batches-title">
            <div className="artwork-studio-panel-head">
              <div>
                <h2 id="artwork-history-batches-title">{COPY.historyBatchesTitle}</h2>
              </div>
              <Button variant="unstyled" size={null} type="button" className="artwork-studio-button" disabled={historyLoading || locked}
                onClick={() => setHistoryReloadKey(key => key + 1)}>{COPY.historyBatchesRefresh}</Button>
            </div>
            {historyLoading ? <p className="artwork-studio-empty">{COPY.historyBatchesLoading}</p>
              : historyError ? <p className="artwork-studio-empty">{COPY.historyBatchesUnavailable}</p>
                : filteredHistoryBatches.length === 0 ? (
                  <p className="artwork-studio-empty">
                    {historyInstrument === 'all' ? COPY.historyBatchesEmpty : COPY.historyFilterEmpty(historyFilterLabel)}
                  </p>
                )
                  : (
                    <div className="artwork-studio-history-batches">
                      {filteredHistoryBatches.map(historyBatch => (
                        <article className="artwork-studio-history-batch" key={historyBatch.batchId}>
                          <header>
                            <div>
                              <h3>
                                {historyBatch.batchId}
                                <span className="artwork-studio-badge">
                                  {getArtworkInstrumentLabel(historyBatch.instrument ?? 'xiao')}
                                </span>
                              </h3>
                              <p className="artwork-studio-help">
                                {COPY.historyBatchUpdated(formatHistoryTime(historyBatch.updatedAt || historyBatch.createdAt))}
                              </p>
                            </div>
                            {historyBatch.basePrompt?.trim() && (
                              <details className="artwork-studio-history-base">
                                <summary>{COPY.historyBasePromptLabel}</summary>
                                <pre className="artwork-studio-prompt-block">{historyBatch.basePrompt}</pre>
                              </details>
                            )}
                          </header>
                          <div className="artwork-studio-history-grid">
                            {historyBatch.items.map(item => {
                              const imageKind = item.preview ? 'preview' : 'masters';
                              const imageAsset = item.preview ?? item.master;
                              const imageUrl = imageAsset
                                ? studioFileUrl(historyBatch.batchId, imageKind, item.slug, imageAsset.generatedAt)
                                : '';
                              const fullPrompt = fullPromptForBatch(historyBatch, item);
                              return (
                                <article className="artwork-studio-history-card" key={item.slug}>
                                  <div className="artwork-studio-thumb">
                                    {imageUrl ? (
                                      <a href={imageUrl} target="_blank" rel="noreferrer" aria-label={`${item.name} ${COPY.viewOriginal}`}>
                                        <img src={imageUrl} alt={`${item.name} 插画`} loading="lazy" />
                                      </a>
                                    ) : <p>{COPY.historyEmptyImage}</p>}
                                  </div>
                                  <div className="artwork-studio-card-body">
                                    <div className="artwork-studio-card-title">
                                      <h4>{item.name}</h4>
                                      <code>{item.slug}</code>
                                    </div>
                                    <div className="artwork-studio-history-badges">
                                      {item.confirmed && <span className="artwork-studio-badge is-ready">{COPY.historyStatusAdopted}</span>}
                                      {item.master && <span className="artwork-studio-badge is-ready">{COPY.historyStatusUpscaled}</span>}
                                      {item.imported && (
                                        <span className="artwork-studio-badge is-ready">{COPY.historyStatusImported} · {item.imported.artworkId}</span>
                                      )}
                                      {!item.confirmed && !item.master && !item.imported && (
                                        <span className="artwork-studio-badge">{COPY.historyStatusDraft}</span>
                                      )}
                                    </div>
                                    <p className="artwork-studio-prompt-label">{COPY.historyStylePromptLabel}</p>
                                    <pre className="artwork-studio-prompt-block">{item.prompt}</pre>
                                    {historyBatch.basePrompt?.trim() && (
                                      <details className="artwork-studio-history-full">
                                        <summary>{COPY.historyFullPromptLabel}</summary>
                                        <pre className="artwork-studio-prompt-block">{fullPrompt}</pre>
                                      </details>
                                    )}
                                    <Button variant="unstyled" size={null} type="button" className="artwork-studio-link-button"
                                      onClick={() => void handleCopyPrompt(fullPrompt)}>
                                      {COPY.historyCopyPrompt}
                                    </Button>
                                  </div>
                                </article>
                              );
                            })}
                          </div>
                        </article>
                      ))}
                    </div>
                  )}
          </section>
        </div>
      )}
    </main>
  );
};

export default ArtworkStudioLabPage;
