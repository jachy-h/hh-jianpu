import React from 'react';

interface LoadingStateProps {
  readonly label: string;
  /** 覆盖整个视口并阻止重复点击；用于路由切换或远处加载。 */
  readonly overlay?: boolean;
  readonly className?: string;
}

/** 统一的加载状态：圆环旋转 + 提示文案，支持整页遮罩与面板内占位。 */
const LoadingState: React.FC<LoadingStateProps> = ({ label, overlay = false, className = '' }) => {
  const content = (
    <div className={`flex flex-col items-center gap-3 ${overlay ? 'rounded-2xl border border-divider bg-paper/95 px-6 py-5 shadow-sm' : ''}`}>
      <span className="relative grid h-10 w-10 place-items-center" aria-hidden="true">
        <span className="absolute inset-0 rounded-full border-2 border-divider" />
        <span className="absolute inset-0 animate-spin rounded-full border-2 border-transparent border-t-link motion-reduce:animate-none" />
        <span className="text-base leading-none text-link">♪</span>
      </span>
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
    <div role="status" aria-live="polite" className={`flex h-full min-h-48 w-full items-center justify-center px-4 ${className}`}>
      {content}
    </div>
  );
};

export default LoadingState;
