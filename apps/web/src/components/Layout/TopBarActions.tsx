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
 * 页面动作、实验室、我的练习、帮助与反馈共享同一个胶囊底和按钮规格。
 */
const TopBarActions: React.FC<TopBarActionsProps> = ({ actions }) => (
  <div className="topbar-actions flex items-center gap-0.5 rounded-full border border-divider/70 bg-canvas/70 p-0.5 shadow-[inset_0_1px_0_rgba(255,251,242,0.7)]">
    {actions}
    <LabsButton />
    <MyRecordingsButton />
    <FeedbackWidget />
  </div>
);

export default TopBarActions;
