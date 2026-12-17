import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ARTWORK_ID_PATTERN, ARTWORK_STUDIO_COPY as COPY, ARTWORK_STUDIO_TITLE, BATCH_ID_PATTERN, DEFAULT_BASE_PROMPT, DEFAULT_EDGE_COLORS,
  HEX_COLOR_PATTERN, MAX_STYLES, SAMPLE_STYLES, SLUG_PATTERN, TARGET_MASTER_SIZE,
  formatBatchDate, suggestArtworkId, type ArtworkStyleInput,
} from '../features/artwork-studio/config';
import { XIAO_ARTWORKS } from '../components/Player/result-templates/xiaoArtworks';
import {
  confirmStudioSelection, enhanceStudioArtworks, fetchLatestStudioBatch, fetchStudioHistory, fetchStudioStatus, generateStudioPreviews,
  ideateStudioStyles, importStudioArtworks, sampleArtworkEdgeColors, studioFileUrl,
  type StudioBatch, type StudioIdea, type StudioItem, type StudioResult, type StudioStatus,
} from '../features/artwork-studio/api';
import './artwork-studio-lab.css';

interface ImportDraft {
  readonly artworkId: string;
  readonly label: string;
  readonly edgeColors: readonly [string, string];
}

type BusyKind = null | 'confirm' | 'preview' | 'enhance' | 'import' | 'ideate';
type StudioView = 'studio' | 'history';

function errorMessage(error: unknown, fallback = COPY.fallbackError): string {
  return error instanceof Error && error.message ? error.message : fallback;
}

function isDefaultEdgeColors(colors: readonly [string, string]): boolean {
  return colors[0].toLowerCase() === DEFAULT_EDGE_COLORS[0] && colors[1].toLowerCase() === DEFAULT_EDGE_COLORS[1];
}

function artworkNumber(id: string): number {
  const match = /^xiao-(\d+)-/.exec(id);
  return match ? Number.parseInt(match[1], 10) : 0;
}

function buildImportDrafts(
  batch: StudioBatch,
  nextNumber: number,
  previous: Readonly<Record<string, ImportDraft>> = {},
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
      artworkId: suggestArtworkId(candidate, item.slug),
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

function validateImportDrafts(items: readonly StudioItem[], drafts: Readonly<Record<string, ImportDraft>>): string | null {
  const ids = new Set<string>();
  for (const item of items) {
    if (!item.master || item.imported) continue;
    const draft = drafts[item.slug];
    if (!draft) return COPY.validationErrors.artworkId;
    const artworkId = draft.artworkId.trim();
    if (!ARTWORK_ID_PATTERN.test(artworkId)) return COPY.validationErrors.artworkId;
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

const ArtworkStudioLabPage: React.FC = () => {
  const [status, setStatus] = useState<StudioStatus | null>(null);
  const [statusLoading, setStatusLoading] = useState(true);
  const [serviceError, setServiceError] = useState('');
  const [view, setView] = useState<StudioView>('studio');
  const [batchId, setBatchId] = useState(() => formatBatchDate());
  const [basePrompt, setBasePrompt] = useState(DEFAULT_BASE_PROMPT);
  const [styles, setStyles] = useState<ArtworkStyleInput[]>([]);
  const [batch, setBatch] = useState<StudioBatch | null>(null);
  const [importDrafts, setImportDrafts] = useState<Record<string, ImportDraft>>({});
  const [ideationBrief, setIdeationBrief] = useState('');
  const [ideationCount, setIdeationCount] = useState(6);
  const [ideas, setIdeas] = useState<readonly StudioIdea[]>([]);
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
        setBatch(loaded);
        setBatchId(loaded.batchId);
        setBasePrompt(loaded.basePrompt);
        setStyles(loaded.items.map(item => ({ slug: item.slug, name: item.name, prompt: item.prompt })));
        setImportDrafts(buildImportDrafts(loaded, nextStatus.nextArtworkNumber));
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
  const confirmedItems = useMemo(() => batch?.items.filter(item => item.confirmed) ?? [], [batch]);
  const readyToEnhance = useMemo(
    () => confirmedItems.filter(item => Boolean(item.preview) && !item.master),
    [confirmedItems],
  );
  const masterItems = useMemo(() => batch?.items.filter(item => Boolean(item.master)) ?? [], [batch]);
  const importableItems = useMemo(() => masterItems.filter(item => !item.imported), [masterItems]);
  const importedCount = batch?.items.filter(item => Boolean(item.imported)).length ?? 0;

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
    const today = formatBatchDate();
    let suggestion = today;
    if (status?.latestBatchId === today) suggestion = `${today}-2`;
    else if (status?.latestBatchId?.startsWith(`${today}-`)) {
      const suffix = Number.parseInt(status.latestBatchId.slice(today.length + 1), 10);
      if (Number.isSafeInteger(suffix) && suffix > 0) suggestion = `${today}-${suffix + 1}`;
    }
    setView('studio');
    setBatch(null);
    setBatchId(suggestion);
    setBasePrompt(DEFAULT_BASE_PROMPT);
    setStyles([]);
    setImportDrafts({});
    setIdeationBrief('');
    setIdeationCount(6);
    setIdeas([]);
    clearFeedback();
    setNotice(COPY.batchReset);
  };

  const handleSwitchView = (nextView: StudioView) => {
    setView(nextView);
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
      const response = await ideateStudioStyles({ brief: ideationBrief.trim(), count: ideationCount });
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
        styles: styles.map(style => ({ slug: style.slug.trim(), name: style.name.trim(), prompt: style.prompt.trim() })),
      });
      const isNewBatch = batch?.batchId !== response.batch.batchId;
      setBatch(response.batch);
      setImportDrafts(previous => buildImportDrafts(response.batch, status?.nextArtworkNumber ?? 1, isNewBatch ? {} : previous));
      const { summary, failures } = summarizeResults(response.results);
      setNotice(summary);
      setError(failures);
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
      const response = await generateStudioPreviews({
        batchId: batch.batchId,
        basePrompt: batch.basePrompt,
        styles: [{ slug: item.slug, name: item.name, prompt: item.prompt }],
      });
      setBatch(response.batch);
      setImportDrafts(previous => buildImportDrafts(response.batch, status?.nextArtworkNumber ?? 1, previous));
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
    try {
      const response = await enhanceStudioArtworks(batch.batchId, slugs);
      const nextNumber = status?.nextArtworkNumber ?? 1;
      setBatch(response.batch);
      setImportDrafts(previous => buildImportDrafts(response.batch, nextNumber, previous));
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
      const current = previous[slug];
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
    const validation = validateImportDrafts(batch.items, importDrafts);
    if (validation) {
      setError(validation);
      return;
    }
    setBusy('import');
    clearFeedback();
    try {
      const response = await importStudioArtworks(batch.batchId, importableItems.map(item => {
        const draft = importDrafts[item.slug];
        return {
          slug: item.slug,
          artworkId: draft.artworkId.trim(),
          label: draft.label.trim(),
          edgeColors: [draft.edgeColors[0].toLowerCase(), draft.edgeColors[1].toLowerCase()] as const,
        };
      }));
      setBatch(response.batch);
      const nextNumber = status?.nextArtworkNumber ?? 1;
      setImportDrafts(previous => buildImportDrafts(response.batch, nextNumber, previous));
      const importedIds = response.batch.items.map(item => item.imported?.artworkId).filter((value): value is string => Boolean(value));
      if (importedIds.length) {
        const maxNumber = importedIds.reduce((max, id) => Math.max(max, artworkNumber(id)), 0);
        setStatus(previous => previous ? { ...previous, nextArtworkNumber: Math.max(previous.nextArtworkNumber, maxNumber + 1) } : previous);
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

  return (
    <main className="artwork-studio">
      <header className="artwork-studio-header">
        <div className="artwork-studio-heading">
          <Link to="/labs">← 返回实验室</Link>
          <h1>{ARTWORK_STUDIO_TITLE}</h1>
          <p>{COPY.subtitle}</p>
        </div>
        <div className="artwork-studio-header-actions">
          <button type="button" className="artwork-studio-button" onClick={handleNewBatch} disabled={locked}>{COPY.newBatch}</button>
          <Link className="artwork-studio-button" to="/labs/recording-result">{COPY.openResultLab}</Link>
        </div>
      </header>

      <nav className="artwork-studio-tabs" role="tablist" aria-label={ARTWORK_STUDIO_TITLE}>
        {(['studio', 'history'] as const).map(tab => (
          <button key={tab} type="button" role="tab" aria-selected={view === tab}
            className={view === tab ? 'is-active' : undefined}
            onClick={() => handleSwitchView(tab)}>
            {tab === 'studio' ? COPY.viewStudio : COPY.viewHistory}
          </button>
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
          <button type="button" className="artwork-studio-link-button" onClick={() => void handleRetryStatus()}>{COPY.retryStatus}</button>
        )}
      </section>

      {notice && <p className="artwork-studio-notice" role="status">{notice}</p>}
      {error && <p className="artwork-studio-error" role="alert">{error}</p>}

      {view === 'studio' ? (
        <div className="artwork-studio-steps">
        <section className="artwork-studio-panel" aria-labelledby="artwork-step-1-title">
          <div className="artwork-studio-panel-head">
            <div>
              <h2 id="artwork-step-1-title">{COPY.step1Title}</h2>
              <p>{COPY.step1Description}</p>
            </div>
            {locked && <span className="artwork-studio-busy" role="status">{COPY.busyLocked}</span>}
          </div>
          <div className="artwork-studio-grid-two">
            <label className="artwork-studio-field">
              <span>{COPY.batchIdLabel}</span>
              <input value={batchId} placeholder={COPY.batchIdPlaceholder} disabled={locked} onChange={event => handleBatchIdChange(event.target.value)} />
            </label>
            <p className="artwork-studio-help">{COPY.batchRootHint(status?.batchRoot ?? 'docs/宣传/result-artwork')}</p>
          </div>
          <label className="artwork-studio-field">
            <span>{COPY.basePromptLabel}</span>
            <textarea rows={3} value={basePrompt} disabled={locked} onChange={event => setBasePrompt(event.target.value)} />
          </label>

          <div className="artwork-studio-ideation">
            <div className="artwork-studio-panel-head">
              <div>
                <h3>{COPY.ideationTitle}</h3>
                <p>{COPY.ideationDescription}</p>
              </div>
              <span className={`artwork-studio-badge${piReady ? ' is-ready' : ''}`}>
                {piReady ? COPY.piReady(status?.pi?.version ?? '') : COPY.piUnavailable(status?.pi?.error ?? COPY.fallbackError)}
              </span>
            </div>
            <div className="artwork-studio-ideation-controls">
              <label className="artwork-studio-field">
                <span>{COPY.ideationBriefLabel}</span>
                <textarea rows={2} value={ideationBrief} placeholder={COPY.ideationBriefPlaceholder} disabled={locked}
                  onChange={event => setIdeationBrief(event.target.value)} />
              </label>
              <label className="artwork-studio-field">
                <span>{COPY.ideationCountLabel}</span>
                <select value={ideationCount} disabled={locked} onChange={event => setIdeationCount(Number(event.target.value))}>
                  {Array.from({ length: MAX_STYLES }, (_, index) => index + 1).map(count => (
                    <option key={count} value={count}>{COPY.ideationCountOption(count)}</option>
                  ))}
                </select>
              </label>
              <button type="button" className="artwork-studio-button" disabled={locked || !piReady}
                onClick={() => void handleIdeate()}>
                {busy === 'ideate' ? COPY.ideating : COPY.ideateButton}
              </button>
            </div>
            <p className="artwork-studio-help">{COPY.ideationMeta}</p>
            {ideas.length > 0 && (
              <div className="artwork-studio-ideas">
                <div className="artwork-studio-styles-head">
                  <h4>{COPY.ideasTitle(ideas.length)}</h4>
                  <button type="button" className="artwork-studio-button"
                    disabled={locked || ideas.every(idea => styles.some(style => style.slug.trim() === idea.slug))}
                    onClick={() => handleAdoptIdeas(ideas)}>{COPY.adoptAllIdeas}</button>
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
                        <button type="button" className={`artwork-studio-toggle${adopted ? ' is-on' : ''}`}
                          disabled={locked || adopted} onClick={() => handleAdoptIdeas([idea])}>
                          {adopted ? COPY.adoptedIdea : COPY.adoptIdea}
                        </button>
                      </article>
                    );
                  })}
                </div>
              </div>
            )}
          </div>

          <div className="artwork-studio-styles-head">
            <h3>{COPY.stylesLegend}</h3>
            <div className="artwork-studio-inline-actions">
              <button type="button" className="artwork-studio-button" onClick={handleFillSamples} disabled={locked}>{COPY.fillSamples}</button>
              <button type="button" className="artwork-studio-button" onClick={handleAddStyle} disabled={locked || styles.length >= MAX_STYLES}>{COPY.addStyle}</button>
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
                    <textarea rows={3} value={style.prompt} disabled={locked} onChange={event => updateStyle(index, { prompt: event.target.value })} />
                  </label>
                </div>
                <button type="button" className="artwork-studio-link-button" disabled={locked || styles.length <= 1}
                  onClick={() => setStyles(previous => previous.filter((_, itemIndex) => itemIndex !== index))}>
                  {COPY.removeStyle}
                </button>
              </div>
            ))}
          </div>
          <div className="artwork-studio-panel-foot">
            <span className="artwork-studio-help">{COPY.previewModelHint} · {COPY.costPreview(styles.length)}</span>
            <button type="button" className="artwork-studio-primary" disabled={locked || !gatewayReady || styles.length === 0}
              onClick={() => void handleGenerate()}>
              {busy === 'preview' ? COPY.generatingPreviews : COPY.generatePreviews}
            </button>
          </div>
        </section>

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
                          <button type="button" className={`artwork-studio-toggle${item.confirmed ? ' is-on' : ''}`}
                            disabled={locked || Boolean(item.imported)} aria-pressed={item.confirmed}
                            onClick={() => void handleToggleConfirm(item)}>
                            {item.confirmed ? COPY.adopted : COPY.adopt}
                          </button>
                          <a href={studioFileUrl(activeBatchId, 'preview', item.slug, item.preview.generatedAt)} target="_blank" rel="noreferrer">{COPY.viewOriginal}</a>
                        </>
                      ) : (
                        <button type="button" className="artwork-studio-toggle" disabled={locked}
                          onClick={() => void handleRetryPreview(item)}>{COPY.retryPreview}</button>
                      )}
                    </div>
                  </div>
                </article>
              ))}
            </div>
          )}
          <div className="artwork-studio-panel-foot">
            <span className="artwork-studio-help">{COPY.costEnhance(readyToEnhance.length)}</span>
            <button type="button" className="artwork-studio-primary"
              disabled={locked || !batch || readyToEnhance.length === 0}
              onClick={() => batch && void handleEnhance(readyToEnhance.map(item => item.slug))}>
              {busy === 'enhance' ? COPY.enhancing : COPY.enhanceSelected}
            </button>
          </div>
        </section>

        <section className="artwork-studio-panel" aria-labelledby="artwork-step-3-title">
          <div className="artwork-studio-panel-head">
            <div>
              <h2 id="artwork-step-3-title">{COPY.step3Title}</h2>
              <p>{COPY.step3Description}</p>
            </div>
            <span className="artwork-studio-count">{masterItems.length} / {confirmedItems.length}</span>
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
                        <button type="button" className="artwork-studio-toggle" disabled={locked}
                          onClick={() => void handleEnhance([item.slug])}>{COPY.retryEnhance}</button>
                      )}
                    </div>
                  </div>
                </article>
              ))}
            </div>
          )}
        </section>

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
                const draft = importDrafts[item.slug];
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
                      <button type="button" className="artwork-studio-link-button" disabled={locked}
                        onClick={() => void handleResampleColors(item)}>{COPY.resampleColors}</button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
          <div className="artwork-studio-panel-foot">
            <span className="artwork-studio-help">{COPY.importSnippetHint}</span>
            <button type="button" className="artwork-studio-primary"
              disabled={locked || !batch || importableItems.length === 0}
              onClick={() => void handleImport()}>
              {busy === 'import' ? COPY.importing : COPY.importButton}
            </button>
          </div>
          {importedCount > 0 && (
            <p className="artwork-studio-success" role="status">
              <Link to="/labs/recording-result">{COPY.importedLink}</Link>
            </p>
          )}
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
              <span className="artwork-studio-count">{COPY.historyPoolHint(XIAO_ARTWORKS.length)}</span>
            </div>
            <h3 className="artwork-studio-history-heading">{COPY.historyPoolTitle}</h3>
            <div className="artwork-studio-history-grid">
              {XIAO_ARTWORKS.map(artwork => (
                <article className="artwork-studio-history-card" key={artwork.id}>
                  <div className="artwork-studio-thumb">
                    <img src={artwork.source} alt={`${artwork.label} 插画`} loading="lazy" />
                  </div>
                  <div className="artwork-studio-card-body">
                    <div className="artwork-studio-card-title">
                      <h4>{artwork.label}</h4>
                      <code>{artwork.id}</code>
                    </div>
                    {artwork.prompt ? (
                      <>
                        <p className="artwork-studio-prompt-label">{COPY.historyPromptLabel}</p>
                        <pre className="artwork-studio-prompt-block">{artwork.prompt}</pre>
                        <button type="button" className="artwork-studio-link-button"
                          onClick={() => void handleCopyPrompt(artwork.prompt ?? '')}>
                          {COPY.historyCopyPrompt}
                        </button>
                      </>
                    ) : (
                      <p className="artwork-studio-help">{COPY.historyOriginalNote}</p>
                    )}
                  </div>
                </article>
              ))}
            </div>
          </section>

          <section className="artwork-studio-panel" aria-labelledby="artwork-history-batches-title">
            <div className="artwork-studio-panel-head">
              <div>
                <h2 id="artwork-history-batches-title">{COPY.historyBatchesTitle}</h2>
              </div>
              <button type="button" className="artwork-studio-button" disabled={historyLoading || locked}
                onClick={() => setHistoryReloadKey(key => key + 1)}>{COPY.historyBatchesRefresh}</button>
            </div>
            {historyLoading ? <p className="artwork-studio-empty">{COPY.historyBatchesLoading}</p>
              : historyError ? <p className="artwork-studio-empty">{COPY.historyBatchesUnavailable}</p>
                : historyBatches.length === 0 ? <p className="artwork-studio-empty">{COPY.historyBatchesEmpty}</p>
                  : (
                    <div className="artwork-studio-history-batches">
                      {historyBatches.map(historyBatch => (
                        <article className="artwork-studio-history-batch" key={historyBatch.batchId}>
                          <header>
                            <div>
                              <h3>{historyBatch.batchId}</h3>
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
                                    <button type="button" className="artwork-studio-link-button"
                                      onClick={() => void handleCopyPrompt(fullPrompt)}>
                                      {COPY.historyCopyPrompt}
                                    </button>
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
