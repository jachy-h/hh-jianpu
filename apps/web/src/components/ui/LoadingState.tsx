import LoadingNote from './LoadingNote';
import React from 'react';

interface LoadingStateProps {
  readonly label?: string;
  readonly compact?: boolean;
  /** 覆盖整个视口并阻止重复点击；用于路由切换或远处加载。 */
  readonly overlay?: boolean;
  readonly className?: string;
}

/** 统一的加载状态：圆环旋转 + 提示文案，支持整页遮罩与面板内占位。 */
const LoadingState: React.FC<LoadingStateProps> = ({ label = '加载中', compact = false, overlay = false, className = '' }) => {
  const content = (
    <div className={`flex flex-col items-center gap-3 ${compact ? '' : 'min-w-36 rounded-2xl border border-divider bg-paper/95 px-6 py-5 shadow-sm'}`}>
      <LoadingNote />
      <p className="text-sm font-medium text-ink">{label}</p>
    </div>
  );

  if (overlay) {
    return (
      <div
        role="status"
        aria-live="polite"
        className={`fixed inset-0 z-[90] grid place-items-center bg-canvas/80 px-4 backdrop-blur-[2px] ${className}`}
      >
        {content}
      </div>
    );
  }

  return (
    <div role="status" aria-live="polite" className={`flex w-full items-center justify-center ${compact ? 'py-3' : 'h-full min-h-48 px-4'} ${className}`}>
      {content}
    </div>
  );
};

export default LoadingState;
