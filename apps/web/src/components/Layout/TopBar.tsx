import React from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { APP_VERSION } from '../../config';
import FeedbackWidget from '../Feedback/FeedbackWidget';
import PromptCopyButton from '../Prompt/PromptCopyButton';

interface TopBarProps {
  /** 右侧操作区内容 */
  actions?: React.ReactNode;
  /** 是否显示返回按钮 */
  backTo?: string;
  backLabel?: string;
  /** 居中/左侧副标题 */
  subtitle?: React.ReactNode;
}

/**
 * 各页面共用的顶部导航栏骨架
 * - 左侧：Logo（/）+ 可选返回按钮
 * - 中间：可选副标题
 * - 右侧：actions slot
 */
const TopBar: React.FC<TopBarProps> = ({ actions, backTo, backLabel = '返回', subtitle }) => {
  const navigate = useNavigate();

  return (
    <header className="relative z-30 flex flex-shrink-0 flex-wrap items-center justify-between gap-x-2 gap-y-1 border-b border-barline bg-white/80 px-3 pb-2 pt-[calc(0.5rem+env(safe-area-inset-top))] backdrop-blur sm:px-4">
      {/* 左侧 */}
      <div className="flex min-w-0 flex-1 items-center gap-2">
        {backTo ? (
          <button
            onClick={() => navigate(backTo)}
            className="mr-1 flex shrink-0 items-center gap-1 text-sm text-blue-600 transition-colors hover:text-blue-800"
          >
            <svg className="h-4 w-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 19l-7-7 7-7" />
            </svg>
            <span className="hidden sm:inline">{backLabel}</span>
          </button>
        ) : null}

        <Link
          to="/"
          aria-label="哈哈简谱首页"
          className="flex shrink-0 items-center gap-1 text-lg font-semibold tracking-tight text-ink transition-opacity hover:opacity-80"
        >
          <span aria-hidden="true">🎵</span>
          <span className="hidden sm:inline">hh-jianpu</span>
        </Link>
        <span className="hidden shrink-0 text-[11px] text-gray-400 sm:inline" aria-label={`版本 ${APP_VERSION}`}>
          {APP_VERSION}
        </span>

        {subtitle && (
          <div className="hidden min-w-0 flex-1 overflow-hidden text-sm sm:block">
            {subtitle}
          </div>
        )}
      </div>

      {/* 右侧 */}
      <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
        {actions}
        <PromptCopyButton />
        <FeedbackWidget />
      </div>

      {/* 移动端：副标题/保存状态另起一行，避免挤压 Logo 与操作按钮。 */}
      {subtitle && (
        <div className="w-full min-w-0 overflow-hidden text-xs sm:hidden">
          {subtitle}
        </div>
      )}
    </header>
  );
};

export default TopBar;
