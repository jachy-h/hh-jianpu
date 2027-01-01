import { Image, SlidersHorizontal } from 'lucide-react';
import { CardLayoutControls } from './CardLayoutControls';
import { Button } from '../ui/shadcn';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import type { Score } from '@hh-jianpu/core';
import Modal from '../ui/Modal';
import {
  PRACTICE_CARD_DESCRIPTION, PRACTICE_CARD_PDF_BUSY, PRACTICE_CARD_PDF_DONE, PRACTICE_CARD_PDF_ERROR,
  PRACTICE_CARD_PDF_LABEL, PRACTICE_CARD_PRINT_BUSY, PRACTICE_CARD_PRINT_ERROR, PRACTICE_CARD_PRINT_LABEL,
  PRACTICE_CARD_SHOW_STAMP_HINT, PRACTICE_CARD_SHOW_STAMP_LABEL, PRACTICE_CARD_STAMP_HIDDEN_HINT,
  PRACTICE_CARD_TITLE, practiceCardPdfFileName,
} from './share-card-utils';
import { PracticeArtworkPicker } from './PracticeArtworkPicker';
import { loadCustomStamps, type CustomStamp } from './customStamps';
import { createPracticePostcardBlobs } from './exportPracticePostcard';
import { createPracticePostcardPdfBlob } from './exportPracticePostcardPdf';
import { DEFAULT_PRACTICE_CARD_ARTWORK_ID, initialCardLayout } from './practicePostcard';
import { PRACTICE_ANNOTATION_OPTIONS, type PracticeAnnotationOptions } from './practicePostcardAnnotations';
import { printShareCardPages } from './printShareCard';
import { beginProductTask, finishProductTask } from '../../services/productAnalytics';

type ShareCardStatus = 'generating' | 'ready' | 'error';

interface ShareCardPage {
  readonly blob: Blob;
  readonly preview: string;
  readonly fileName: string;
}

interface ShareCardModalProps {
  readonly isOpen: boolean;
  readonly onClose: () => void;
  readonly score: Score;
  /** 曲名缺失时使用列表或社区曲谱名。 */
  readonly fallbackTitle?: string;
}

/** 分享/打印-练习卡：完整谱面预览、PNG/PDF 下载与打印；图片全部在本地生成，不上传曲谱。 */
export const ShareCardModal: React.FC<ShareCardModalProps> = ({
  isOpen, onClose, score, fallbackTitle,
}) => {
  const generationRef = useRef(0);
  const pdfJobRef = useRef(0);
  const printJobRef = useRef(0);
  const isOpenRef = useRef(isOpen);
  const [status, setStatus] = useState<ShareCardStatus>('generating');
  const [layout, setLayout] = useState(() => initialCardLayout(score));
  const [panel, setPanel] = useState<'layout' | 'art'>('layout');
  const [artworkId, setArtworkId] = useState(DEFAULT_PRACTICE_CARD_ARTWORK_ID);
  const [customStamps, setCustomStamps] = useState<CustomStamp[]>(() => loadCustomStamps());
  const [showStamp, setShowStamp] = useState(true);
  const [annotations, setAnnotations] = useState<PracticeAnnotationOptions>({});
  const [pages, setPages] = useState<readonly ShareCardPage[]>([]);
  const [pageIndex, setPageIndex] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState('');
  const [pdfBusy, setPdfBusy] = useState(false);
  const [printBusy, setPrintBusy] = useState(false);
  const displayTitle = score.metadata.title?.trim() || fallbackTitle?.trim() || '未命名曲谱';
  const currentPage = pages[pageIndex] ?? pages[0];
  const pageCount = pages.length;

  useEffect(() => () => {
    for (const page of pages) URL.revokeObjectURL(page.preview);
  }, [pages]);

  const generate = useCallback(async (generation: number) => {
    pdfJobRef.current += 1;
    setPdfBusy(false);
    printJobRef.current += 1;
    setPrintBusy(false);
    setStatus('generating');
    setError(null);
    setNotice('');
    try {
      const customStamp = customStamps.find(stamp => stamp.id === artworkId);
      const blobs = await createPracticePostcardBlobs(score, {
        title: fallbackTitle,
        artworkId: customStamp ? undefined : artworkId,
        artworkSource: customStamp?.source,
        showStamp, layout, ...annotations,
      });
      if (generation !== generationRef.current || !isOpenRef.current) return;
      setPages(blobs.map(page => ({
        blob: page.blob,
        fileName: page.fileName,
        preview: URL.createObjectURL(page.blob),
      })));
      setPageIndex(index => Math.min(index, Math.max(0, blobs.length - 1)));
      setStatus('ready');
    } catch (cause) {
      if (generation !== generationRef.current || !isOpenRef.current) return;
      setStatus('error');
      setError(cause instanceof Error ? cause.message : '生成失败，请重试');
    }
  }, [annotations, artworkId, customStamps, fallbackTitle, layout, score, showStamp]);

  useEffect(() => {
    isOpenRef.current = isOpen;
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) return;
    const generation = ++generationRef.current;
    setStatus('generating');
    setNotice('');
    const timer = window.setTimeout(() => void generate(generation), 150);
    return () => window.clearTimeout(timer);
  }, [isOpen, generate]);

  useEffect(() => {
    if (!isOpen) {
      pdfJobRef.current += 1;
      setPdfBusy(false);
      printJobRef.current += 1;
      setPrintBusy(false);
      setPages([]);
      setPageIndex(0);
      setArtworkId(DEFAULT_PRACTICE_CARD_ARTWORK_ID);
      setShowStamp(true);
      setCustomStamps(loadCustomStamps());
      setAnnotations({});
      setPanel('layout');
      setLayout(initialCardLayout(score));
    }
  }, [isOpen, score]);

  const canCopy = typeof navigator !== 'undefined'
    && typeof navigator.clipboard !== 'undefined'
    && typeof navigator.clipboard.write === 'function'
    && typeof ClipboardItem !== 'undefined';

  const downloadPage = (page: ShareCardPage) => {
    const anchor = document.createElement('a');
    anchor.href = page.preview;
    anchor.download = page.fileName;
    document.body.append(anchor);
    anchor.click();
    anchor.remove();
  };

  const handleDownloadCurrent = () => {
    if (!currentPage) return;
    const attempt = beginProductTask('export', 'png');
    downloadPage(currentPage);
    finishProductTask(attempt, 'success');
    setNotice(pageCount > 1 ? `已下载第 ${pageIndex + 1} 页 PNG` : '已下载 PNG');
  };

  const handleDownloadPdf = async () => {
    if (!pages.length || pdfBusy) return;
    const attempt = beginProductTask('export', 'pdf');
    const job = ++pdfJobRef.current;
    setPdfBusy(true);
    setNotice('');
    try {
      const pdf = await createPracticePostcardPdfBlob(pages.map(page => page.blob));
      if (job !== pdfJobRef.current || !isOpenRef.current) {
        finishProductTask(attempt, 'cancel');
        return;
      }
      const url = URL.createObjectURL(pdf);
      const anchor = document.createElement('a');
      anchor.href = url;
      anchor.download = practiceCardPdfFileName(displayTitle);
      document.body.append(anchor);
      anchor.click();
      anchor.remove();
      finishProductTask(attempt, 'success');
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
      setNotice(PRACTICE_CARD_PDF_DONE);
    } catch {
      finishProductTask(attempt, 'failure', { reason: 'generation' });
      if (job !== pdfJobRef.current || !isOpenRef.current) return;
      setNotice(PRACTICE_CARD_PDF_ERROR);
    } finally {
      if (job === pdfJobRef.current && isOpenRef.current) setPdfBusy(false);
    }
  };

  const handlePrint = async () => {
    if (!pages.length || printBusy) return;
    const attempt = beginProductTask('export', 'print');
    const job = ++printJobRef.current;
    setPrintBusy(true);
    setNotice('');
    try {
      await printShareCardPages(pages.map(page => page.preview), displayTitle);
      finishProductTask(attempt, 'success');
    } catch {
      finishProductTask(attempt, 'failure', { reason: 'generation' });
      if (job !== printJobRef.current || !isOpenRef.current) return;
      setNotice(PRACTICE_CARD_PRINT_ERROR);
    } finally {
      if (job === printJobRef.current && isOpenRef.current) setPrintBusy(false);
    }
  };

  const handleDownloadAll = () => {
    if (status !== 'ready' || !pages.length) return;
    const attempt = beginProductTask('export', 'png');
    for (const page of pages) downloadPage(page);
    finishProductTask(attempt, 'success');
    if (pages.length === 1) {
      setNotice('已下载 PNG');
      return;
    }
    setNotice(`已开始下载 ${pages.length} 张 PNG，如浏览器询问请允许下载多个文件`);
  };

  const handleCopy = async () => {
    if (!currentPage) return;
    const attempt = beginProductTask('share', 'card');
    try {
      await navigator.clipboard.write([new ClipboardItem({ 'image/png': currentPage.blob })]);
      finishProductTask(attempt, 'success');
      setNotice(pageCount > 1 ? `第 ${pageIndex + 1} 页图片已复制，可以粘贴到聊天窗口` : '图片已复制，可以粘贴到聊天窗口');
    } catch {
      finishProductTask(attempt, 'failure', { reason: 'generation' });
      setNotice('当前浏览器不支持复制图片，请下载后发送');
    }
  };

  const handleRetry = () => {
    const generation = ++generationRef.current;
    void generate(generation);
  };

  const handleAnnotationChange = (key: keyof PracticeAnnotationOptions, checked: boolean) => {
    generationRef.current += 1;
    setStatus('generating');
    setAnnotations(previous => ({ ...previous, [key]: checked }));
  };

  const handleShowStampChange = (checked: boolean) => {
    generationRef.current += 1;
    setStatus('generating');
    setShowStamp(checked);
  };

  const secondaryButtonClass = 'rounded-lg border border-divider bg-paper px-3 py-2 text-xs font-medium text-secondary transition-colors hover:border-select-border hover:text-link disabled:cursor-not-allowed disabled:opacity-40';

  return (
    <Modal
      open={isOpen}
      onClose={onClose}
      onConfirm={handleDownloadAll}
      labelledBy="share-card-title"
      className="max-w-[1080px] h-[min(90dvh,900px)]"
    >
      <div className="flex shrink-0 items-start justify-between gap-4 border-b border-barline px-5 py-4 sm:px-6">
        <div>
          <h2 id="share-card-title" className="line-clamp-1 break-all text-base font-semibold">
            {PRACTICE_CARD_TITLE}
            <span className="ml-3 border-l border-divider pl-3 text-sm font-normal text-secondary">{displayTitle}</span>
          </h2>
          <p className="mt-1 text-xs leading-5 text-played">
            {PRACTICE_CARD_DESCRIPTION}
          </p>
        </div>
        <Button variant="unstyled" size={null}
          type="button"
          onClick={onClose}
          aria-label="关闭分享卡"
          className="rounded-md p-1 text-played transition-colors hover:bg-canvas hover:text-ink"
        >
          <svg aria-hidden="true" className="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
            <path d="M6 6l12 12M18 6L6 18" strokeLinecap="round" />
          </svg>
        </Button>
      </div>

      <div className="grid min-h-0 flex-1 grid-rows-[minmax(0,42%)_minmax(0,1fr)] md:grid-cols-[320px_minmax(0,1fr)] md:grid-rows-1">
        <aside className="order-2 flex min-h-0 flex-col border-t border-divider md:order-1 md:border-r md:border-t-0">
          <div className="flex shrink-0 gap-5 border-b border-divider px-5" role="group" aria-label="练习卡设置">
            {([['layout', '谱面排版', SlidersHorizontal], ['art', '邮票插画', Image]] as const).map(([id, label, Icon]) =>
              <Button variant="unstyled" size={null} key={id} type="button" aria-pressed={panel === id} onClick={() => setPanel(id)}
                className="hh-underline-tab flex items-center gap-2 px-1 py-3 text-sm font-medium text-secondary transition-colors hover:text-ink aria-pressed:text-link">
                <Icon size={16} aria-hidden />{label}
              </Button>)}
          </div>
          <fieldset disabled={pdfBusy || printBusy} key={panel} className="hh-panel-enter min-h-0 min-w-0 flex-1 overflow-y-auto overscroll-contain p-4 md:p-5">
            {panel === 'art' ? <>
              <div className="mb-4 rounded-lg border border-divider bg-canvas px-3 py-2.5">
                <Button
                  variant="unstyled"
                  size={null}
                  type="button"
                  role="switch"
                  aria-checked={showStamp}
                  onClick={() => handleShowStampChange(!showStamp)}
                  className="flex min-h-9 w-full items-center justify-between gap-3 text-sm font-medium"
                >
                  {PRACTICE_CARD_SHOW_STAMP_LABEL}
                  <span aria-hidden className={`flex h-5 w-9 shrink-0 items-center rounded-full p-0.5 ${showStamp ? 'justify-end bg-brand' : 'bg-played'}`}>
                    <span className="size-4 rounded-full bg-white" />
                  </span>
                </Button>
                <p className="mt-1 text-xs leading-5 text-secondary">
                  {showStamp ? PRACTICE_CARD_SHOW_STAMP_HINT : PRACTICE_CARD_STAMP_HIDDEN_HINT}
                </p>
              </div>
              <PracticeArtworkPicker
                selectedId={artworkId}
                onSelect={setArtworkId}
                customStamps={customStamps}
                onCustomStampsChange={setCustomStamps}
                disabled={!showStamp || pdfBusy || printBusy}
              />
            </> : <>
              <CardLayoutControls layout={layout} change={setLayout} reset={() => setLayout(initialCardLayout(score))} />
              <fieldset className="mt-4 grid grid-cols-2 gap-2">
                <legend className="mb-2 text-sm font-medium">谱面标注</legend>
                {PRACTICE_ANNOTATION_OPTIONS.map(({ key, label }) => (
                  <label key={key} className="flex min-h-10 cursor-pointer items-center gap-2 rounded-lg border border-divider px-3 text-sm has-[:checked]:border-link has-[:checked]:bg-selection">
                    <input type="checkbox" className="h-4 w-4 accent-link" checked={annotations[key] ?? false}
                      disabled={pdfBusy || printBusy} onChange={event => handleAnnotationChange(key, event.currentTarget.checked)} />
                    {label}
                  </label>
                ))}
              </fieldset>
            </>}
          </fieldset>
        </aside>

        <section aria-label="练习卡预览" className="relative order-1 grid grid-rows-[minmax(0,1fr)] min-h-0 min-w-0 place-items-center overflow-hidden bg-canvas p-3 md:order-2 md:p-6">
          {status === 'generating' && currentPage && <span role="status" className="absolute right-3 top-3 z-10 rounded-full bg-paper px-3 py-1 text-xs text-secondary shadow-sm">正在更新…</span>}
          {status === 'generating' && !currentPage && (
            <div className="flex flex-col items-center justify-center gap-3 text-sm text-played">
              <span className="h-8 w-8 animate-spin rounded-full border-2 border-barline border-t-highlight" aria-hidden="true" />
              <p role="status">正在生成练习卡…</p>
            </div>
          )}

          {status === 'error' && (
            <div className="flex flex-col items-center justify-center gap-3 text-center">
              <p className="text-sm text-error">{error ?? '生成失败，请重试'}</p>
              {layout.noteSize > 16 && <Button variant="unstyled" size={null} type="button" className="text-sm text-link hover:underline"
                onClick={() => setLayout({ ...layout, noteSize: Math.max(16, layout.noteSize - 4) })}>
                缩小字号并重新排版
              </Button>}
              <Button variant="unstyled" size={null}
                type="button"
                onClick={handleRetry}
                className="rounded-lg border border-divider bg-selection px-3 py-2 text-xs font-medium text-link transition-colors hover:bg-selection"
              >
                重试
              </Button>
            </div>
          )}

          {status !== 'error' && currentPage && (
            <div className="flex h-full min-h-0 w-full flex-col items-center justify-center gap-3">
              <img
                src={currentPage.preview}
                alt={`《${displayTitle}》的练习卡预览${pageCount > 1 ? `，第 ${pageIndex + 1} 页` : ''}`}
                className="min-h-0 max-h-full max-w-full rounded-lg object-contain drop-shadow-md"
              />
              {pageCount > 1 && (
                <div className="flex items-center gap-3" role="group" aria-label="练习卡分页">
                  <Button variant="unstyled" size={null}
                    type="button"
                    onClick={() => setPageIndex(index => Math.max(0, index - 1))}
                    disabled={pageIndex === 0}
                    className={secondaryButtonClass}
                  >
                    上一页
                  </Button>
                  <span className="text-xs text-secondary" role="status" aria-live="polite">
                    第 {pageIndex + 1} / {pageCount} 页
                  </span>
                  <Button variant="unstyled" size={null}
                    type="button"
                    onClick={() => setPageIndex(index => Math.min(pageCount - 1, index + 1))}
                    disabled={pageIndex >= pageCount - 1}
                    className={secondaryButtonClass}
                  >
                    下一页
                  </Button>
                </div>
              )}
            </div>
          )}
        </section>
      </div>

      <div className="shrink-0 border-t border-barline px-3 py-3 sm:px-6">
        {notice && <p role="status" className="mb-2 text-xs text-link">{notice}</p>}
        <div className="flex flex-wrap items-center justify-end gap-1.5">
          <span className="mr-auto hidden text-xs text-secondary sm:inline">{score.measures.length} 小节 · {pageCount || '—'} 页</span>
          {canCopy && (
            <Button variant="unstyled" size={null}
              type="button"
              onClick={() => { void handleCopy(); }}
              disabled={status !== 'ready'}
              className={secondaryButtonClass}
            >
              复制图片
            </Button>
          )}
          {pageCount > 1 && (
            <Button variant="unstyled" size={null}
              type="button"
              onClick={handleDownloadCurrent}
              disabled={status !== 'ready'}
              className={secondaryButtonClass}
            >
              下载本页
            </Button>
          )}
          <Button variant="unstyled" size={null}
            type="button"
            onClick={() => { void handleDownloadPdf(); }}
            disabled={status !== 'ready' || pdfBusy}
            aria-busy={pdfBusy}
            className={secondaryButtonClass}
          >
            {pdfBusy ? PRACTICE_CARD_PDF_BUSY : PRACTICE_CARD_PDF_LABEL}
          </Button>
          <Button variant="unstyled" size={null}
            type="button"
            onClick={() => { void handlePrint(); }}
            disabled={status !== 'ready' || printBusy}
            aria-busy={printBusy}
            className={secondaryButtonClass}
          >
            {printBusy ? PRACTICE_CARD_PRINT_BUSY : PRACTICE_CARD_PRINT_LABEL}
          </Button>
          <Button variant="default" size={null}
            type="button"
            onClick={handleDownloadAll}
            disabled={status !== 'ready'}
            className="rounded-lg primary-action px-3 py-2 text-xs font-medium"
          >
            {pageCount > 1 ? `下载全部 ${pageCount} 张` : '下载'}
          </Button>
        </div>
      </div>
    </Modal>
  );
};
