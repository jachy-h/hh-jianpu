import React, { useState } from 'react';
import TopBarActionButton from '../Layout/TopBarActionButton';
import MyRecordingsModal from './MyRecordingsModal';
import { PRACTICE_HISTORY_COPY } from '../../practiceHistoryConfig';
import { trackProductFeature } from '../../services/productAnalytics';

/** 顶栏「我的练习」入口：打开跨曲谱的练习统计与练习记录弹窗。 */
const MyRecordingsButton: React.FC = () => {
  const [open, setOpen] = useState(false);

  return (
    <>
      <TopBarActionButton
        icon={(
          <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round">
            <rect x="9" y="3" width="6" height="11" rx="3" />
            <path d="M5 11a7 7 0 0 0 14 0" />
            <path d="M12 18v3" />
          </svg>
        )}
        label="我的练习"
        shortLabel="练习"
        tip={PRACTICE_HISTORY_COPY.buttonTip}
        active={open}
        onClick={() => { trackProductFeature('practice_history'); setOpen(true); }}
      />
      <MyRecordingsModal open={open} onClose={() => setOpen(false)} />
    </>
  );
};

export default MyRecordingsButton;
