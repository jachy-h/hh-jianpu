// ============================================================
// analyticsConfig.ts — 站点统计的公开配置
// ============================================================

/** 首页社区分类底部的站点累计浏览文案。 */
export const siteViewCountText = {
  label: (formattedCount: string) => `${formattedCount} visits to this site`,
  tooltip: '站点累计浏览量（GoatCounter）',
} as const;

/**
 * GoatCounter 站点代码。会出现在页面源码与网络请求中，本身不是密钥。
 * 与 blog 的 jachyh 站点分开，避免两个站点的浏览数据混在一起。
 */
export const GOATCOUNTER_SITE_CODE = 'hhjianpu';

/** 页面加载时上报 pageview 的地址。 */
export const GOATCOUNTER_COUNT_ENDPOINT =
  `https://${GOATCOUNTER_SITE_CODE}.goatcounter.com/count`;

/** 读取站点累计浏览量；TOTAL 为 GoatCounter 的特殊路径。 */
export const GOATCOUNTER_TOTAL_API =
  `https://${GOATCOUNTER_SITE_CODE}.goatcounter.com/counter/TOTAL.json`;
