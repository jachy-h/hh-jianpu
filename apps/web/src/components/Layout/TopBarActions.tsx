import React from 'react';
import FeedbackWidget from '../Feedback/FeedbackWidget';
import PromptCopyButton from '../Prompt/PromptCopyButton';
import MyRecordingsButton from '../MyRecordings/MyRecordingsButton';

interface TopBarActionsProps {
  /** 页面自己的动作，例如编辑器里的分享。 */
  readonly actions?: React.ReactNode;
}

/**
 * 顶栏右侧统一动作组。
 * 页面动作、我的录音、AI Prompt、帮助与反馈共享同一个胶囊底和按钮规格；
 * 窄屏自动只显示图标，「复制 Prompt」在移动端隐藏。
 */
const TopBarActions: React.FC<TopBarActionsProps> = ({ actions }) => (
  <div className="flex items-center gap-0.5 rounded-full border border-barline/70 bg-stone-100/60 p-0.5 shadow-[inset_0_1px_0_rgba(255,255,255,0.65)]">
    {actions}
    <MyRecordingsButton />
    <PromptCopyButton />
    <FeedbackWidget />
  </div>
);

export default TopBarActions;
