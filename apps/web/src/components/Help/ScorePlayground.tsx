import { Button } from '../ui/shadcn';
import React, { useDeferredValue, useMemo, useState } from 'react';
import { parse, type ParseError } from '@hh-jianpu/core';
import Editor from '../Editor/Editor';
import ScoreView from '../ScoreView/ScoreView';

const NO_ERRORS: ParseError[] = [];

export interface ScorePlaygroundPreset {
  readonly id: string;
  readonly label: string;
  readonly source: string;
}

interface ScorePlaygroundProps {
  readonly presets: readonly ScorePlaygroundPreset[];
  readonly defaultPresetId: string;
}

/**
 * 帮助页里的临时试写区：左侧改源码，右侧实时预览。
 * 修改只保存在当前页面状态，不落库、不自动保存。
 */
const ScorePlayground: React.FC<ScorePlaygroundProps> = ({ presets, defaultPresetId }) => {
  const fallbackPreset = presets[0];
  const initialPreset = presets.find(preset => preset.id === defaultPresetId) ?? fallbackPreset;
  const [activeId, setActiveId] = useState(initialPreset.id);
  const [drafts, setDrafts] = useState<Record<string, string>>(() =>
    Object.fromEntries(presets.map(preset => [preset.id, preset.source]))
  );

  const preset = presets.find(item => item.id === activeId) ?? initialPreset;
  const source = drafts[preset.id] ?? preset.source;
  const isModified = source !== preset.source;

  // 输入时先保持上一次预览，避免每敲一个键就重排整张谱。
  const deferredSource = useDeferredValue(source);
  const parsed = useMemo(() => parse(deferredSource), [deferredSource]);
  const isPreviewPending = deferredSource !== source;

  const handleChange = (value: string) => {
    setDrafts(previous => ({ ...previous, [preset.id]: value }));
  };

  const handleReset = () => {
    setDrafts(previous => ({ ...previous, [preset.id]: preset.source }));
  };

  return (
    <div className="my-4 overflow-hidden rounded-xl border border-divider bg-score-paper">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-divider bg-control px-3 py-2.5">
        <div className="flex flex-wrap items-center gap-1" role="group" aria-label="选择试写示例">
          {presets.map(item => (
            <Button variant="unstyled" size={null}
              key={item.id}
              type="button"
              onClick={() => setActiveId(item.id)}
              aria-pressed={item.id === activeId}
              className={`min-h-9 max-md:min-h-10 rounded-full px-3 py-1.5 text-sm font-medium transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-focus ${
                item.id === activeId
                  ? 'bg-selection text-link'
                  : 'text-secondary hover:bg-score-paper hover:text-ink'
              }`}
            >
              {item.label}
            </Button>
          ))}
        </div>
        <div className="flex items-center gap-2 text-xs text-secondary">
          <span aria-live="polite">
            {isPreviewPending
              ? '预览更新中…'
              : parsed.errors.length > 0
                ? `${parsed.errors.length} 处需要检查`
                : '预览已同步'}
          </span>
          {isModified && (
            <Button variant="unstyled" size={null}
              type="button"
              onClick={handleReset}
              className="rounded-md border border-divider bg-score-paper px-2 py-1 font-medium text-secondary hover:bg-control focus-visible:outline focus-visible:outline-2 focus-visible:outline-focus"
            >
              恢复示例
            </Button>
          )}
        </div>
      </div>

      <div className="grid md:grid-cols-2">
        <div className="h-80 min-h-0 border-b border-divider md:h-[22rem] md:border-b-0 md:border-r">
          <Editor
            value={source}
            onChange={handleChange}
            parseErrors={isPreviewPending ? NO_ERRORS : parsed.errors}
          />
        </div>
        <div className="flex h-80 min-h-0 flex-col bg-score-paper md:h-[22rem]">
          <div className="flex shrink-0 items-center justify-between border-b border-divider px-3 py-2 text-xs text-secondary">
            <span>曲谱预览</span>
            <span className="hidden sm:inline">改数字，谱面会跟着变</span>
          </div>
          <div className="min-h-0 flex-1 overflow-hidden px-2 py-2">
            {parsed.score ? (
              <ScoreView
                score={parsed.score}
                currentNoteIndex={-1}
                noteFontSize={20}
                compactHeader
                respectSourceLineBreaks
              />
            ) : (
              <div className="flex h-full items-center justify-center px-4 text-center text-sm leading-6 text-secondary">
                暂时没有可预览的谱面。{parsed.errors[0]?.message ?? '试着写一个数字音符。'}
              </div>
            )}
          </div>
        </div>
      </div>

      <p className="border-t border-divider bg-control px-3 py-2 text-xs leading-5 text-secondary">
        这里的修改只在当前页面生效，不会保存。想留下改好的版本，用编辑器工具栏的复制按钮带走源码。
      </p>
    </div>
  );
};

export default ScorePlayground;
