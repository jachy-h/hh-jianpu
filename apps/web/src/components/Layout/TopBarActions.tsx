import { Ellipsis } from 'lucide-react';
import React from 'react';
import FeedbackWidget from '../Feedback/FeedbackWidget';
import MyRecordingsButton from '../MyRecordings/MyRecordingsButton';
import LabsButton from './LabsButton';

interface TopBarActionsProps {
  /** 页面自己的动作，例如编辑器里的分享。 */
  readonly compact?: boolean;
  readonly actions?: React.ReactNode;
}

/**
 * 顶栏右侧统一动作组。
 * 页面动作、实验室、我的练习、帮助与反馈共享同一个胶囊底和按钮规格。
 */
const TopBarActions: React.FC<TopBarActionsProps> = ({ actions, compact }) => (
  <div className="flex items-center gap-0.5 rounded-full border border-divider/70 bg-canvas/70 p-0.5 shadow-[inset_0_1px_0_rgba(255,251,242,0.7)]">
    {actions}
    {compact ? (
      <details className="relative" onKeyDown={event => {
        if (event.key === 'Escape') {
          event.currentTarget.open = false;
          event.currentTarget.querySelector('summary')?.focus();
        }
      }} onBlur={event => {
        if (!event.currentTarget.contains(event.relatedTarget)) event.currentTarget.open = false;
      }}>
        <summary aria-label="更多操作" className="grid h-8 w-9 cursor-pointer list-none place-items-center rounded-full text-secondary hover:bg-selection">
          <Ellipsis size={19} />
        </summary>
        <div className="absolute right-0 top-full z-50 mt-2 flex items-center gap-1 rounded-xl border border-divider bg-paper p-2 shadow-lg">
          <LabsButton />
          <MyRecordingsButton />
          <FeedbackWidget />
        </div>
      </details>
    ) : <>
      <LabsButton />
      <MyRecordingsButton />
      <FeedbackWidget />
    </>}
  </div>
);

export default TopBarActions;
