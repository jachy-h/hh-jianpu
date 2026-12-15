import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import Modal from '../ui/Modal';
import TopBarActionButton from '../Layout/TopBarActionButton';

/**
 * 顶栏「文档」「反馈」入口
 * - 文档：跳转使用帮助页
 * - 反馈：打开反馈弹窗
 */
const FeedbackWidget: React.FC = () => {
  const [showFeedbackModal, setShowFeedbackModal] = useState(false);
  const navigate = useNavigate();

  // ESC 键关闭弹窗
  useEffect(() => {
    const handleEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setShowFeedbackModal(false);
    };

    document.addEventListener('keydown', handleEscape);
    return () => document.removeEventListener('keydown', handleEscape);
  }, []);

  return (
    <>
      <TopBarActionButton
        icon={(
          <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
            <path d="M4 5.5A1.5 1.5 0 0 1 5.5 4H11v16H5.5A1.5 1.5 0 0 1 4 18.5z" />
            <path d="M11 4h7.5A1.5 1.5 0 0 1 20 5.5v13a1.5 1.5 0 0 1-1.5 1.5H11" />
          </svg>
        )}
        label="文档"
        tip="查看帮助文档"
        onClick={() => navigate('/help')}
      />
      <TopBarActionButton
        icon={(
          <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
            <path d="M20 12a7.5 7.5 0 0 1-7.5 7.5H7l-3 2v-4.1A7.5 7.5 0 0 1 12.5 4.5 7.5 7.5 0 0 1 20 12z" />
            <path d="M9 11h.01M12.5 11h.01M16 11h.01" />
          </svg>
        )}
        label="反馈"
        tip="建议和反馈"
        active={showFeedbackModal}
        onClick={() => setShowFeedbackModal(true)}
      />

      {/* 反馈弹窗 */}
      <Modal
        open={showFeedbackModal}
        variant="overlay"
        onClose={() => setShowFeedbackModal(false)}
        onConfirm={() => setShowFeedbackModal(false)}
        labelledBy="feedback-title"
        className="z-50 bg-scrim/50 animate-in fade-in duration-200"
      >
          <div className="w-full max-w-lg overflow-hidden rounded-2xl bg-paper shadow-2xl animate-in zoom-in-95 duration-200">
            {/* 标题栏 */}
            <div className="px-6 py-4 border-b border-divider flex items-center justify-between">
              <h3 id="feedback-title" className="text-lg font-semibold text-ink">💬 建议和反馈</h3>
              <button
                onClick={() => setShowFeedbackModal(false)}
                className="text-secondary hover:text-secondary transition-colors"
                aria-label="关闭"
              >
                <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                </svg>
              </button>
            </div>

            {/* 内容区 */}
            <div className="px-4 py-6 sm:px-6 sm:py-8">
              {/* 移动端上下布局，桌面端左右布局 */}
              <div className="flex flex-col gap-5 sm:flex-row sm:gap-6">

                {/* 左侧：开发者寄语 */}
                <div className="flex flex-1 flex-col justify-center">
                  <div className="mb-0 rounded-lg bg-selection p-4 sm:mb-4">
                    <p className="text-sm text-ink leading-relaxed">
                      <span className="font-medium text-link">👋 哈喽！请用小红书扫码反馈 🍠</span>
                      <br />
                        <span className="text-secondary text-xs mt-1 block">
                        <br /><br />
                        我是一名音乐初学者，欢迎提出任何建议和意见！无论是功能需求、使用体验，还是任何想说的话。
                        <br /><br />
                        如果哈哈简谱能帮助到你，那就太好了！
                        <br /><br />
                         ——— 开发者留言碎片
                        </span>
                    </p>
                  </div>
                </div>

                {/* 右侧：二维码 */}
                <div className="flex flex-col items-center sm:flex-shrink-0 sm:items-start">
                  <img
                    src="/xhs.jpg"
                    alt="小红书二维码"
                    className="w-32 rounded-lg border border-divider shadow-md sm:w-40"
                  />
                  <p className="mt-1 text-xs text-secondary">
                    Jachy出发了&nbsp;2729682925
                  </p>
                </div>


              </div>
            </div>

            {/* 底部按钮 */}
            <div className="px-6 py-4 bg-canvas border-t border-divider">
              <button
                onClick={() => setShowFeedbackModal(false)}
                className="w-full py-2.5 primary-action rounded-md font-medium"
              >
                知道了
              </button>
            </div>
          </div>
      </Modal>
    </>
  );
};

export default FeedbackWidget;
