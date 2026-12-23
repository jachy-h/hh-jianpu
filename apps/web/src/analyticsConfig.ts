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

/**
 * Cloudflare Web Analytics（RUM）站点 token。会出现在页面源码中，本身不是密钥。
 */
export const CLOUDFLARE_WEB_ANALYTICS_TOKEN = 'f304920afc06447d822aab215c630631';

/**
 * 构建时注入 `<head>` 的统计脚本标签（原始 HTML）。
 *
 * 不要改回 transformIndexHtml 的 attrs 对象：Vite 会对属性值再做一次
 * JSON.stringify，把 data-cf-beacon 里的双引号转义成 `\"`，导致浏览器
 * 解析出的属性值损坏、beacon 拿不到 token 而完全不上报。
 */
export function buildAnalyticsScriptTags(): string[] {
  return [
    `<script async data-goatcounter="${GOATCOUNTER_COUNT_ENDPOINT}" src="/js/goatcounter-count.js"></script>`,
    `<script defer src="https://static.cloudflareinsights.com/beacon.min.js" data-cf-beacon='${JSON.stringify({ token: CLOUDFLARE_WEB_ANALYTICS_TOKEN })}'></script>`,
  ];
}

/** 读取站点累计浏览量；TOTAL 为 GoatCounter 的特殊路径。 */
export const GOATCOUNTER_TOTAL_API =
  `https://${GOATCOUNTER_SITE_CODE}.goatcounter.com/counter/TOTAL.json`;
