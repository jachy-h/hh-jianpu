import React from 'react';
import FeedbackWidget from '../Feedback/FeedbackWidget';
import MyRecordingsButton from '../MyRecordings/MyRecordingsButton';
import LabsButton from './LabsButton';

interface TopBarActionsProps {
  /** 页面自己的动作，例如编辑器里的分享。 */
  readonly actions?: React.ReactNode;
}

/**
 * 顶栏右侧统一动作组。
 * 页面动作、实验室、我的录音、帮助与反馈共享同一个胶囊底和按钮规格。
 */
const TopBarActions: React.FC<TopBarActionsProps> = ({ actions }) => (
  <div className="flex items-center gap-0.5 rounded-full border border-barline/70 bg-stone-100/60 p-0.5 shadow-[inset_0_1px_0_rgba(255,255,255,0.65)]">
    {actions}
    <LabsButton />
    <MyRecordingsButton />
    <FeedbackWidget />
  </div>
);

export default TopBarActions;
