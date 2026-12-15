import React from 'react';
import TopBarActionButton from '../Layout/TopBarActionButton';
import { usePromptCopy, type PromptCopyState } from './usePromptCopy';

const BUTTON_LABELS: Record<PromptCopyState, string> = {
  idle: '复制 Prompt',
  loading: '复制中…',
  copied: '已复制',
  error: '复制失败',
};

const TIPS: Record<PromptCopyState, string> = {
  idle: '复制 AI 识谱 Prompt，与简谱截图一起发给 AI 即可生成源码',
  loading: '正在读取 Prompt…',
  copied: '已复制，粘贴给 AI 并附上简谱截图即可',
  error: '复制失败，请检查网络或浏览器剪贴板权限后重试',
};

/**
 * 顶栏「复制 Prompt（BETA）」按钮
 * 首次点击时读取静态 Prompt，之后复用内存缓存；复制结果短暂显示在按钮上。
 */
const PromptCopyButton: React.FC = () => {
  const { copyState, copy } = usePromptCopy();

  return (
    <TopBarActionButton
      icon={(
        <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
          <rect x="9" y="9" width="11" height="11" rx="2" />
          <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1" />
        </svg>
      )}
      label={BUTTON_LABELS[copyState]}
      tip={TIPS[copyState]}
      onClick={() => void copy()}
      ariaLabel={`复制 AI 识谱 Prompt（Beta）：${BUTTON_LABELS[copyState]}`}
      className="max-sm:hidden"
      badge={(
        <span className="rounded bg-warning-soft px-1 py-px text-[9px] font-semibold leading-none tracking-wide text-warning">
          BETA
        </span>
      )}
    />
  );
};

export default PromptCopyButton;
