import React from 'react';
import TopBarActionButton from '../Layout/TopBarActionButton';

interface ShareCardButtonProps {
  readonly onClick: () => void;
  readonly disabled?: boolean;
  readonly disabledReason?: string;
}

/** 编辑器顶栏的分享入口；是否可用由父组件根据解析状态决定。 */
export const ShareCardButton: React.FC<ShareCardButtonProps> = ({ onClick, disabled = false, disabledReason }) => (
  <TopBarActionButton
    icon={(
      <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
        <circle cx="18" cy="5" r="3" />
        <circle cx="6" cy="12" r="3" />
        <circle cx="18" cy="19" r="3" />
        <path d="m8.6 10.5 6.8-4" />
        <path d="m8.6 13.5 6.8 4" />
      </svg>
    )}
    label="分享"
    tip={disabled ? disabledReason ?? '当前曲谱无法分享' : '生成一张可分享的练习卡'}
    onClick={onClick}
    disabled={disabled}
    ariaLabel="分享曲谱"
  />
);
