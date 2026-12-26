/**
 * 图片导入面板
 */

import { Button } from '../ui/shadcn';
import React, { useCallback, useEffect, useState, useRef } from 'react';
import { useStore } from '../../store/useStore';
import { ImagePreview } from './ImagePreview';
import { RecognitionResult } from './RecognitionResult';
import { RecognitionWaiting } from '../../features/recognition-lab/RecognitionWaiting';
import { clipboardImageFile } from './clipboardImage';
import { PromptCopyAction } from './PromptCopyAction';
import { validateImage } from '../../services/ocr';
import { mergeRecognizedLyrics } from '../../services/ocr/mergeLyrics';
import Modal from '../ui/Modal';

interface ImageImportModalProps {
  isOpen: boolean;
  onClose: () => void;
  /** 编辑页在弹窗未打开时粘贴的图片；挂载后直接显示预览。 */
  initialFile?: File | null;
  /** 应用识别结果后把原图交给编辑器，用于悬浮对照查看。 */
  onApplied?: (image: { url: string; name: string }) => void;
}

export const ImageImportModal: React.FC<ImageImportModalProps> = ({ isOpen, onClose, initialFile, onApplied }) => {
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [recognizedImage, setRecognizedImage] = useState<{ preview: Blob; name: string } | null>(null);
  const [dragActive, setDragActive] = useState(false);
  const [selectionError, setSelectionError] = useState<string | null>(null);
  const [editedSource, setEditedSource] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const requestRef = useRef(0);

  const { ocrStatus, ocrResult, ocrDraft, ocrError, ocrProgress, ocrImagePixels, recognizeImage, applyOCRResult, clearOCRState } =
    useStore();
  const result = ocrResult ?? ocrDraft;
  const source = editedSource ?? result?.source ?? '';
  const lyricsPreview = ocrResult && editedSource !== null ? mergeRecognizedLyrics(editedSource, ocrResult.source) : null;
  const busy = ocrStatus === 'preprocessing' || ocrStatus === 'recognizing' || ocrStatus === 'postprocessing';
  const waitingProgress = ocrStatus === 'postprocessing'
    ? { stage: 'assemble' as const, fraction: 1, label: '正在整理结果…' }
    : ocrProgress;

  // 重置状态
  const resetState = () => {
    requestRef.current += 1;
    setSelectedFile(null);
    setRecognizedImage(null);
    setSelectionError(null);
    setEditedSource(null);
    clearOCRState();
  };

  // 关闭面板
  const handleClose = () => {
    resetState();
    onClose();
  };

  // 选中图片：文件选择、拖拽和粘贴共用同一条校验路径
  const selectFile = useCallback((file: File) => {
    const error = validateImage(file);
    if (error) {
      setSelectionError(error.message);
      return;
    }
    setSelectionError(null);
    setSelectedFile(file);
    setRecognizedImage(null);
    setEditedSource(null);
    requestRef.current += 1;
    clearOCRState();
  }, [clearOCRState]);

  // 点击选择文件
  const handleFileInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      selectFile(file);
    }
    // 允许再次选择同一文件
    e.target.value = '';
  };

  // 拖拽处理
  const handleDrag = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (e.type === 'dragenter' || e.type === 'dragover') {
      setDragActive(true);
    } else if (e.type === 'dragleave') {
      setDragActive(false);
    }
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setDragActive(false);

    const file = e.dataTransfer.files?.[0];
    if (file) {
      selectFile(file);
    }
  };

  // 弹窗内直接粘贴图片：载入预览，由用户确认后再识别
  useEffect(() => {
    if (!isOpen) return;
    const handlePaste = (event: ClipboardEvent) => {
      const file = clipboardImageFile(event.clipboardData);
      if (!file) return;
      event.preventDefault();
      selectFile(file);
    };
    window.addEventListener('paste', handlePaste);
    return () => window.removeEventListener('paste', handlePaste);
  }, [isOpen, selectFile]);

  // 编辑页在弹窗关闭时粘贴的图片：挂载后直接作为待识别图片
  useEffect(() => {
    if (!isOpen || !initialFile) return;
    selectFile(initialFile);
  }, [isOpen, initialFile, selectFile]);

  useEffect(() => {
    if (!isOpen) return;
    return () => {
      requestRef.current += 1;
      clearOCRState();
    };
  }, [isOpen, clearOCRState]);

  // 开始识别
  const handleRecognize = async () => {
    if (!selectedFile || busy) return;
    const request = ++requestRef.current;
    setSelectionError(null);
    const image = await recognizeImage(selectedFile);
    if (request === requestRef.current) setRecognizedImage(image);
  };

  // 应用结果
  const handleApply = (mode: 'replace' | 'append') => {
    applyOCRResult(mode, source);
    const image = recognizedImage ?? (selectedFile ? { preview: selectedFile, name: selectedFile.name } : null);
    if (image && onApplied) {
      onApplied({ url: URL.createObjectURL(image.preview), name: image.name });
    }
    handleClose();
  };

  return (
    <Modal
      open={isOpen}
      onClose={handleClose}
      onConfirm={() => {
        if (ocrStatus !== 'idle' && ocrStatus !== 'error') return;
        void handleRecognize();
      }}
      labelledBy="image-import-title"
      className="max-w-2xl"
    >
        {/* 标题栏 */}
        <div className="shrink-0 border-b border-barline bg-paper px-6 py-4">
          <div className="flex items-center justify-between">
            <h2 id="image-import-title" className="text-xl font-semibold text-ink">📷 从图片识别简谱</h2>
            <Button variant="unstyled" size={null}
              onClick={handleClose}
              className="text-played hover:text-ink transition-colors"
              aria-label="关闭"
            >
              <svg className="w-6 h-6" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  strokeWidth={2}
                  d="M6 18L18 6M6 6l12 12"
                />
              </svg>
            </Button>
          </div>
        </div>

        {/* 内容区域 */}
        <div className="min-h-0 flex-1 overflow-y-auto px-6 py-6">
          {/* 未识别时：上传区域或等待层 */}
          {!result && ocrStatus !== 'done' && (
            busy ? (
              <RecognitionWaiting
                active
                phase={ocrStatus === 'preprocessing' ? 'loading' : 'recognize'}
                progress={waitingProgress}
                pixels={ocrImagePixels ?? 0}
                variant="inline"
              />
            ) : (
              <div className="space-y-4">
                {/* 拖拽上传区域 */}
                {!selectedFile && (
                  <div
                    onDragEnter={handleDrag}
                    onDragLeave={handleDrag}
                    onDragOver={handleDrag}
                    onDrop={handleDrop}
                    onClick={() => fileInputRef.current?.click()}
                    className={`border-2 border-dashed rounded-lg p-12 text-center cursor-pointer transition-colors ${
                      dragActive
                        ? 'border-highlight bg-selection'
                        : 'border-barline hover:border-highlight hover:bg-canvas'
                    }`}
                  >
                    <div className="space-y-3">
                      <div className="text-6xl">📷</div>
                      <div>
                        <p className="text-lg font-medium text-ink">
                          拖拽图片到此处、点击选择文件，或直接粘贴图片
                        </p>
                        <p className="text-sm text-played mt-2">
                          支持 JPG、PNG、WebP 格式，最大 10MB
                        </p>
                      </div>
                    </div>
                    <input
                      ref={fileInputRef}
                      type="file"
                      accept="image/jpeg,image/jpg,image/png,image/webp"
                      onChange={handleFileInputChange}
                      className="hidden"
                    />
                  </div>
                )}

                {/* 图片预览 */}
                {selectedFile && (
                  <ImagePreview
                    file={selectedFile}
                    onRemove={() => {
                      setSelectedFile(null);
                      clearOCRState();
                    }}
                  />
                )}

                {/* 错误提示 */}
                {(selectionError || ocrError) && (
                  <div className="bg-error-soft border border-error-mark rounded-md p-4">
                    <p className="text-sm font-medium text-error">❌ {selectionError ?? ocrError?.message}</p>
                  </div>
                )}
              </div>
            )
          )}

          {/* 已识别：显示结果 */}
          {result && (
            <>
              <RecognitionResult
                result={result}
                source={source}
                preliminary={!ocrResult}
                busy={busy}
                candidate={editedSource !== null && ocrResult ? lyricsPreview ?? ocrResult.source : null}
                mergedLyrics={lyricsPreview !== null}
                onChange={setEditedSource}
                onApply={handleApply}
                onCancel={handleClose}
              />
              {busy && <RecognitionWaiting active phase="recognize" progress={waitingProgress}
                pixels={ocrImagePixels ?? 0} variant="inline" />}
              {ocrError && (
                <div role="status" className="mt-3 flex items-center gap-2 text-sm text-error">
                  <span>{ocrError.message}，可继续使用旋律草稿。</span>
                  <Button variant="unstyled" type="button" onClick={handleRecognize} className="underline">重试</Button>
                </div>
              )}
            </>
          )}
        </div>

        {/* 底部操作栏（仅在未识别时显示） */}
        {!result && ocrStatus !== 'done' && (
          <div className="flex shrink-0 items-center justify-between gap-3 border-t border-barline bg-paper px-6 py-4">
            <PromptCopyAction />
            <div className="flex items-center gap-3">
              <Button variant="unstyled" size={null}
                onClick={handleClose}
                className="px-4 py-2 border border-barline text-ink rounded-md hover:bg-canvas transition-colors"
              >
                取消
              </Button>
              <Button variant="default" size={null}
                onClick={handleRecognize}
                disabled={
                  !selectedFile ||
                  ocrStatus === 'preprocessing' ||
                  ocrStatus === 'recognizing' ||
                  ocrStatus === 'postprocessing'
                }
                className="px-4 py-2 primary-action rounded-md"
              >
                开始识别
              </Button>
            </div>
          </div>
        )}
    </Modal>
  );
};
