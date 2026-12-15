import React from 'react';
import { useSiteViewCount } from '../../hooks/useSiteViewCount';
import Tooltip from '../ui/Tooltip';

/**
 * 首页底部的站点累计浏览量。
 * 未加载、为 0 或请求失败时只保留一行占位，不显示文案，避免布局跳动。
 */
const SiteViewCount: React.FC = () => {
  const count = useSiteViewCount();
  const visible = count !== null && count > 0;

  return (
    <Tooltip content="站点累计浏览量（GoatCounter）" placement="top" disabled={!visible}>
      <p className="min-h-5 text-center text-[11px] leading-5 text-secondary">
        {visible ? `累计浏览 ${count.toLocaleString('zh-CN')} 次` : ''}
      </p>
    </Tooltip>
  );
};

export default SiteViewCount;
