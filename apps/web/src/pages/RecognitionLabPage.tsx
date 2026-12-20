import Select from '../components/ui/Select';
import { LabHeader } from '../components/Labs/LabHeader';
import { Button } from '../components/ui/shadcn';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { parse, type PlaybackStatus } from '@hh-jianpu/core';
import type { OmrProgress } from '@hh-jianpu/omr';
import { Player } from '../adapters/audio/synth';
import Editor from '../components/Editor/Editor';
import { ResizablePanels } from '../components/ResizablePanels';
import ScoreView from '../components/ScoreView/ScoreView';
import { createMyScore } from '../services/myScores';
import { applyImageRepair, changedRows, lyricAlignmentMayChange, measureHasDiagnostic, measureScope, repairKnownErrors, selectedTargets,
  type SelectionRange } from '../features/recognition-lab/repairs';
import { FloatingScoreImage } from '../components/FloatingScoreImage/FloatingScoreImage';
import { clipboardImageFile, readClipboardImage } from '../components/ImageImport/clipboardImage';
import { CalibrationSave } from '../features/recognition-lab/CalibrationSave';
import {
  melodyLines, slashWhitespaceFix,
} from '../features/recognition-lab/recognition';
import { recognizeInBrowser } from '../services/ocr/browser-engine';
import { loadRecognitionImage } from '../services/ocr/recognitionImage';
import type { LabImage, RecognitionDraft } from '../services/ocr/recognitionTypes';
import { recordTimingSample } from '../services/ocr/timing';
import { RecognitionWaiting } from '../features/recognition-lab/RecognitionWaiting';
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
  const [busy, setBusy] = useState<'loading' | 'recognize' | null>(null);
  const [progress, setProgress] = useState<OmrProgress | null>(null);
  const [notice, setNotice] = useState('');
  const clipboardRequest = useRef(0);
  const [clipboardError, setClipboardError] = useState('');
  const [error, setError] = useState('');
  const [dragging, setDragging] = useState(false);
  const [collapsed, setCollapsed] = useState(false);
  const [rowIndex, setRowIndex] = useState(0);
  const [rowMappingValid, setRowMappingValid] = useState(true);
  const [location, setLocation] = useState<{ from: number; to: number } | null>(null);
  const [selection, setSelection] = useState<SelectionRange | null>(null);
  const [review, setReview] = useState<{ before: string; after: string } | null>(null);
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

  useEffect(() => () => { clipboardRequest.current++; job.current?.abort(); }, []);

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
    setProgress(null);
    setBusy('recognize');
    const startedAt = performance.now();
    const before = currentSource.current;
    try {
      const result = await recognizeInBrowser(nextImage.preview, {
        signal: request.signal,
        onProgress: setProgress,
      });
      if (request.signal.aborted) return;
      recordTimingSample({
        pixels: nextImage.canvas.width * nextImage.canvas.height,
        totalMs: performance.now() - startedAt,
        at: Date.now(),
      });
      if (!before.trim() && currentSource.current === before) handleUseDraft(result);
      else setPendingDraft(result);
    } catch (failure) {
      if (!request.signal.aborted) {
        setError(failure instanceof Error && failure.name === 'Error'
          ? failure.message : '浏览器内识别失败，请重试。');
      }
    } finally {
      if (!request.signal.aborted) {
        setProgress(null);
        setBusy(null);
      }
    }
  }, [handleUseDraft]);

  const handleFile = useCallback(async (file: File) => {
    clipboardRequest.current++;
    setClipboardError('');
    job.current?.abort();
    const request = new AbortController();
    job.current = request;
    setError('');
    setNotice('');
    setProgress(null);
    setBusy('loading');
    try {
      const nextImage = await loadRecognitionImage(file);
      if (request.signal.aborted) return;
      setImage(nextImage);
      setDraft(null);
      setPendingDraft(null);
      setReview(null);
      setCollapsed(window.matchMedia('(max-width: 767px)').matches);
      await recognizeImage(nextImage);
    } catch (failure) {
      if (!request.signal.aborted) {
        setError(failure instanceof Error && failure.name === 'Error' ? failure.message : '无法打开图片，请选择 JPG、PNG 或 WebP。');
      }
    } finally {
      if (!request.signal.aborted) setBusy(null);
    }
  }, [recognizeImage]);

  const importClipboard = async () => {
    const token = ++clipboardRequest.current;
    setClipboardError('');
    try {
      const file = await readClipboardImage();
      if (token !== clipboardRequest.current) return;
      if (file) void handleFile(file);
      else setClipboardError('剪贴板里没有图片，请先复制简谱图片。');
    } catch {
      if (token === clipboardRequest.current) {
        setClipboardError('无法直接读取剪贴板，请按 Ctrl+V 或 ⌘V 粘贴图片，或点击「选择图片」。');
      }
    }
  };

  useEffect(() => {
    const handlePaste = (event: ClipboardEvent) => {
      const file = clipboardImageFile(event.clipboardData);
      if (file) { event.preventDefault(); void handleFile(file); }
    };
    window.addEventListener('paste', handlePaste);
    return () => window.removeEventListener('paste', handlePaste);
  }, [handleFile]);

  /** 只应用本地可验证的规则，不调用任何服务。 */
  const handleLocalRepair = (scope: 'selection' | 'all') => {
    const before = currentSource.current;
    const targets = scope === 'selection' ? selectedTargets(before, selection) : undefined;
    if (scope === 'selection' && !targets?.length) {
      setNotice('请先在编辑器中选中需要修复的音符。');
      return;
    }
    const repaired = repairKnownErrors(applyImageRepair(before, mapped ? draft : null, targets));
    if (repaired === before) {
      setNotice('没有可自动修复的改动，请对照原图手动调整。');
      return;
    }
    setReview({ before, after: repaired });
    setNotice('已生成本地修复建议，可核对后应用。');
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
      setNotice('已保存到我的谱子。');
    } catch { setError('保存失败，请复制源码后重试。'); }
  };

  return (
    <main className="lab-shell recognition-lab"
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
      <LabHeader title="图片识谱" description="导入简谱图片，核对识别结果并保存曲谱。" actions={<>
          <input ref={input} hidden type="file" accept="image/jpeg,image/png,image/webp" aria-label="选择简谱图片" onChange={event => {
            const file = event.target.files?.[0];
            if (file) void handleFile(file);
            event.target.value = '';
          }} />
          <Button variant="outline" type="button" onClick={importClipboard}>从剪贴板获取图片</Button>
          <Button variant="default" onClick={() => input.current?.click()}>
            {image ? '更换图片' : '选择图片'}
          </Button>
          <Button variant="outline" disabled={!source.trim()} onClick={handleSave}>存为新谱</Button>
        </>} />
      {clipboardError && <p role="alert" className="recognition-error">{clipboardError}</p>}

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
              <Button variant="outline" size="sm" disabled={!parsed.score || checking} onClick={() => void handlePlay()}>
                {status === 'playing' ? '停止试听' : '试听'}
              </Button>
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
                  <Button variant="unstyled" size={null} className="recognition-action" onClick={() => input.current?.click()}>选择简谱图片</Button>
                </>}
              </div>}
              <RecognitionWaiting
                active={busy === 'loading' || busy === 'recognize'}
                phase={busy === 'loading' ? 'loading' : 'recognize'}
                progress={progress}
                pixels={image ? image.canvas.width * image.canvas.height : 0}
              />
            </div>
          </div>} />
      </section>

      <section className="recognition-checks" aria-label="诊断与复核">
        <div className="recognition-check-header">
          <h2>诊断与复核</h2>
          {image && <Button variant="unstyled" size={null} type="button" className="recognition-action"
            disabled={busy !== null} onClick={() => void recognizeImage(image)}>识别当前图</Button>}
          <span role="status">{busy === 'loading' ? '正在读取图片…' : busy === 'recognize' ? '正在转写简谱…'
            : notice || (checking ? '正在校验源码…' : source ? `${errors.length} 个语法诊断` : '等待乐谱')}</span>
        </div>
        {error && <p className="recognition-error" role="alert">{error}</p>}
        {pendingDraft && <div className="recognition-row-review">
          <span>已生成新初稿。应用后会替换当前源码。</span>
          <Button variant="unstyled" size={null} className="recognition-action recognition-primary" onClick={() => handleUseDraft(pendingDraft)}>使用识别初稿</Button>
          <Button variant="unstyled" size={null} className="recognition-action" onClick={() => setPendingDraft(null)}>保留当前稿</Button>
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
              <Button variant="unstyled" size={null} className="recognition-diagnostic" onClick={() => {
                setLocation({ from: offset, to: offset + (item.length ?? 1) });
                if (line && draft && rowMappingValid && draft.rows.length === lines.length) {
                  setRowIndex(lines.indexOf(line));
                  setCollapsed(false);
                }
              }}>第 {item.position.line} 行 · {item.message}</Button>
              {unsupported && <span className="recognition-hint">原图含连音符，当前语法无法忠实表达</span>}
              {fix && <Button variant="unstyled" size={null} className="recognition-action" onClick={() => handleEdit(fix)}>合并减时线空格</Button>}
            </li>;
          })}
        </ul>}
        {draft && <div className="recognition-row-review">
          <div className="recognition-select">
            <label htmlFor="review-score-row">原图谱行</label>
            <Select id="review-score-row" size="sm" value={String(rowIndex)} onChange={value => {
              const index = Number(value);
              setRowIndex(index);
              setCollapsed(false);
              if (rowMappingValid && lines.length === draft.rows.length) setLocation(lines[index]);
            }} options={draft.rows.map((item, index) => ({
              value: String(index), label: '第 ' + (index + 1) + ' 行' + (item.issues.length ? ' · 待核对' : ''),
            }))} />
          </div>
        </div>}
        {row?.issues.map(issue => <p className="recognition-hint" key={issue}>{issue}</p>)}
        {image && <CalibrationSave key={imageUrl} image={image} source={source}
          title={checking ? undefined : parsed.score?.metadata.title} draft={draft ?? pendingDraft}
          available busy={busy !== null || pendingDraft !== null} />}
        <div className="recognition-row-review">
          <Button variant="unstyled" size={null} type="button" className="recognition-action" disabled={!errors.length || busy !== null}
            onClick={() => handleLocalRepair('all')}>修复全部报错</Button>
          <Button variant="unstyled" size={null} type="button" className="recognition-action" disabled={!selected.length || !mapped || busy !== null}
            onClick={() => handleLocalRepair('selection')}>修复所选源码</Button>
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
            <Button variant="unstyled" size={null} className="recognition-action recognition-primary" disabled={source !== review.before}
              onClick={() => {
                if (currentSource.current !== review.before) return;
                handleEdit(review.after);
                setReview(null);
                setNotice('已应用建议，可在源码中继续调整。');
              }}>应用建议</Button>
            <Button variant="unstyled" size={null} className="recognition-action" onClick={() => setReview(null)}>保留当前源码</Button>
          </div>
        </div>}

      </section>

      {image && imageUrl && <FloatingScoreImage key={imageUrl} url={imageUrl} name={image.name} row={row}
        collapsed={collapsed} onToggle={() => setCollapsed(value => !value)} />}
      {dragging && <div className="recognition-drop" aria-hidden="true"><span>松开即可读取简谱图片</span></div>}
    </main>
  );
};

export default RecognitionLabPage;
