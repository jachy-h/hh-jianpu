import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { parse, type PlaybackStatus } from '@hh-jianpu/core';
import { Player } from '../adapters/audio/synth';
import Editor from '../components/Editor/Editor';
import { ResizablePanels } from '../components/ResizablePanels';
import ScoreView from '../components/ScoreView/ScoreView';
import { createMyScore } from '../services/myScores';
import { loadReviewConnection, requestRowReview, saveReviewConnection, type ReviewConnection } from '../features/recognition-lab/review-client';
import { applyImageRepair, changedRows, checkRowRepair, enforceMeasureScope, errorTargets, lyricAlignmentMayChange, measureHasDiagnostic, measureScope, repairKnownErrors, selectedTargets,
  type RepairTarget, type SelectionRange } from '../features/recognition-lab/repairs';
import { ReviewSettings } from '../features/recognition-lab/ReviewSettings';
import { FloatingScoreImage } from '../features/recognition-lab/FloatingScoreImage';
import { CalibrationSave } from '../features/recognition-lab/CalibrationSave';
import { TrainingProgress } from '../features/recognition-lab/TrainingProgress';
import RecognitionCapabilities, { type RecognitionMode } from '../features/recognition-lab/RecognitionCapabilities';
import {
  cropLabRow, loadLabImage, loadLocalRecognitionApi, melodyLines, normalizeLocalRecognitionApi, requestRecognition,
  saveLocalRecognitionApi, slashWhitespaceFix, type LabImage, type RecognitionDraft, type ServiceStatus,
} from '../features/recognition-lab/recognition';
import { useScoreSourceSync } from '../hooks/useScoreSourceSync';
import './recognition-lab.css';

const PARSE_DELAY_MS = 300;
const EMPTY_IMAGE = '把简谱图片拖到这里，也可以选择文件或粘贴截图。';

const RecognitionLabPage: React.FC = () => {
  const [image, setImage] = useState<LabImage | null>(null);
  const [imageUrl, setImageUrl] = useState('');
  const [source, setSource] = useState('');
  const [validatedSource, setValidatedSource] = useState('');
  const [draft, setDraft] = useState<RecognitionDraft | null>(null);
  const [pendingDraft, setPendingDraft] = useState<RecognitionDraft | null>(null);
  const [service, setService] = useState<ServiceStatus | null>(null);
  const [mode, setMode] = useState<RecognitionMode>('cloud');
  const [localApi, setLocalApi] = useState(() => loadLocalRecognitionApi());
  const [checkingService, setCheckingService] = useState(true);
  const [serviceVersion, setServiceVersion] = useState(0);
  const [connection, setConnection] = useState<ReviewConnection | null>(() => loadReviewConnection());
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [trainingOpen, setTrainingOpen] = useState(false);
  const hasReview = Boolean(connection);
  const [busy, setBusy] = useState<'loading' | 'recognize' | 'review' | null>(null);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const [dragging, setDragging] = useState(false);
  const [collapsed, setCollapsed] = useState(false);
  const [rowIndex, setRowIndex] = useState(0);
  const [rowMappingValid, setRowMappingValid] = useState(true);
  const [location, setLocation] = useState<{ from: number; to: number } | null>(null);
  const [selection, setSelection] = useState<SelectionRange | null>(null);
  const [review, setReview] = useState<{ before: string; after: string } | null>(null);
  const [progress, setProgress] = useState('');
  const [status, setStatus] = useState<PlaybackStatus>('idle');
  const [activeNotes, setActiveNotes] = useState<number[]>([]);
  const input = useRef<HTMLInputElement>(null);
  const job = useRef<AbortController | null>(null);
  const currentSource = useRef('');
  const player = useRef<Player | null>(null);
  const dragDepth = useRef(0);

  const parsed = useMemo(() => parse(validatedSource), [validatedSource]);
  const checking = source !== validatedSource;
  const sync = useScoreSourceSync(checking ? null : parsed.score, source);
  const errors = checking ? [] : parsed.errors;
  const lines = useMemo(() => melodyLines(source), [source]);
  const row = draft?.rows[rowIndex];
  const mapped = Boolean(draft && rowMappingValid && lines.length === draft.rows.length);
  const selected = useMemo(() => selectedTargets(source, selection), [selection, source]);
  const changes = useMemo(() => review ? changedRows(review.before, review.after) : [], [review]);
  const lyricsMayShift = useMemo(() => review ? lyricAlignmentMayChange(review.before, review.after) : false, [review]);

  useEffect(() => {
    const timer = window.setTimeout(() => setValidatedSource(source), PARSE_DELAY_MS);
    return () => window.clearTimeout(timer);
  }, [source]);

  useEffect(() => {
    const request = new AbortController();
    setCheckingService(true);
    void requestRecognition<ServiceStatus>('status', request.signal, undefined, localApi).then(
      value => {
        if (request.signal.aborted) return;
        setService(value);
        setCheckingService(false);
      },
      () => {
        if (request.signal.aborted) return;
        setService({ local: false, geometry: false, sampleStorage: false });
        setCheckingService(false);
      },
    );
    return () => request.abort();
  }, [localApi, serviceVersion]);

  useEffect(() => () => { job.current?.abort(); }, []);

  useEffect(() => {
    if (!image) return;
    const url = URL.createObjectURL(image.preview);
    setImageUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [image]);

  useEffect(() => () => player.current?.dispose(), []);

  const handleEdit = useCallback((text: string) => {
    if (text === currentSource.current) return;
    setNotice('');
    const oldRows = melodyLines(currentSource.current);
    const newRows = melodyLines(text);
    if (oldRows.length !== newRows.length || oldRows.some((row, index) =>
      row.text !== newRows[index].text && newRows.some(other => other.text === row.text)
    )) setRowMappingValid(false);
    currentSource.current = text;
    player.current?.stop();
    setSource(text);
  }, []);

  const handleUseDraft = useCallback((value: RecognitionDraft) => {
    setDraft(value);
    setPendingDraft(null);
    setRowIndex(0);
    handleEdit(value.source);
    setRowMappingValid(true);
    setValidatedSource(value.source);
    setNotice('识别初稿已填入，可以直接编辑。');
  }, [handleEdit]);

  const recognizeImage = useCallback(async (nextImage: LabImage) => {
    job.current?.abort();
    const request = new AbortController();
    job.current = request;
    setError('');
    setNotice('');
    setBusy('recognize');
    const before = currentSource.current;
    try {
      const result = await requestRecognition<RecognitionDraft>('recognize', request.signal, nextImage.preview, localApi);
      if (request.signal.aborted) return;
      if (!before.trim() && currentSource.current === before) handleUseDraft(result);
      else setPendingDraft(result);
    } catch (failure) {
      if (!request.signal.aborted) {
        setError(failure instanceof Error && failure.name === 'Error' ? failure.message : '本地识谱失败，请检查容器状态。');
      }
    } finally {
      if (!request.signal.aborted) setBusy(null);
    }
  }, [handleUseDraft, localApi]);

  const handleFile = useCallback(async (file: File) => {
    job.current?.abort();
    const request = new AbortController();
    job.current = request;
    setError('');
    setNotice('');
    setBusy('loading');
    try {
      const nextImage = await loadLabImage(file);
      if (request.signal.aborted) return;
      setImage(nextImage);
      setDraft(null);
      setPendingDraft(null);
      setReview(null);
      setCollapsed(window.matchMedia('(max-width: 767px)').matches);
      setBusy(null);
      if (mode === 'local') {
        await recognizeImage(nextImage);
      } else {
        setNotice('图片已载入。云识谱不会自动识别：复制 Prompt 发给 AI，或切换到本地识谱。');
      }
    } catch (failure) {
      if (!request.signal.aborted) {
        setError(failure instanceof Error && failure.name === 'Error' ? failure.message : '无法打开图片，请选择 JPG、PNG 或 WebP。');
      }
    } finally {
      if (!request.signal.aborted) setBusy(null);
    }
  }, [mode, recognizeImage]);

  const handleSaveLocalApi = useCallback((value: string | null) => {
    let next: string;
    try {
      next = value ? normalizeLocalRecognitionApi(value) : '';
    } catch {
      return;
    }
    const saved = saveLocalRecognitionApi(next);
    setLocalApi(next);
    setNotice(saved ? '已保存本地识谱服务地址。' : '浏览器拒绝保存，本次页面内仍可使用。');
  }, []);

  useEffect(() => {
    if (settingsOpen || trainingOpen) return;
    const handlePaste = (event: ClipboardEvent) => {
      const item = [...(event.clipboardData?.items ?? [])].find(value => value.type.startsWith('image/'));
      const file = item?.getAsFile();
      if (file) { event.preventDefault(); void handleFile(file); }
    };
    window.addEventListener('paste', handlePaste);
    return () => window.removeEventListener('paste', handlePaste);
  }, [handleFile, settingsOpen, trainingOpen]);

  const handleReview = async (scope: 'row' | 'selection' | 'all') => {
    if (busy) return;
    const before = currentSource.current;
    const originals = melodyLines(before);
    const selectionTargets = scope === 'selection' ? selectedTargets(before, selection) : [];
    let result = scope === 'all' ? repairKnownErrors(applyImageRepair(before, mapped ? draft : null))
      : scope === 'selection' ? applyImageRepair(before, draft, selectionTargets) : before;
    const repairedLines = melodyLines(result);
    const targets: RepairTarget[] = scope === 'all' ? errorTargets(result)
      : scope === 'selection' ? selectionTargets.filter(({ index }) => originals[index].text === repairedLines[index].text)
        : [{ index: rowIndex }];
    const request = new AbortController();
    job.current?.abort();
    job.current = request;
    setError('');
    setNotice('');
    setReview(null);
    setProgress('');
    setBusy('review');

    let skipped = 0;
    let failure = '';
    let protectedSkipped = false;
    const options = mapped && image && draft && connection ? { image, draft, connection } : null;
    const total = options ? targets.length : 0;
    try {
      if (options) {
        for (const [index, target] of targets.entries()) {
          if (request.signal.aborted || currentSource.current !== before) break;
          const line = melodyLines(result)[target.index];
          const imageRow = options.draft.rows[target.index];
          const parsedResult = parse(result);
          const { measures, protectedNumbers } = measureScope(parsedResult.score, line.number, imageRow);
          const diagnostics = parsedResult.errors.filter(item => item.position.line === line.number);
          const range = target.range;
          const inScope = (measure: typeof measures[number]) => {
            if (scope === 'all') return diagnostics.some(item => measureHasDiagnostic(measure, item));
            if (!range || !measure.sourceRange) return true;
            return line.from + range.from < measure.sourceRange.to && line.from + range.to > measure.sourceRange.from;
          };
          const allowed = new Set(measures.filter(measure => !protectedNumbers.has(measure.number)
            && inScope(measure)).map(measure => measure.number));
          if (protectedNumbers.size && !allowed.size) {
            protectedSkipped = true;
            continue;
          }
          if (scope === 'all' && !allowed.size) continue;
          const messages = diagnostics.filter(item => !measures.some(measure =>
            protectedNumbers.has(measure.number) && measureHasDiagnostic(measure, item))).map(item => item.message);
          if (scope === 'all' || protectedNumbers.size) {
            messages.push(`只允许修改小节 ${[...allowed].join('、')}。编号是全曲小节号，保留其他小节的源码和小节边界。`);
          }
          if (target.range) {
            const excerpt = line.text.slice(target.range.from, target.range.to);
            messages.push(`仅可更改源码中从第 ${target.range.from + 1} 到第 ${target.range.to} 个字符的选区 ${JSON.stringify(excerpt)}，其余字符和空格逐字保留。仍输出整个 Q 行。`);
          }
          setProgress(`正在复核 ${index + 1}/${total} 行…`);
          try {
            const crop = await cropLabRow(options.image, imageRow);
            const proposed = await requestRowReview(options.connection, crop, line.text, [...messages, ...imageRow.issues], request.signal);
            if (proposed !== line.text) {
              const candidate = checkRowRepair(result, target, proposed);
              if (scope === 'all' || protectedNumbers.size) enforceMeasureScope(result, candidate, line.number, allowed);
              if (scope === 'all' && parse(candidate).errors.length >= parsedResult.errors.length) {
                throw new Error('云端建议未解决已有诊断，已跳过。');
              }
              result = candidate;
            }
          } catch (reason) {
            if (request.signal.aborted) return;
            skipped += 1;
            failure = reason instanceof Error ? reason.message : '云端复核失败。';
          }
        }
      }
      if (request.signal.aborted) return;
      if (currentSource.current !== before) {
        setNotice('复核期间源码已修改，请基于当前版本重新复核。');
        return;
      }
      if (result !== before) setReview({ before, after: result });
      const remaining = parse(result).errors.length;
      const summary = result !== before ? `建议稿还剩 ${remaining} 个诊断，可核对后应用。`
        : remaining ? `没有可应用的改动，还剩 ${remaining} 个诊断。` : '没有需要应用的改动。';
      setNotice(protectedSkipped ? summary + ' 含连音符的小节已保留，等待支持对应语法。' : summary);
      if (skipped) setError(`${skipped} 行未采用云端建议。${failure}`);
    } finally {
      if (!request.signal.aborted) {
        setBusy(null);
        setProgress('');
      }
    }
  };

  const handlePlay = async () => {
    if (!parsed.score || checking) return;
    if (status === 'playing') { player.current?.stop(); return; }
    const instance = player.current ?? new Player();
    player.current = instance;
    instance.setStatusChangeCallback(setStatus);
    instance.setNoteHighlightCallback((index, active) => setActiveNotes(active ? [...active] : index < 0 ? [] : [index]));
    instance.loadScore(parsed.score);
    try { await instance.play(); } catch { setError('无法播放简谱，请检查浏览器的音频权限。'); }
  };

  const handleSave = () => {
    try {
      createMyScore(source, parsed.score?.metadata.title || '图片转写');
      setNotice('已保存到我的谱谱。');
    } catch { setError('保存失败，请复制源码后重试。'); }
  };

  return (
    <main className="recognition-lab"
      onDragEnter={event => {
        if (!event.dataTransfer.types.includes('Files')) return;
        event.preventDefault();
        dragDepth.current += 1;
        setDragging(true);
      }}
      onDragOver={event => {
        if (event.dataTransfer.types.includes('Files')) event.preventDefault();
      }}
      onDragLeave={() => {
        dragDepth.current = Math.max(0, dragDepth.current - 1);
        if (!dragDepth.current) setDragging(false);
      }}
      onDrop={event => {
        if (!event.dataTransfer.files.length) return;
        event.preventDefault();
        dragDepth.current = 0;
        setDragging(false);
        void handleFile(event.dataTransfer.files[0]);
      }}>
      <header className="recognition-header">
        <div className="recognition-heading">
          <Link to="/labs" aria-label="返回实验室">← 实验室</Link>
          <h1>图片识谱</h1>
        </div>
        <div className="recognition-actions">
          <input ref={input} hidden type="file" accept="image/jpeg,image/png,image/webp" aria-label="选择简谱图片" onChange={event => {
            const file = event.target.files?.[0];
            if (file) void handleFile(file);
            event.target.value = '';
          }} />
          <button className="recognition-action recognition-primary" onClick={() => input.current?.click()}>
            {image ? '更换图片' : '选择图片'}
          </button>
          <button className="recognition-action" disabled={!source.trim()} onClick={handleSave}>存为新谱</button>
        </div>
      </header>

      <RecognitionCapabilities mode={mode} onModeChange={setMode} localApi={localApi}
        service={service} checking={checkingService} disabled={busy !== null}
        onSaveLocalApi={handleSaveLocalApi} onRefresh={() => setServiceVersion(value => value + 1)} />

      <section className="recognition-workspace" aria-label="简谱编辑和预览">
        <ResizablePanels defaultExpanded defaultLeftWidth={42} minLeftWidth={285} minRightWidth={285}
          left={<div className="recognition-editor"><Editor value={source} onChange={handleEdit}
            parseErrors={errors} sourceRangeToLocate={location ?? sync.sourceRangeToLocate} scrollToLine={sync.scrollToLine}
            onScroll={sync.handleEditorScroll} onSelectionChange={range => {
              setSelection(range && range.from !== range.to ? range : null);
              sync.handleSelectionChange(range);
            }} /></div>}
          right={<div className="recognition-preview">
            <div className="recognition-preview-bar">
              <span>曲谱预览</span>
              <button className="recognition-action" disabled={!parsed.score || checking} onClick={() => void handlePlay()}>
                {status === 'playing' ? '停止试听' : '试听'}
              </button>
            </div>
            <div className="recognition-preview-body">
              {parsed.score ? <div className="recognition-score">
                <ScoreView score={parsed.score} currentNoteIndex={activeNotes[0] ?? -1} activeNoteIndices={activeNotes}
                  isPlaying={status === 'playing'} playbackStatus={status} noteFontSize={28} respectSourceLineBreaks
                  selectedSourceRange={sync.selectedSourceRange} scrollToMeasure={sync.scrollToMeasure}
                  onScrollMeasure={sync.handlePreviewScroll} onSourceRangeSelect={(range: { from: number; to: number }) => {
                    setLocation(null);
                    sync.handleSourceRangeSelect(range);
                  }} />
              </div> : <div className="recognition-empty">
                {image ? <p>转写后的简谱会显示在这里。</p> : <>
                  <span aria-hidden="true" className="recognition-example">3 5 (6 1′) <i>|</i></span>
                  <p>{EMPTY_IMAGE}</p>
                  <button className="recognition-action" onClick={() => input.current?.click()}>选择简谱图片</button>
                </>}
              </div>}
              {busy === 'recognize' && <div className="recognition-transcribing" aria-hidden="true">
                <div className="recognition-transcribing-notes">
                  <span>1</span><span>2</span><span>3</span><span>4</span>
                  <i />
                </div>
                <p>正在转写简谱…</p>
              </div>}
            </div>
          </div>} />
      </section>

      <section className="recognition-checks" aria-label="诊断与复核">
        <div className="recognition-check-header">
          <h2>诊断与复核</h2>
          {mode === 'local' && image && <button type="button" className="recognition-action"
            disabled={busy !== null} onClick={() => void recognizeImage(image)}>识别当前图</button>}
          <button type="button" className="recognition-action" onClick={() => setTrainingOpen(true)}>本地模型进度</button>
          <button type="button" className="recognition-action" onClick={() => setSettingsOpen(true)}>
            {hasReview ? '云端复核设置' : '配置云端复核'}
          </button>
          <span role="status">{busy === 'loading' ? '正在读取图片…' : busy === 'recognize' ? '正在转写简谱…'
            : busy === 'review' ? progress || '正在检查源码…' : notice ||
            (checking ? '正在校验源码…' : source ? `${errors.length} 个语法诊断` : '等待乐谱')}</span>
        </div>
        {error && <p className="recognition-error" role="alert">{error}</p>}
        {mode === 'local' && service && !service.local && <p className="recognition-hint">
          本地识谱服务未连接。请在上方「本地识谱」中启动容器并填写服务地址；也可以改用云识谱。
        </p>}
        {pendingDraft && <div className="recognition-row-review">
          <span>已生成新初稿。应用后会替换当前源码。</span>
          <button className="recognition-action recognition-primary" onClick={() => handleUseDraft(pendingDraft)}>使用识别初稿</button>
          <button className="recognition-action" onClick={() => setPendingDraft(null)}>保留当前稿</button>
        </div>}
        {draft?.issues.map(issue => <p className="recognition-hint" key={issue}>{issue}</p>)}
        {errors.length > 0 && <ul className="recognition-diagnostics">
          {errors.map((item, index) => {
            const line = lines.find(line => line.number === item.position.line);
            const offset = item.position.offset ?? line?.from ?? 0;
            const fix = slashWhitespaceFix(source, item);
            const imageRow = mapped && line ? draft?.rows[lines.indexOf(line)] : undefined;
            const { measures, protectedNumbers } = measureScope(parsed.score, item.position.line, imageRow);
            const unsupported = measures.some(measure => protectedNumbers.has(measure.number)
              && measureHasDiagnostic(measure, item));
            return <li key={index}>
              <button className="recognition-diagnostic" onClick={() => {
                setLocation({ from: offset, to: offset + (item.length ?? 1) });
                if (line && draft && rowMappingValid && draft.rows.length === lines.length) {
                  setRowIndex(lines.indexOf(line));
                  setCollapsed(false);
                }
              }}>第 {item.position.line} 行 · {item.message}</button>
              {unsupported && <span className="recognition-hint">原图含连音符，当前语法无法忠实表达</span>}
              {fix && <button className="recognition-action" onClick={() => handleEdit(fix)}>合并减时线空格</button>}
            </li>;
          })}
        </ul>}
        {draft && <div className="recognition-row-review">
          <label>原图谱行 <select value={rowIndex} onChange={event => {
            const index = Number(event.target.value);
            setRowIndex(index);
            setCollapsed(false);
            if (rowMappingValid && lines.length === draft.rows.length) setLocation(lines[index]);
          }}>
            {draft.rows.map((item, index) => <option key={index} value={index}>
              第 {index + 1} 行{item.issues.length ? ' · 待核对' : ''}
            </option>)}
          </select></label>
          <button className="recognition-action" disabled={!mapped || !hasReview || busy !== null}
            onClick={() => void handleReview('row')}>云端复核这一行</button>
          <span className="recognition-hint">
            {!mapped ? '源码的谱行对应关系已变化，请参照原图手动核对。' : hasReview ? '仅发送所选谱行的图片与源码' : '请先配置云端复核'}
          </span>
        </div>}
        {row?.issues.map(issue => <p className="recognition-hint" key={issue}>{issue}</p>)}
        {image && <CalibrationSave key={imageUrl} image={image} source={source}
          title={checking ? undefined : parsed.score?.metadata.title} draft={draft ?? pendingDraft}
          available={Boolean(service?.sampleStorage)} busy={busy !== null || pendingDraft !== null} />}
        <div className="recognition-row-review">
          <button type="button" className="recognition-action" disabled={!errors.length || busy !== null}
            onClick={() => void handleReview('all')}>修复全部报错</button>
          <button type="button" className="recognition-action" disabled={!selected.length || !mapped || (!connection && !draft?.localRepair) || busy !== null}
            onClick={() => void handleReview('selection')}>修复所选源码</button>
          {busy === 'review' && <button type="button" className="recognition-action" onClick={() => {
            job.current?.abort();
            setBusy(null);
            setProgress('');
            setNotice('已停止复核。');
          }}>停止复核</button>}
          <span className="recognition-hint">{selected.length
            ? `已选中 ${selected.length} 行的源码` : '可在编辑器中选中需要修复的音符'}</span>
        </div>
        {review && <div className="recognition-proposal">
          <h3>修复建议 · {changes.length} 行</h3>
          {changes.map(change => <div key={change.number}>
            <p className="recognition-hint">源码第 {change.number} 行</p>
            <div className="recognition-diff">
              <div><span>当前</span><code>{change.before}</code></div>
              <div><span>建议</span><code>{change.after}</code></div>
            </div>
          </div>)}
          {lyricsMayShift && <p className="recognition-hint">建议改变了发声音符的数量，应用后请核对歌词落点。</p>}
          {source !== review.before && <p className="recognition-hint">源码已变更，请重新复核。</p>}
          <div className="recognition-actions">
            <button className="recognition-action recognition-primary" disabled={source !== review.before}
              onClick={() => {
                if (currentSource.current !== review.before) return;
                handleEdit(review.after);
                setReview(null);
                setNotice('已应用建议，可在源码中继续调整。');
              }}>应用建议</button>
            <button className="recognition-action" onClick={() => setReview(null)}>保留当前源码</button>
          </div>
        </div>}

      </section>

      {trainingOpen && <TrainingProgress onClose={() => setTrainingOpen(false)} />}
      {settingsOpen && <ReviewSettings connection={connection}
        onClose={() => setSettingsOpen(false)} onClear={() => {
          const cleared = saveReviewConnection(null);
          setConnection(null);
          setSettingsOpen(false);
          setNotice(cleared ? '已停用并清除保存的云端配置。' : '已停用。浏览器拒绝清除已保存的配置。');
        }} onApply={value => {
          const saved = saveReviewConnection(value);
          setConnection(value);
          setSettingsOpen(false);
          setNotice(saved ? '已启用并保存云端配置。' : '已启用。浏览器拒绝保存，本次页面内仍可使用。');
        }} />}
      {image && imageUrl && <FloatingScoreImage key={imageUrl} url={imageUrl} name={image.name} row={row}
        collapsed={collapsed} onToggle={() => setCollapsed(value => !value)} />}
      {dragging && <div className="recognition-drop" aria-hidden="true"><span>松开即可读取简谱图片</span></div>}
    </main>
  );
};

export default RecognitionLabPage;
