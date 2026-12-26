import React from 'react';
import { useLocation } from 'react-router-dom';
import {
  LABS_BETA_LABEL,
  LABS_ENTRY_LABEL,
  LABS_ENTRY_TIP,
} from '../../features/labs/config';
import TopBarActionButton from './TopBarActionButton';

/**
 * 顶栏「实验室」入口。
 * 只在 `sm` 以上渲染：手机端不占位、不挤压标题。
 */
const LabsButton: React.FC = () => {
  const { pathname } = useLocation();
  /** 兼容历史遗留的 /lab/* 跳转路径。 */
  const active = pathname === '/labs'
    || pathname.startsWith('/labs/')
    || pathname === '/lab'
    || pathname.startsWith('/lab/');

  return (
    <TopBarActionButton
      icon={(
        <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
          <path d="M10 2v7.31" />
          <path d="M14 9.3V1.99" />
          <path d="M8.5 2h7" />
          <path d="M14 9.3a6.5 6.5 0 1 1-4 0" />
          <path d="M5.52 16h12.96" />
        </svg>
      )}
      label={LABS_ENTRY_LABEL}
      shortLabel="Labs"
      tip={LABS_ENTRY_TIP}
      ariaLabel={`${LABS_ENTRY_LABEL}（Beta）：${LABS_ENTRY_TIP}`}
      href="/labs"
      active={active}
      className="hidden sm:inline-flex"
      badge={(
        <span className="rounded bg-warning-soft px-1 py-px text-[9px] font-semibold leading-none tracking-wide text-warning">
          {LABS_BETA_LABEL}
        </span>
      )}
    />
  );
};

export default LabsButton;
