import React, { useCallback, useEffect, useRef, useState } from 'react';
import type { Score } from '@hh-jianpu/core';
import { createShareCardBlob } from '@hh-jianpu/score-view';
import type { ShareCardFormat } from '@hh-jianpu/score-view';
import { SHARE_CARD_BRAND, SHARE_CARD_FORMATS, SHARE_CARD_SITE_URL, SHARE_CARD_TAGLINE, shareCardFileName } from './share-card-utils';

type ShareCardStatus = 'generating' | 'ready' | 'error';

interface ShareCardModalProps {
  readonly isOpen: boolean;
  readonly onClose: () => void;
  readonly score: Score;
}

/** 分享卡预览；图片全部在本地生成，不上传曲谱。 */
export const ShareCardModal: React.FC<ShareCardModalProps> = ({ isOpen, onClose, score }) => {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const generationRef = useRef(0);
  const isOpenRef = useRef(isOpen);
  const [status, setStatus] = useState<ShareCardStatus>('generating');
  const [format, setFormat] = useState<ShareCardFormat>('portrait');
  const [preview, setPreview] = useState<string | null>(null);
  const [blob, setBlob] = useState<Blob | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState('');
  const fileName = shareCardFileName(score.metadata.title ?? '', format);

  const generate = useCallback(async (generation: number) => {
    setStatus('generating');
    setError(null);
    setNotice('');
    try {
      const next = await createShareCardBlob(score, {
        brand: SHARE_CARD_BRAND,
        tagline: SHARE_CARD_TAGLINE,
        siteUrl: SHARE_CARD_SITE_URL,
        qrUrl: `${import.meta.env.BASE_URL}share-card-qr.png`,
        format,
      });
      if (generation !== generationRef.current || !isOpenRef.current) return;
      setBlob(next);
      setPreview(URL.createObjectURL(next));
      setStatus('ready');
    } catch (cause) {
      if (generation !== generationRef.current || !isOpenRef.current) return;
      setStatus('error');
      setError(cause instanceof Error ? cause.message : '生成失败，请重试');
    }
  }, [format, score]);

  useEffect(() => {
    isOpenRef.current = isOpen;
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) return;
    const generation = ++generationRef.current;
    setPreview(null);
    setBlob(null);
    setNotice('');
    void generate(generation);
  }, [isOpen, generate]);

  // 预览地址变化或弹窗关闭时回收，避免 blob URL 泄漏。
  useEffect(() => () => {
    if (preview) URL.revokeObjectURL(preview);
  }, [preview]);

  useEffect(() => {
    if (!isOpen) {
      setPreview(null);
      setBlob(null);
    }
  }, [isOpen]);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!isOpen || !dialog) return;
    if (!dialog.open) dialog.showModal();
    return () => { if (dialog.open) dialog.close(); };
  }, [isOpen]);

  if (!isOpen) return null;

  const canCopy = typeof navigator !== 'undefined'
    && typeof navigator.clipboard !== 'undefined'
    && typeof navigator.clipboard.write === 'function'
    && typeof ClipboardItem !== 'undefined';
  const canNativeShare = typeof navigator !== 'undefined'
    && typeof File !== 'undefined'
    && typeof navigator.share === 'function'
    && typeof navigator.canShare === 'function';

  const handleDownload = () => {
    if (!preview) return;
    const anchor = document.createElement('a');
    anchor.href = preview;
    anchor.download = fileName;
    document.body.append(anchor);
    anchor.click();
    anchor.remove();
    setNotice('已下载 PNG');
  };

  const handleCopy = async () => {
    if (!blob) return;
    try {
      await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]);
      setNotice('图片已复制，可以粘贴到聊天窗口');
    } catch {
      setNotice('当前浏览器不支持复制图片，请下载后发送');
    }
  };

  const handleNativeShare = async () => {
    if (!blob) return;
    const file = new File([blob], fileName, { type: 'image/png' });
    let supported = false;
    try {
      supported = navigator.canShare({ files: [file] });
    } catch {
      supported = false;
    }
    if (!supported) {
      setNotice('当前浏览器不支持直接分享，请下载图片');
      return;
    }
    try {
      await navigator.share({ files: [file], title: `哈哈简谱｜${score.metadata.title || '未命名曲谱'}` });
    } catch (cause) {
      if ((cause as Error).name !== 'AbortError') setNotice('分享未完成，请重试或下载图片');
    }
  };

  const handleRetry = () => {
    const generation = ++generationRef.current;
    void generate(generation);
  };

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby="share-card-title"
      onCancel={event => { event.preventDefault(); onClose(); }}
      onClick={event => { if (event.target === dialogRef.current) onClose(); }}
      className="max-h-[92vh] w-[calc(100%-2rem)] max-w-2xl flex-col overflow-hidden rounded-2xl border border-barline bg-paper p-0 text-ink shadow-2xl backdrop:bg-black/40 open:flex"
    >
      <div className="flex items-start justify-between gap-4 border-b border-barline px-5 py-4 sm:px-6">
        <div>
          <h2 id="share-card-title" className="text-base font-semibold">分享这张练习卡</h2>
          <p className="mt-1 text-xs leading-5 text-played">本地生成，不会上传曲谱。</p>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="关闭分享卡"
          className="rounded-md p-1 text-played transition-colors hover:bg-stone-100 hover:text-ink"
        >
          <svg aria-hidden="true" className="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
            <path d="M6 6l12 12M18 6L6 18" strokeLinecap="round" />
          </svg>
        </button>
      </div>

      <div className="min-h-[240px] flex-1 overflow-y-auto px-5 py-5 sm:px-6">
        <div className="mb-3 flex flex-wrap items-center gap-1.5" role="group" aria-label="分享卡尺寸">
          {SHARE_CARD_FORMATS.map(item => (
            <button
              key={item.id}
              type="button"
              onClick={() => setFormat(item.id)}
              aria-pressed={format === item.id}
              title={`${item.label} · ${item.hint}`}
              className={`rounded-lg border px-2.5 py-1.5 text-xs transition-colors ${
                format === item.id
                  ? 'border-blue-300 bg-blue-50 font-medium text-blue-700'
                  : 'border-gray-200 bg-white text-gray-500 hover:border-blue-200 hover:text-blue-600'
              }`}
            >
              {item.label}
              <span className="ml-1 hidden text-[11px] font-normal opacity-70 sm:inline">{item.hint}</span>
            </button>
          ))}
        </div>

        {status === 'generating' && (
          <div className="flex h-64 flex-col items-center justify-center gap-3 text-sm text-played">
            <span className="h-8 w-8 animate-spin rounded-full border-2 border-barline border-t-highlight" aria-hidden="true" />
            <p role="status">正在生成分享卡…</p>
          </div>
        )}

        {status === 'error' && (
          <div className="flex h-64 flex-col items-center justify-center gap-3 text-center">
            <p className="text-sm text-error">{error ?? '生成失败，请重试'}</p>
            <button
              type="button"
              onClick={handleRetry}
              className="rounded-lg border border-blue-200 bg-blue-50 px-3 py-2 text-xs font-medium text-blue-700 transition-colors hover:bg-blue-100"
            >
              重试
            </button>
          </div>
        )}

        {status === 'ready' && preview && (
          <img
            src={preview}
            alt={`《${score.metadata.title || '未命名曲谱'}》的曲谱分享卡预览`}
            className="mx-auto max-h-[58vh] w-auto max-w-full rounded-lg border border-barline bg-white shadow-sm"
          />
        )}
      </div>

      <div className="border-t border-barline px-5 py-4 sm:px-6">
        {notice && <p role="status" className="mb-2 text-xs text-blue-700">{notice}</p>}
        <div className="flex flex-wrap items-center justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg border border-gray-200 bg-white px-3 py-2 text-xs font-medium text-gray-600 transition-colors hover:bg-gray-50"
          >
            关闭
          </button>
          {canCopy && (
            <button
              type="button"
              onClick={() => { void handleCopy(); }}
              disabled={status !== 'ready'}
              className="rounded-lg border border-gray-200 bg-white px-3 py-2 text-xs font-medium text-gray-600 transition-colors hover:border-blue-300 hover:text-blue-600 disabled:cursor-not-allowed disabled:opacity-40"
            >
              复制图片
            </button>
          )}
          {canNativeShare && (
            <button
              type="button"
              onClick={() => { void handleNativeShare(); }}
              disabled={status !== 'ready'}
              className="rounded-lg border border-gray-200 bg-white px-3 py-2 text-xs font-medium text-gray-600 transition-colors hover:border-blue-300 hover:text-blue-600 disabled:cursor-not-allowed disabled:opacity-40"
            >
              系统分享
            </button>
          )}
          <button
            type="button"
            onClick={handleDownload}
            disabled={status !== 'ready'}
            className="rounded-lg bg-blue-600 px-3 py-2 text-xs font-medium text-white transition-colors hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-40"
          >
            下载图片
          </button>
        </div>
      </div>
    </dialog>
  );
};
