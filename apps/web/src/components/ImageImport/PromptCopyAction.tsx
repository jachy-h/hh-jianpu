/**
 * 识图弹窗左下角的「复制 AI 提示词」动作。
 * 复制静态 Prompt，用户可把提示词和简谱图片一起发给在线 AI 生成源码。
 */

import React from 'react';
import ButtonTip from '../ui/ButtonTip';
import { usePromptCopy, type PromptCopyState } from '../Prompt/usePromptCopy';

const LABELS: Record<PromptCopyState, string> = {
  idle: '复制 AI 提示词',
  loading: '复制中…',
  copied: '已复制',
  error: '复制失败',
};

const TIPS: Record<PromptCopyState, string> = {
  idle: '复制提示词，和简谱图片一起发给在线 AI，也能生成简谱源码',
  loading: '正在读取提示词…',
  copied: '已复制，粘贴给 AI 并附上简谱图片即可',
  error: '复制失败，请检查网络或浏览器剪贴板权限后重试',
};

export const PromptCopyAction: React.FC = () => {
  const { copyState, copy } = usePromptCopy();

  return (
    <ButtonTip
      type="button"
      tipContent={TIPS[copyState]}
      position="top"
      variant="ghost"
      size="sm"
      onClick={() => void copy()}
      disabled={copyState === 'loading'}
      aria-label={`复制 AI 识谱提示词：${LABELS[copyState]}`}
      className="inline-flex items-center gap-1.5"
    >
      <svg
        aria-hidden="true"
        className="h-3.5 w-3.5 shrink-0"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <rect x="9" y="9" width="11" height="11" rx="2" />
        <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1" />
      </svg>
      <span className="max-sm:hidden">{LABELS[copyState]}</span>
      <span className="rounded bg-warning-soft px-1 py-px text-[9px] font-semibold leading-none tracking-wide text-warning max-sm:hidden">
        BETA
      </span>
    </ButtonTip>
  );
};
