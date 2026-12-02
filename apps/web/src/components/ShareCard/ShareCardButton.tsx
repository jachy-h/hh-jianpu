import React from 'react';
import ButtonTip from '../ui/ButtonTip';

interface ShareCardButtonProps {
  readonly onClick: () => void;
  readonly disabled?: boolean;
  readonly disabledReason?: string;
}

/** 编辑器顶栏的分享入口；是否可用由父组件根据解析状态决定。 */
export const ShareCardButton: React.FC<ShareCardButtonProps> = ({ onClick, disabled = false, disabledReason }) => (
  <ButtonTip
    tipContent={disabled ? disabledReason ?? '当前曲谱无法分享' : '生成一张可分享的练习卡'}
    position="bottom"
    onClick={onClick}
    disabled={disabled}
    variant="nude"
    aria-label="分享曲谱"
    title={disabled ? disabledReason ?? '当前曲谱无法分享' : '生成一张可分享的练习卡'}
    className="flex shrink-0 items-center gap-1 rounded-full border border-barline bg-white px-2.5 py-1 text-xs text-stone-600 shadow-sm transition-colors hover:border-blue-300 hover:bg-blue-50 hover:text-blue-700 disabled:cursor-not-allowed disabled:opacity-50"
  >
    <svg aria-hidden="true" className="h-3.5 w-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <circle cx="18" cy="5" r="3" />
      <circle cx="6" cy="12" r="3" />
      <circle cx="18" cy="19" r="3" />
      <path d="m8.6 10.5 6.8-4" />
      <path d="m8.6 13.5 6.8 4" />
    </svg>
    <span className="hidden sm:inline">分享</span>
  </ButtonTip>
);
