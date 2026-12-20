import { Button } from '../ui/shadcn';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import type { Score } from '@hh-jianpu/core';
import { createShareCardBlob } from '@hh-jianpu/score-view';
import type { ShareCardFormat } from '@hh-jianpu/score-view';
import Modal from '../ui/Modal';
import Tooltip from '../ui/Tooltip';
import {
  PRACTICE_CARD_DESCRIPTION, PRACTICE_CARD_PDF_BUSY, PRACTICE_CARD_PDF_DONE, PRACTICE_CARD_PDF_ERROR,
  PRACTICE_CARD_PDF_LABEL, PRACTICE_CARD_PRINT_BUSY, PRACTICE_CARD_PRINT_ERROR, PRACTICE_CARD_PRINT_LABEL,
  PRACTICE_CARD_TITLE,
  SHARE_CARD_BRAND, SHARE_CARD_FORMATS, SHARE_CARD_SITE_URL, SHARE_CARD_TAGLINE,
  practiceCardPdfFileName, shareCardFileName,
} from './share-card-utils';
import { PracticeArtworkPicker } from './PracticeArtworkPicker';
import { createPracticePostcardBlobs } from './exportPracticePostcard';
import { createPracticePostcardPdfBlob } from './exportPracticePostcardPdf';
import { DEFAULT_PRACTICE_CARD_ARTWORK_ID } from './practicePostcard';
import { PRACTICE_ANNOTATION_OPTIONS, type PracticeAnnotationOptions } from './practicePostcardAnnotations';
import { printShareCardPages } from './printShareCard';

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
  /** practice：编辑器旧练习卡；postcard：列表页完整谱面练习卡。 */
  readonly variant?: 'practice' | 'postcard';
  /** 曲名缺失时使用列表中的曲谱名。 */
  readonly fallbackTitle?: string;
}

/** 练习卡预览；图片全部在本地生成，不上传曲谱。 */
export const ShareCardModal: React.FC<ShareCardModalProps> = ({
  isOpen, onClose, score, variant = 'practice', fallbackTitle,
}) => {
  const generationRef = useRef(0);
  const pdfJobRef = useRef(0);
  const printJobRef = useRef(0);
  const isOpenRef = useRef(isOpen);
  const [status, setStatus] = useState<ShareCardStatus>('generating');
  const [format, setFormat] = useState<ShareCardFormat>('portrait');
  const [artworkId, setArtworkId] = useState(DEFAULT_PRACTICE_CARD_ARTWORK_ID);
  const [annotations, setAnnotations] = useState<PracticeAnnotationOptions>({});
  const [pages, setPages] = useState<readonly ShareCardPage[]>([]);
  const [pageIndex, setPageIndex] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState('');
  const [pdfBusy, setPdfBusy] = useState(false);
  const [printBusy, setPrintBusy] = useState(false);
  const isPostcard = variant === 'postcard';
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
      if (isPostcard) {
        const blobs = await createPracticePostcardBlobs(score, { title: fallbackTitle, artworkId, ...annotations });
        if (generation !== generationRef.current || !isOpenRef.current) return;
        setPages(blobs.map(page => ({
          blob: page.blob,
          fileName: page.fileName,
          preview: URL.createObjectURL(page.blob),
        })));
      } else {
        const next = await createShareCardBlob(score, {
          brand: SHARE_CARD_BRAND,
          tagline: SHARE_CARD_TAGLINE,
          siteUrl: SHARE_CARD_SITE_URL,
          qrUrl: `${import.meta.env.BASE_URL}share-card-qr.png`,
          format,
        });
        if (generation !== generationRef.current || !isOpenRef.current) return;
        setPages([{
          blob: next,
          fileName: shareCardFileName(score.metadata.title ?? '', format),
          preview: URL.createObjectURL(next),
        }]);
      }
      setPageIndex(0);
      setStatus('ready');
    } catch (cause) {
      if (generation !== generationRef.current || !isOpenRef.current) return;
      setStatus('error');
      setError(cause instanceof Error ? cause.message : '生成失败，请重试');
    }
  }, [annotations, artworkId, fallbackTitle, format, isPostcard, score]);

  useEffect(() => {
    isOpenRef.current = isOpen;
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) return;
    const generation = ++generationRef.current;
    setPages([]);
    setPageIndex(0);
    setNotice('');
    void generate(generation);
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
      setAnnotations({});
    }
  }, [isOpen]);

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
    downloadPage(currentPage);
    setNotice(pageCount > 1 ? `已下载第 ${pageIndex + 1} 页 PNG` : '已下载 PNG');
  };

  const handleDownloadPdf = async () => {
    if (!isPostcard || !pages.length || pdfBusy) return;
    const job = ++pdfJobRef.current;
    setPdfBusy(true);
    setNotice('');
    try {
      const pdf = await createPracticePostcardPdfBlob(pages.map(page => page.blob));
      if (job !== pdfJobRef.current || !isOpenRef.current) return;
      const url = URL.createObjectURL(pdf);
      const anchor = document.createElement('a');
      anchor.href = url;
      anchor.download = practiceCardPdfFileName(displayTitle);
      document.body.append(anchor);
      anchor.click();
      anchor.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
      setNotice(PRACTICE_CARD_PDF_DONE);
    } catch {
      if (job !== pdfJobRef.current || !isOpenRef.current) return;
      setNotice(PRACTICE_CARD_PDF_ERROR);
    } finally {
      if (job === pdfJobRef.current && isOpenRef.current) setPdfBusy(false);
    }
  };

  const handlePrint = async () => {
    if (!isPostcard || !pages.length || printBusy) return;
    const job = ++printJobRef.current;
    setPrintBusy(true);
    setNotice('');
    try {
      await printShareCardPages(pages.map(page => page.preview), displayTitle);
    } catch {
      if (job !== printJobRef.current || !isOpenRef.current) return;
      setNotice(PRACTICE_CARD_PRINT_ERROR);
    } finally {
      if (job === printJobRef.current && isOpenRef.current) setPrintBusy(false);
    }
  };

  const handleDownloadAll = () => {
    if (status !== 'ready' || !pages.length) return;
    if (pages.length === 1) {
      downloadPage(pages[0]);
      setNotice('已下载 PNG');
      return;
    }
    for (const page of pages) downloadPage(page);
    setNotice(`已开始下载 ${pages.length} 张 PNG，如浏览器询问请允许下载多个文件`);
  };

  const handleCopy = async () => {
    if (!currentPage) return;
    try {
      await navigator.clipboard.write([new ClipboardItem({ 'image/png': currentPage.blob })]);
      setNotice(pageCount > 1 ? `第 ${pageIndex + 1} 页图片已复制，可以粘贴到聊天窗口` : '图片已复制，可以粘贴到聊天窗口');
    } catch {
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

  const secondaryButtonClass = 'rounded-lg border border-divider bg-paper px-3 py-2 text-xs font-medium text-secondary transition-colors hover:border-select-border hover:text-link disabled:cursor-not-allowed disabled:opacity-40';

  return (
    <Modal
      open={isOpen}
      onClose={onClose}
      onConfirm={isPostcard ? handleDownloadAll : handleDownloadCurrent}
      labelledBy="share-card-title"
      className="max-w-2xl"
    >
      <div className="flex shrink-0 items-start justify-between gap-4 border-b border-barline px-5 py-4 sm:px-6">
        <div>
          <h2 id="share-card-title" className="text-base font-semibold">
            {isPostcard ? PRACTICE_CARD_TITLE : '分享这张练习卡'}
          </h2>
          <p className="mt-1 text-xs leading-5 text-played">
            {isPostcard ? PRACTICE_CARD_DESCRIPTION : '本地生成，不会上传曲谱。'}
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

      <div className="min-h-[240px] flex-1 overflow-y-auto px-5 py-5 sm:px-6">
        {isPostcard && (
          <>
            <PracticeArtworkPicker selectedId={artworkId} onSelect={setArtworkId} />
            <fieldset className="mb-4 flex flex-wrap gap-2">
              <legend className="mb-2 text-sm font-medium">谱面标注</legend>
              {PRACTICE_ANNOTATION_OPTIONS.map(({ key, label }) => (
                <label key={key} className="flex min-h-[var(--ui-height-control)] cursor-pointer items-center gap-2 rounded-md border border-divider px-3 text-sm">
                  <input type="checkbox" className="h-4 w-4 accent-link" checked={annotations[key] ?? false}
                    disabled={pdfBusy || printBusy} onChange={event => handleAnnotationChange(key, event.currentTarget.checked)} />
                  {label}
                </label>
              ))}
            </fieldset>
          </>
        )}
        {!isPostcard && (
          <div className="mb-3 flex flex-wrap items-center gap-1.5" role="group" aria-label="分享卡尺寸">
            {SHARE_CARD_FORMATS.map(item => (
              <Tooltip key={item.id} content={`${item.label} · ${item.hint}`} placement="top">
                <Button variant="unstyled" size={null}
                  type="button"
                  onClick={() => setFormat(item.id)}
                  aria-pressed={format === item.id}
                  className={`rounded-lg border px-2.5 py-1.5 text-xs transition-colors ${
                    format === item.id
                      ? 'border-select-border bg-selection font-medium text-link'
                      : 'border-divider bg-paper text-secondary hover:border-divider hover:text-link'
                  }`}
                >
                  {item.label}
                  <span className="ml-1 hidden text-[11px] font-normal opacity-70 sm:inline">{item.hint}</span>
                </Button>
              </Tooltip>
            ))}
          </div>
        )}

        {status === 'generating' && (
          <div className="flex h-64 flex-col items-center justify-center gap-3 text-sm text-played">
            <span className="h-8 w-8 animate-spin rounded-full border-2 border-barline border-t-highlight" aria-hidden="true" />
            <p role="status">{isPostcard ? '正在生成练习卡…' : '正在生成分享卡…'}</p>
          </div>
        )}

        {status === 'error' && (
          <div className="flex h-64 flex-col items-center justify-center gap-3 text-center">
            <p className="text-sm text-error">{error ?? '生成失败，请重试'}</p>
            <Button variant="unstyled" size={null}
              type="button"
              onClick={handleRetry}
              className="rounded-lg border border-divider bg-selection px-3 py-2 text-xs font-medium text-link transition-colors hover:bg-selection"
            >
              重试
            </Button>
          </div>
        )}

        {status === 'ready' && currentPage && (
          <div className="flex flex-col items-center gap-3">
            <img
              src={currentPage.preview}
              alt={`《${displayTitle}》的${isPostcard ? '练习卡' : '曲谱分享卡'}预览${pageCount > 1 ? `，第 ${pageIndex + 1} 页` : ''}`}
              className="mx-auto max-h-[58vh] w-auto max-w-full rounded-lg border border-barline bg-paper shadow-sm"
            />
            {isPostcard && pageCount > 1 && (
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
      </div>

      <div className="shrink-0 border-t border-barline px-5 py-4 sm:px-6">
        {notice && <p role="status" className="mb-2 text-xs text-link">{notice}</p>}
        <div className="flex flex-wrap items-center justify-end gap-2">
          <Button variant="unstyled" size={null}
            type="button"
            onClick={onClose}
            className="rounded-lg border border-divider bg-paper px-3 py-2 text-xs font-medium text-secondary transition-colors hover:bg-canvas"
          >
            关闭
          </Button>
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
          {isPostcard && pageCount > 1 && (
            <Button variant="unstyled" size={null}
              type="button"
              onClick={handleDownloadCurrent}
              disabled={status !== 'ready'}
              className={secondaryButtonClass}
            >
              下载本页
            </Button>
          )}
          {isPostcard && (
            <Button variant="unstyled" size={null}
              type="button"
              onClick={() => { void handleDownloadPdf(); }}
              disabled={status !== 'ready' || pdfBusy}
              aria-busy={pdfBusy}
              className={secondaryButtonClass}
            >
              {pdfBusy ? PRACTICE_CARD_PDF_BUSY : PRACTICE_CARD_PDF_LABEL}
            </Button>
          )}
          {isPostcard && (
            <Button variant="unstyled" size={null}
              type="button"
              onClick={() => { void handlePrint(); }}
              disabled={status !== 'ready' || printBusy}
              aria-busy={printBusy}
              className={secondaryButtonClass}
            >
              {printBusy ? PRACTICE_CARD_PRINT_BUSY : PRACTICE_CARD_PRINT_LABEL}
            </Button>
          )}
          <Button variant="default" size={null}
            type="button"
            onClick={isPostcard ? handleDownloadAll : handleDownloadCurrent}
            disabled={status !== 'ready'}
            className="rounded-lg primary-action px-3 py-2 text-xs font-medium"
          >
            {isPostcard && pageCount > 1 ? `下载全部 ${pageCount} 张` : '下载原图'}
          </Button>
        </div>
      </div>
    </Modal>
  );
};
