/**
 * 图片导入按钮
 */

import React from 'react';
import TopBarActionButton from '../Layout/TopBarActionButton';

interface ImageImportButtonProps {
  onClick: () => void;
  className?: string;
}

/** 编辑器顶栏的识图入口：浏览器内识别，不上传图片。 */
export const ImageImportButton: React.FC<ImageImportButtonProps> = ({ onClick }) => (
  <TopBarActionButton
    icon={(
      <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
        <path d="M3 8.5A2.5 2.5 0 0 1 5.5 6h2l1.2-1.6A1 1 0 0 1 9.5 4h5a1 1 0 0 1 .8.4L16.5 6h2A2.5 2.5 0 0 1 21 8.5v8A2.5 2.5 0 0 1 18.5 19h-13A2.5 2.5 0 0 1 3 16.5z" />
        <circle cx="12" cy="12.5" r="3.2" />
      </svg>
    )}
    label="识图"
    tip="从简谱图片识别，可上传、拖拽或粘贴，图片只在本机处理"
    onClick={onClick}
    ariaLabel="从图片识别简谱"
  />
);
