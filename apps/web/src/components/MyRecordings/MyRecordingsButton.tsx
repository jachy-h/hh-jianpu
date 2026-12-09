import React, { useState } from 'react';
import TopBarActionButton from '../Layout/TopBarActionButton';
import MyRecordingsModal from './MyRecordingsModal';

/** 顶栏「我的录音」入口：打开跨曲谱的录音聚合弹窗。 */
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
        label="我的录音"
        shortLabel="录音"
        tip="查看所有曲谱的练习录音"
        active={open}
        onClick={() => setOpen(true)}
      />
      <MyRecordingsModal open={open} onClose={() => setOpen(false)} />
    </>
  );
};

export default MyRecordingsButton;
