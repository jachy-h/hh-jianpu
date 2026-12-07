import React from 'react';
import { createPortal } from 'react-dom';
import { APP_VERSION } from '../../config';
import { useWebUpdate } from '../../hooks/useWebUpdate';

/**
 * Web 端版本更新提示。
 * 只提示，不自动刷新；刷新会保留当前 hash 路由，并绕过 index.html 的缓存。
 */
const WebUpdatePrompt: React.FC = () => {
  const { latest, isVisible, dismiss, reload } = useWebUpdate();
  if (!isVisible || !latest) return null;

  const message = latest.version && latest.version !== APP_VERSION
    ? `发现新版本 ${latest.version}`
    : '页面有更新';

  return createPortal(
    <div
      role="status"
      aria-live="polite"
      className="fixed bottom-[calc(env(safe-area-inset-bottom)+1rem)] left-4 right-4 z-50 flex flex-col gap-3 rounded-xl border border-barline bg-paper/95 px-4 py-3 text-sm text-ink shadow-xl backdrop-blur sm:left-auto sm:right-6 sm:w-[22rem]"
    >
      <div className="min-w-0">
        <p className="font-medium">{message}</p>
        <p className="mt-0.5 text-xs text-stone-500">刷新后即可使用最新内容。</p>
      </div>
      <div className="flex items-center justify-end gap-2">
        <button
          type="button"
          onClick={dismiss}
          className="rounded px-3 py-1.5 text-sm text-gray-600 transition-colors hover:bg-gray-100"
        >
          稍后
        </button>
        <button
          type="button"
          onClick={reload}
          className="rounded bg-blue-600 px-3 py-1.5 text-sm font-medium text-white transition-colors hover:bg-blue-700"
        >
          立即刷新
        </button>
      </div>
    </div>,
    document.body,
  );
};

export default WebUpdatePrompt;
