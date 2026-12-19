import React from 'react';
import { useSiteViewCount } from '../../hooks/useSiteViewCount';
import { siteViewCountText } from '../../analyticsConfig';
import Tooltip from '../ui/Tooltip';

/**
 * 社区分享底部的站点累计浏览量。
 * 未加载、为 0 或请求失败时只保留一行占位，不显示文案，避免布局跳动。
 */
const SiteViewCount: React.FC = () => {
  const count = useSiteViewCount();
  const visible = count !== null && count > 0;

  return (
    <Tooltip content={siteViewCountText.tooltip} placement="top" disabled={!visible}>
      <p className="min-h-5 text-center text-[11px] leading-5 text-secondary">
        {visible ? siteViewCountText.label(count.toLocaleString('zh-CN')) : ''}
      </p>
    </Tooltip>
  );
};

export default SiteViewCount;
