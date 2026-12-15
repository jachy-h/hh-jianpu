import React from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { APP_VERSION } from '../../config';
import { useStore } from '../../store/useStore';
import TopBarActions from './TopBarActions';
import Tooltip from '../ui/Tooltip';

interface TopBarProps {
  /** 右侧操作区内容 */
  actions?: React.ReactNode;
  /** 是否显示返回按钮 */
  backTo?: string;
  /** 自定义返回行为；优先于 backTo，用于移动端在同一路由内切换状态。 */
  onBack?: () => void;
  backLabel?: string;
  /** 居中/左侧副标题 */
  subtitle?: React.ReactNode;
  /** 演奏态等场景下淡出顶栏，保留高度避免谱面重排。 */
  hidden?: boolean;
  /** 暖纸主题：主编辑页使用暖白底与暖灰分隔线。 */
  warm?: boolean;
}

/**
 * 各页面共用的顶部导航栏骨架
 * - 左侧：Logo（/）+ 可选返回按钮
 * - 中间：可选副标题
 * - 右侧：actions slot
 */
const TopBar: React.FC<TopBarProps> = ({ actions, backTo, onBack, backLabel = '返回', subtitle, hidden = false, warm = false }) => {
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const petHidden = useStore((state) => state.pagePetHidden);
  const setPagePetHidden = useStore((state) => state.setPagePetHidden);
  const showPetDen = petHidden && pathname === '/';

  /** 小黑猫只住在列表页；躲起来后，右键 Logo 把它唤回来。 */
  const handleLogoContextMenu = (event: React.MouseEvent<HTMLAnchorElement>) => {
    if (!showPetDen) return;
    event.preventDefault();
    setPagePetHidden(false);
  };

  return (
    <header
      aria-hidden={hidden || undefined}
      className={`relative z-30 flex flex-shrink-0 flex-wrap items-center justify-between gap-x-2 gap-y-1 border-b px-3 pb-2 pt-[calc(0.5rem+env(safe-area-inset-top))] transition-[opacity,transform] duration-300 sm:px-4 ${
        warm ? 'border-divider bg-control' : 'border-barline bg-paper'
      } ${
        hidden ? 'pointer-events-none -translate-y-1 opacity-0' : 'translate-y-0 opacity-100'
      }`}
    >
      {/* 左侧 */}
      <div className="flex min-w-0 flex-1 items-center gap-2">
        {backTo || onBack ? (
          <button
            onClick={onBack ?? (() => navigate(backTo ?? '/'))}
            className="mr-1 flex shrink-0 items-center gap-1 rounded text-sm text-link transition-colors hover:text-link-hover focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-link"
          >
            <svg className="h-4 w-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 19l-7-7 7-7" />
            </svg>
            <span className="hidden sm:inline">{backLabel}</span>
          </button>
        ) : null}

        <Tooltip content="右键唤回小黑猫" placement="bottom" disabled={!showPetDen}>
          <Link
            to="/"
            aria-label="哈哈简谱首页"
            onContextMenu={handleLogoContextMenu}
            className="flex shrink-0 items-center gap-1 text-lg font-semibold tracking-tight text-ink transition-opacity hover:opacity-80"
          >
            <span className="page-pet-den" data-page-pet-den aria-hidden="true">
              🎵
              {showPetDen && (
                <span className="page-pet-den__tail" aria-hidden="true">
                  <svg viewBox="0 0 18 23" fill="none">
                    <path d="M14 21c-5.5 0-9-3.7-9-8.3C5 8.2 7.5 5 11.5 4.2" stroke="var(--hh-note)" strokeWidth="5.2" strokeLinecap="round" />
                    <path d="M14 21c-5.5 0-9-3.7-9-8.3C5 8.2 7.5 5 11.5 4.2" stroke="var(--hh-text-secondary)" strokeWidth="1.2" strokeLinecap="round" />
                  </svg>
                </span>
              )}
            </span>
            <span className="hidden sm:inline">hh-jianpu</span>
          </Link>
        </Tooltip>
        <Tooltip content="查看更新日志" placement="bottom">
          <Link
            to="/changelog"
            aria-label={`版本 ${APP_VERSION}，查看更新日志`}
            className="hidden shrink-0 rounded text-[11px] text-secondary underline-offset-2 transition-colors hover:text-secondary hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-highlight sm:inline"
          >
            {APP_VERSION}
          </Link>
        </Tooltip>

        {subtitle && (
          <div className="hidden min-w-0 flex-1 overflow-hidden text-sm sm:block">
            {subtitle}
          </div>
        )}
      </div>

      {/* 右侧 */}
      <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
        <TopBarActions actions={actions} />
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
