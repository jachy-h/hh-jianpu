import React, { useEffect, useMemo, useRef, useState } from 'react';
import { parse } from '@hh-jianpu/core';
import ButtonTip from '../ui/ButtonTip';
import {
  saveScoreToLibrary,
  type LibraryCategorySummary,
  type SaveScoreToLibraryResult,
} from '../../services/scoreLibraryEditor';

const NEW_CATEGORY_VALUE = '__new__';

interface ScoreLibrarySaveModalProps {
  /** 曲谱标题，作为保存名称的默认值 */
  readonly title: string;
  /** 曲谱源文本 */
  readonly source: string;
  readonly categories: readonly LibraryCategorySummary[];
  readonly onClose: () => void;
  readonly onSaved: (result: SaveScoreToLibraryResult) => void;
}

/**
 * 本机开发环境的公共曲谱保存弹窗。
 * 只在列表页探测到 dev 接口后才会打开。
 */
export const ScoreLibrarySaveModal: React.FC<ScoreLibrarySaveModalProps> = ({
  title,
  source,
  categories,
  onClose,
  onSaved,
}) => {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const enabledCategories = useMemo(() => categories.filter(category => category.enabled), [categories]);
  const [name, setName] = useState(title);
  const [categoryId, setCategoryId] = useState(() => enabledCategories[0]?.id ?? NEW_CATEGORY_VALUE);
  const [newCategoryName, setNewCategoryName] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const savingRef = useRef(false);
  const isCreatingCategory = categoryId === NEW_CATEGORY_VALUE;

  useEffect(() => {
    const dialog = dialogRef.current;
    dialog?.showModal();
    return () => dialog?.close();
  }, []);

  const handleClose = () => {
    if (!savingRef.current) onClose();
  };

  const handleSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (savingRef.current) return;
    setError(null);

    const trimmedName = name.trim();
    if (!trimmedName) {
      setError('请填写曲谱名称。');
      return;
    }
    if (isCreatingCategory && !newCategoryName.trim()) {
      setError('请填写新分类名称。');
      return;
    }
    const parsed = parse(source);
    if (!parsed.score || parsed.errors.length > 0) {
      setError(`曲谱还有 ${parsed.errors.length} 处解析错误，请先在编辑器中修正后再保存。`);
      return;
    }

    savingRef.current = true;
    setIsSaving(true);
    try {
      const result = await saveScoreToLibrary({
        name: trimmedName,
        source,
        ...(isCreatingCategory
          ? { newCategory: { name: newCategoryName.trim() } }
          : { categoryId }),
      });
      onSaved(result);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : '保存到公共曲谱库失败，请重试。');
    } finally {
      savingRef.current = false;
      setIsSaving(false);
    }
  };

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby="score-library-save-title"
      aria-describedby="score-library-save-description"
      onCancel={(event) => {
        event.preventDefault();
        handleClose();
      }}
      className="w-[calc(100%_-_2rem)] max-w-lg rounded-2xl border border-barline bg-paper p-0 text-ink shadow-2xl backdrop:bg-black/40"
    >
      <form onSubmit={(event) => void handleSubmit(event)}>
        <div className="flex items-start justify-between gap-4 border-b border-barline px-6 py-5">
          <div>
            <h2 id="score-library-save-title" className="text-lg font-semibold">存入曲谱库</h2>
            <p id="score-library-save-description" className="mt-1 text-sm text-played">
              把这首曲谱复制到仓库的公共曲谱资源，适合快速整理新示例。
            </p>
          </div>
          <button
            type="button"
            onClick={handleClose}
            disabled={isSaving}
            aria-label="关闭存入曲谱库"
            className="rounded px-2 py-1 text-played hover:bg-stone-100 hover:text-ink disabled:opacity-40"
          >
            ✕
          </button>
        </div>

        <div className="space-y-4 p-6" aria-busy={isSaving}>
          <label className="block space-y-1.5">
            <span className="text-sm font-medium text-ink">曲谱名称</span>
            <input
              type="text"
              value={name}
              onChange={(event) => setName(event.target.value)}
              maxLength={120}
              autoFocus
              disabled={isSaving}
              className="w-full rounded-lg border border-gray-200 bg-white px-3 py-2 text-sm outline-none transition-colors focus:border-blue-400 focus:ring-2 focus:ring-blue-100 disabled:opacity-60"
            />
          </label>

          <label className="block space-y-1.5">
            <span className="text-sm font-medium text-ink">保存到分类</span>
            <select
              value={categoryId}
              onChange={(event) => setCategoryId(event.target.value)}
              disabled={isSaving}
              className="w-full rounded-lg border border-gray-200 bg-white px-3 py-2 text-sm outline-none transition-colors focus:border-blue-400 focus:ring-2 focus:ring-blue-100 disabled:opacity-60"
            >
              {enabledCategories.map(category => (
                <option key={category.id} value={category.id}>{category.name}</option>
              ))}
              <option value={NEW_CATEGORY_VALUE}>＋ 新建分类</option>
            </select>
          </label>

          {isCreatingCategory && (
            <label className="block space-y-1.5">
              <span className="text-sm font-medium text-ink">新分类名称</span>
              <input
                type="text"
                value={newCategoryName}
                onChange={(event) => setNewCategoryName(event.target.value)}
                maxLength={40}
                placeholder="例如：我的收藏"
                disabled={isSaving}
                className="w-full rounded-lg border border-gray-200 bg-white px-3 py-2 text-sm outline-none transition-colors focus:border-blue-400 focus:ring-2 focus:ring-blue-100 disabled:opacity-60"
              />
              <span className="block text-xs text-gray-400">新分类会自动启用并排在现有分类之后。</span>
            </label>
          )}

          <p className="rounded-lg bg-stone-50 px-3 py-2 text-xs leading-5 text-played">
            写入位置：<code className="text-[11px]">packages/score-library/resources/scores/</code>
            <br />
            仅在本机 <code className="text-[11px]">pnpm dev</code> 环境可用，保存后会自动刷新页面。
          </p>

          {error && <p role="alert" className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-error">{error}</p>}
        </div>

        <div className="flex justify-end gap-2 border-t border-barline px-6 py-4">
          <ButtonTip type="button" tipContent="关闭窗口" variant="ghost" disabled={isSaving} onClick={handleClose}>
            取消
          </ButtonTip>
          <ButtonTip type="submit" tipContent="复制到公共曲谱资源目录" variant="primary" disabled={isSaving}>
            {isSaving ? '保存中…' : '保存一份'}
          </ButtonTip>
        </div>
      </form>
    </dialog>
  );
};
